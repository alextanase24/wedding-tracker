use rusqlite::{params, params_from_iter, Connection, OptionalExtension, Row, TransactionBehavior};
use rusqlite::types::Value;

use crate::db::Db;
use crate::error::AppError;
use crate::models::{
  Expense, ExpenseFilter, ExpensePayment, ExpensePaymentPatch, ExpensePatch, ExpenseTotals,
  NewExpense, NewExpensePayment,
};
use crate::repos::ExpenseRepo;
use crate::validation::{
  validate_date, validate_money, validate_optional_text,
  MAX_EXPENSE_NOTES_LENGTH, MAX_EXPENSE_TITLE_LENGTH,
};

/// Implementarea SQLite a operațiilor pe cheltuieli și plăți.
pub struct SqliteExpenseRepo<'a> {
  db: &'a Db,
  today: String,
}

impl<'a> SqliteExpenseRepo<'a> {
  /// Creează repository-ul cu data locală curentă pentru scadențe.
  pub fn new(db: &'a Db) -> Self {
    Self::with_today(db, chrono::Local::now().format("%Y-%m-%d").to_string())
  }

  /// Creează repository-ul cu o zi injectată (folosită în teste).
  pub fn with_today(db: &'a Db, today: String) -> Self {
    Self { db, today }
  }

  /// Coloanele cheltuielii cu agregatele de plată, în ordinea lui `map_row`.
  const SELECT: &'static str = "SELECT e.id, e.title, e.category_id, e.vendor_id, e.event_id, \
     e.payer_id, e.estimated_amount, e.actual_amount, e.notes, e.deleted_at, e.created_at, \
     e.updated_at, \
     (SELECT COALESCE(SUM(p.amount), 0) FROM expense_payments p \
      WHERE p.expense_id = e.id AND p.paid_on IS NOT NULL AND p.deleted_at IS NULL), \
     (SELECT COALESCE(SUM(p.amount), 0) FROM expense_payments p \
      WHERE p.expense_id = e.id AND p.paid_on IS NULL AND p.deleted_at IS NULL), \
     (SELECT MIN(p.due_on) FROM expense_payments p \
      WHERE p.expense_id = e.id AND p.paid_on IS NULL AND p.due_on IS NOT NULL \
      AND p.deleted_at IS NULL), \
     (SELECT COUNT(*) FROM expense_payments p \
      WHERE p.expense_id = e.id AND p.paid_on IS NULL AND p.due_on IS NOT NULL \
      AND p.due_on < ?1 AND p.deleted_at IS NULL) \
     FROM expenses e";

  /// Transformă un rând SQL în modelul de domeniu, cu statusul calculat.
  fn map_row(row: &Row<'_>) -> rusqlite::Result<Expense> {
    let paid_total: i64 = row.get(12)?;
    let planned_total: i64 = row.get(13)?;
    let next_due_on: Option<String> = row.get(14)?;
    let overdue_count: i64 = row.get(15)?;
    let actual_amount: Option<i64> = row.get(7)?;
    let estimated_amount: i64 = row.get(6)?;
    let reference_amount = actual_amount.unwrap_or(estimated_amount);
    let remaining = (reference_amount - paid_total).max(0);
    let overpaid = paid_total > reference_amount;
    let payment_status = Self::status(paid_total, reference_amount);
    Ok(Expense {
      id: row.get(0)?,
      title: row.get(1)?,
      category_id: row.get(2)?,
      vendor_id: row.get(3)?,
      event_id: row.get(4)?,
      payer_id: row.get(5)?,
      estimated_amount,
      actual_amount,
      notes: row.get(8)?,
      deleted_at: row.get(9)?,
      created_at: row.get(10)?,
      updated_at: row.get(11)?,
      paid_total,
      reference_amount,
      remaining,
      overpaid,
      payment_status,
      overdue: overdue_count > 0,
      planned_total,
      next_due_on,
    })
  }

  /// Starea plății: `unpaid`, `partial`, `paid` (sau `paid` când suma plătită acoperă referința).
  fn status(paid_total: i64, reference_amount: i64) -> String {
    if paid_total == 0 {
      "unpaid".to_string()
    } else if reference_amount > 0 && paid_total >= reference_amount {
      "paid".to_string()
    } else if paid_total < reference_amount {
      "partial".to_string()
    } else {
      "paid".to_string()
    }
  }

  /// Citește o cheltuială activă după identificator.
  fn fetch(connection: &Connection, id: i64, today: &str) -> Result<Expense, AppError> {
    let sql = format!(
      "{} WHERE e.id = ?2 AND e.deleted_at IS NULL",
      Self::SELECT
    );
    connection
      .query_row(&sql, params![today, id], Self::map_row)
      .optional()?
      .ok_or_else(|| AppError::not_found("Cheltuiala nu există."))
  }

  /// Verifică că o valoare de nomenclator există, este activă și are tipul dat.
  fn ensure_nomenclature(connection: &Connection, id: i64, kind: &str) -> Result<(), AppError> {
    let found: i64 = connection.query_row(
      "SELECT COUNT(*) FROM nomenclature WHERE id = ?1 AND kind = ?2 AND deleted_at IS NULL",
      params![id, kind],
      |row| row.get(0),
    )?;
    if found == 0 {
      return Err(AppError::validation("Valoarea de nomenclator nu există."));
    }
    Ok(())
  }

  /// Verifică că furnizorul există și este activ.
  fn ensure_vendor(connection: &Connection, id: i64) -> Result<(), AppError> {
    let found: i64 = connection.query_row(
      "SELECT COUNT(*) FROM vendors WHERE id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get(0),
    )?;
    if found == 0 {
      return Err(AppError::validation("Furnizorul nu există."));
    }
    Ok(())
  }

  /// Verifică că evenimentul există și este activ.
  fn ensure_event(connection: &Connection, id: i64) -> Result<(), AppError> {
    let found: i64 = connection.query_row(
      "SELECT COUNT(*) FROM events WHERE id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get(0),
    )?;
    if found == 0 {
      return Err(AppError::validation("Evenimentul nu există."));
    }
    Ok(())
  }

  /// Validează câmpurile-cheie ale unei cheltuieli (titlu, sume, referințe).
  fn validate_title(title: &str) -> Result<String, AppError> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
      return Err(AppError::validation("Titlul cheltuieli este obligatoriu."));
    }
    if trimmed.chars().count() > MAX_EXPENSE_TITLE_LENGTH {
      return Err(AppError::validation("Titlul cheltuieli este prea lung."));
    }
    Ok(trimmed.to_string())
  }

  /// Citește o plată activă după identificator.
  fn fetch_payment(connection: &Connection, id: i64) -> Result<ExpensePayment, AppError> {
    connection
      .query_row(
        "SELECT id, expense_id, amount, due_on, paid_on, note, deleted_at \
         FROM expense_payments WHERE id = ?1 AND deleted_at IS NULL",
        [id],
        Self::map_payment,
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Plata nu există."))
  }

  /// Transformă un rând SQL în modelul de plată.
  fn map_payment(row: &Row<'_>) -> rusqlite::Result<ExpensePayment> {
    Ok(ExpensePayment {
      id: row.get(0)?,
      expense_id: row.get(1)?,
      amount: row.get(2)?,
      due_on: row.get(3)?,
      paid_on: row.get(4)?,
      note: row.get(5)?,
      deleted_at: row.get(6)?,
    })
  }

  /// Validează o cheltuială existentă pentru o plată.
  fn ensure_expense(connection: &Connection, id: i64) -> Result<(), AppError> {
    let found: i64 = connection.query_row(
      "SELECT COUNT(*) FROM expenses WHERE id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get(0),
    )?;
    if found == 0 {
      return Err(AppError::validation("Cheltuiala nu există."));
    }
    Ok(())
  }

  /// Normalizează o dată opțională (goală => `None`).
  fn optional_date(value: Option<&str>) -> Result<Option<String>, AppError> {
    match value {
      Some(text) if !text.trim().is_empty() => Ok(Some(validate_date(text)?)),
      _ => Ok(None),
    }
  }

  /// Sortează cheltuielile după criteriul cerut, în memorie.
  fn sort(expenses: &mut [Expense], sort: Option<&str>) {
    match sort {
      Some("category") => expenses.sort_by(|a, b| {
        a.category_id
          .cmp(&b.category_id)
          .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
      }),
      Some("estimated") => {
        expenses.sort_by(|a, b| b.estimated_amount.cmp(&a.estimated_amount))
      }
      Some("actual") => expenses.sort_by(|a, b| {
        b.actual_amount
          .unwrap_or(0)
          .cmp(&a.actual_amount.unwrap_or(0))
      }),
      Some("paid") => expenses.sort_by(|a, b| b.paid_total.cmp(&a.paid_total)),
      Some("due") => expenses.sort_by(|a, b| {
        a.next_due_on
          .clone()
          .unwrap_or_else(|| "9999-12-31".to_string())
          .cmp(&b.next_due_on.clone().unwrap_or_else(|| "9999-12-31".to_string()))
      }),
      _ => expenses.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase())),
    }
  }
}

impl ExpenseRepo for SqliteExpenseRepo<'_> {
  fn list(&self, filter: &ExpenseFilter) -> Result<Vec<Expense>, AppError> {
    let connection = self.db.conn()?;
    let mut conditions: Vec<String> = vec!["e.deleted_at IS NULL".to_string()];
    let mut values: Vec<Value> = vec![Value::from(self.today.clone())];
    // SELECT folosește `?1` pentru azi; filtrele încep de la `?2`.
    let mut index = 2;

    if let Some(event_id) = filter.event_id {
      // Evenimentul ales afișează cheltuielile lui plus cele generale.
      conditions.push(format!("(e.event_id = ?{index} OR e.event_id IS NULL)"));
      values.push(Value::from(event_id));
      index += 1;
    }
    if let Some(search) = &filter.search {
      let trimmed = search.trim();
      if !trimmed.is_empty() {
        // Escapează metacaracterele LIKE ca textul căutat să fie tratat literal.
        let mut escaped = String::with_capacity(trimmed.len());
        for character in trimmed.chars() {
          if matches!(character, '%' | '_' | '\\') {
            escaped.push('\\');
          }
          escaped.push(character);
        }
        let pattern = format!("%{escaped}%");
        conditions.push(format!(
          "(e.title LIKE ?{index} ESCAPE '\\' OR COALESCE(v.name, '') LIKE ?{} ESCAPE '\\')",
          index + 1
        ));
        values.push(Value::from(pattern.clone()));
        values.push(Value::from(pattern));
        index += 2;
      }
    }
    if let Some(category_id) = filter.category_id {
      conditions.push(format!("e.category_id = ?{index}"));
      values.push(Value::from(category_id));
      index += 1;
    }
    if let Some(vendor_id) = filter.vendor_id {
      conditions.push(format!("e.vendor_id = ?{index}"));
      values.push(Value::from(vendor_id));
      index += 1;
    }
    if let Some(payer_id) = filter.payer_id {
      conditions.push(format!("e.payer_id = ?{index}"));
      values.push(Value::from(payer_id));
      index += 1;
    }
    let _ = index;

    let sql = format!(
      "{} LEFT JOIN vendors v ON v.id = e.vendor_id WHERE {}",
      Self::SELECT,
      conditions.join(" AND ")
    );
    let mut statement = connection.prepare(&sql)?;
    let rows = statement.query_map(params_from_iter(values), Self::map_row)?;
    let mut expenses = Vec::new();
    for row in rows {
      expenses.push(row?);
    }

    // Filtrele și sortarea depind de valori calculate, deci se fac în memorie.
    if let Some(status) = &filter.payment_status {
      let status = status.trim();
      if !status.is_empty() {
        expenses.retain(|expense| match status {
          "overpaid" => expense.overpaid,
          other => expense.payment_status == other,
        });
      }
    }
    if filter.only_overdue.unwrap_or(false) {
      expenses.retain(|expense| expense.overdue);
    }

    Self::sort(&mut expenses, filter.sort.as_deref());
    Ok(expenses)
  }

  fn get(&self, id: i64) -> Result<Expense, AppError> {
    let connection = self.db.conn()?;
    Self::fetch(&connection, id, &self.today)
  }

  fn create(&self, input: &NewExpense) -> Result<Expense, AppError> {
    let title = Self::validate_title(&input.title)?;
    let estimated_amount = validate_money(input.estimated_amount, "Suma estimată")?;
    let actual_amount = match input.actual_amount {
      Some(value) => Some(validate_money(value, "Suma efectivă")?),
      None => None,
    };
    let notes = validate_optional_text(
      input.notes.as_deref(),
      MAX_EXPENSE_NOTES_LENGTH,
      "Notele",
    )?;

    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_nomenclature(&tx, input.category_id, "expense_category")?;
    if let Some(vendor_id) = input.vendor_id {
      Self::ensure_vendor(&tx, vendor_id)?;
    }
    if let Some(event_id) = input.event_id {
      Self::ensure_event(&tx, event_id)?;
    }
    if let Some(payer_id) = input.payer_id {
      Self::ensure_nomenclature(&tx, payer_id, "payer")?;
    }
    tx.execute(
      "INSERT INTO expenses (title, category_id, vendor_id, event_id, payer_id, \
       estimated_amount, actual_amount, notes) \
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
      params![
        title,
        input.category_id,
        input.vendor_id,
        input.event_id,
        input.payer_id,
        estimated_amount,
        actual_amount,
        notes,
      ],
    )?;
    let id = tx.last_insert_rowid();
    let created = Self::fetch(&tx, id, &self.today)?;
    tx.commit()?;
    Ok(created)
  }

  fn update(&self, id: i64, patch: &ExpensePatch) -> Result<Expense, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch(&tx, id, &self.today)?;

    let title = match &patch.title {
      Some(value) => Self::validate_title(value)?,
      None => current.title,
    };
    let category_id = match patch.category_id {
      Some(value) => {
        Self::ensure_nomenclature(&tx, value, "expense_category")?;
        value
      }
      None => current.category_id,
    };
    let vendor_id = match patch.vendor_id {
      Some(None) => None,
      Some(Some(value)) => {
        Self::ensure_vendor(&tx, value)?;
        Some(value)
      }
      None => current.vendor_id,
    };
    let event_id = match patch.event_id {
      Some(None) => None,
      Some(Some(value)) => {
        Self::ensure_event(&tx, value)?;
        Some(value)
      }
      None => current.event_id,
    };
    let payer_id = match patch.payer_id {
      Some(None) => None,
      Some(Some(value)) => {
        Self::ensure_nomenclature(&tx, value, "payer")?;
        Some(value)
      }
      None => current.payer_id,
    };
    let estimated_amount = match patch.estimated_amount {
      Some(value) => validate_money(value, "Suma estimată")?,
      None => current.estimated_amount,
    };
    let actual_amount = match patch.actual_amount {
      Some(None) => None,
      Some(Some(value)) => Some(validate_money(value, "Suma efectivă")?),
      None => current.actual_amount,
    };
    let notes = match &patch.notes {
      Some(None) => None,
      Some(Some(value)) => {
        validate_optional_text(Some(value), MAX_EXPENSE_NOTES_LENGTH, "Notele")?
      }
      None => current.notes,
    };

    tx.execute(
      "UPDATE expenses SET title = ?1, category_id = ?2, vendor_id = ?3, event_id = ?4, \
       payer_id = ?5, estimated_amount = ?6, actual_amount = ?7, notes = ?8, \
       updated_at = datetime('now') WHERE id = ?9",
      params![
        title,
        category_id,
        vendor_id,
        event_id,
        payer_id,
        estimated_amount,
        actual_amount,
        notes,
        id,
      ],
    )?;
    let updated = Self::fetch(&tx, id, &self.today)?;
    tx.commit()?;
    Ok(updated)
  }

  fn soft_delete(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch(&tx, id, &self.today)?;
    // Același marcaj pentru cheltuială și plățile ei, ca restaurarea să le poată distinge.
    let stamp: String = tx.query_row("SELECT datetime('now')", [], |row| row.get(0))?;
    tx.execute(
      "UPDATE expense_payments SET deleted_at = ?1, updated_at = ?1 \
       WHERE expense_id = ?2 AND deleted_at IS NULL",
      params![stamp, id],
    )?;
    tx.execute(
      "UPDATE expenses SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2",
      params![stamp, id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn restore(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let deleted_at: Option<String> = tx
      .query_row(
        "SELECT deleted_at FROM expenses WHERE id = ?1",
        [id],
        |row| row.get(0),
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Cheltuiala nu există."))?;
    // Se restaurează doar plățile șterse odată cu cheltuiala, nu și cele șterse separat.
    if let Some(stamp) = deleted_at {
      tx.execute(
        "UPDATE expense_payments SET deleted_at = NULL, updated_at = datetime('now') \
         WHERE expense_id = ?1 AND deleted_at = ?2",
        params![id, stamp],
      )?;
    }
    tx.execute(
      "UPDATE expenses SET deleted_at = NULL, updated_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn bulk_soft_delete(&self, ids: &[i64]) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    // Un singur marcaj pentru tot lotul; plățile fiecărei cheltuieli primesc același marcaj.
    let stamp: String = tx.query_row("SELECT datetime('now')", [], |row| row.get(0))?;
    for id in ids {
      Self::fetch(&tx, *id, &self.today)?;
      tx.execute(
        "UPDATE expense_payments SET deleted_at = ?1, updated_at = ?1 \
         WHERE expense_id = ?2 AND deleted_at IS NULL",
        params![stamp, *id],
      )?;
      tx.execute(
        "UPDATE expenses SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2",
        params![stamp, *id],
      )?;
    }
    tx.commit()?;
    Ok(())
  }

  fn totals(&self, filter: &ExpenseFilter) -> Result<ExpenseTotals, AppError> {
    // Totalurile se calculează pe setul vizibil, cu aceleași filtre ca listarea.
    let expenses = self.list(filter)?;
    let mut totals = ExpenseTotals::default();
    for expense in &expenses {
      totals.estimated += expense.estimated_amount;
      if let Some(actual) = expense.actual_amount {
        totals.actual += actual;
      }
      totals.paid += expense.paid_total;
      totals.remaining += expense.remaining;
    }
    Ok(totals)
  }

  fn list_payments(&self, expense_id: Option<i64>) -> Result<Vec<ExpensePayment>, AppError> {
    let connection = self.db.conn()?;
    let mut statement = match expense_id {
      Some(_) => connection.prepare(
        "SELECT id, expense_id, amount, due_on, paid_on, note, deleted_at \
         FROM expense_payments WHERE expense_id = ?1 AND deleted_at IS NULL \
         ORDER BY paid_on IS NULL, due_on, id",
      )?,
      None => connection.prepare(
        "SELECT id, expense_id, amount, due_on, paid_on, note, deleted_at \
         FROM expense_payments WHERE deleted_at IS NULL \
         ORDER BY expense_id, paid_on IS NULL, due_on, id",
      )?,
    };
    let rows = match expense_id {
      Some(id) => statement.query_map([id], Self::map_payment)?,
      None => statement.query_map([], Self::map_payment)?,
    };
    let mut payments = Vec::new();
    for row in rows {
      payments.push(row?);
    }
    Ok(payments)
  }

  fn create_payment(&self, input: &NewExpensePayment) -> Result<ExpensePayment, AppError> {
    let amount = validate_money(input.amount, "Suma")?;
    let due_on = Self::optional_date(input.due_on.as_deref())?;
    let paid_on = Self::optional_date(input.paid_on.as_deref())?;
    let note = validate_optional_text(
      input.note.as_deref(),
      MAX_EXPENSE_NOTES_LENGTH,
      "Nota",
    )?;

    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_expense(&tx, input.expense_id)?;
    tx.execute(
      "INSERT INTO expense_payments (expense_id, amount, due_on, paid_on, note) \
       VALUES (?1, ?2, ?3, ?4, ?5)",
      params![input.expense_id, amount, due_on, paid_on, note],
    )?;
    let id = tx.last_insert_rowid();
    let created = Self::fetch_payment(&tx, id)?;
    tx.commit()?;
    Ok(created)
  }

  fn update_payment(
    &self,
    id: i64,
    patch: &ExpensePaymentPatch,
  ) -> Result<ExpensePayment, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch_payment(&tx, id)?;
    Self::ensure_expense(&tx, current.expense_id)?;

    let amount = match patch.amount {
      Some(value) => validate_money(value, "Suma")?,
      None => current.amount,
    };
    let due_on = match &patch.due_on {
      Some(None) => None,
      Some(Some(value)) => Self::optional_date(Some(value))?,
      None => current.due_on,
    };
    let paid_on = match &patch.paid_on {
      Some(None) => None,
      Some(Some(value)) => Self::optional_date(Some(value))?,
      None => current.paid_on,
    };
    let note = match &patch.note {
      Some(None) => None,
      Some(Some(value)) => {
        validate_optional_text(Some(value), MAX_EXPENSE_NOTES_LENGTH, "Nota")?
      }
      None => current.note,
    };

    tx.execute(
      "UPDATE expense_payments SET amount = ?1, due_on = ?2, paid_on = ?3, note = ?4, \
       updated_at = datetime('now') WHERE id = ?5",
      params![amount, due_on, paid_on, note, id],
    )?;
    let updated = Self::fetch_payment(&tx, id)?;
    tx.commit()?;
    Ok(updated)
  }

  fn delete_payment(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch_payment(&tx, id)?;
    tx.execute(
      "UPDATE expense_payments SET deleted_at = datetime('now'), \
       updated_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn mark_payment_paid(&self, id: i64, date: Option<&str>) -> Result<ExpensePayment, AppError> {
    let paid_on = Self::optional_date(date)?;
    let paid_on = match paid_on {
      Some(value) => value,
      None => self.today.clone(),
    };
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch_payment(&tx, id)?;
    Self::ensure_expense(&tx, current.expense_id)?;
    tx.execute(
      "UPDATE expense_payments SET paid_on = ?1, updated_at = datetime('now') WHERE id = ?2",
      params![paid_on, id],
    )?;
    let updated = Self::fetch_payment(&tx, id)?;
    tx.commit()?;
    Ok(updated)
  }
}