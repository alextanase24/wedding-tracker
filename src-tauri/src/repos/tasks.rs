use rusqlite::{params, params_from_iter, Connection, OptionalExtension, Row, TransactionBehavior};
use rusqlite::types::Value;

use crate::db::Db;
use crate::error::AppError;
use crate::models::{NewTask, Task, TaskFilter, TaskPatch, TaskSummary};
use crate::repos::TaskRepo;
use crate::validation::{
  validate_date, validate_optional_text, MAX_TASK_NOTES_LENGTH, MAX_TASK_TITLE_LENGTH,
};

/// Implementarea SQLite a operațiilor pe sarcini.
pub struct SqliteTaskRepo<'a> {
  db: &'a Db,
  today: String,
}

impl<'a> SqliteTaskRepo<'a> {
  /// Creează repository-ul cu data locală curentă pentru scadențe.
  pub fn new(db: &'a Db) -> Self {
    Self::with_today(db, chrono::Local::now().format("%Y-%m-%d").to_string())
  }

  /// Creează repository-ul cu o zi injectată (folosită în teste).
  pub fn with_today(db: &'a Db, today: String) -> Self {
    Self { db, today }
  }

  /// Coloanele sarcinii, în ordinea lui `map_row`.
  const SELECT: &'static str = "SELECT id, title, notes, category_id, event_id, due_on, \
     done_on, deleted_at, created_at, updated_at FROM tasks";

  /// Transformă un rând SQL în modelul de domeniu, cu starea calculată.
  fn map_row(row: &Row<'_>, today: &str) -> rusqlite::Result<Task> {
    let due_on: Option<String> = row.get(5)?;
    let done_on: Option<String> = row.get(6)?;
    let done = done_on.is_some();
    let overdue = !done
      && due_on
        .as_deref()
        .map(|due| due < today)
        .unwrap_or(false);
    Ok(Task {
      id: row.get(0)?,
      title: row.get(1)?,
      notes: row.get(2)?,
      category_id: row.get(3)?,
      event_id: row.get(4)?,
      due_on,
      done_on,
      deleted_at: row.get(7)?,
      created_at: row.get(8)?,
      updated_at: row.get(9)?,
      done,
      overdue,
    })
  }

  /// Citește o sarcină activă după identificator.
  fn fetch(connection: &Connection, id: i64, today: &str) -> Result<Task, AppError> {
    let sql = format!("{} WHERE id = ?1 AND deleted_at IS NULL", Self::SELECT);
    connection
      .query_row(&sql, [id], |row| Self::map_row(row, today))
      .optional()?
      .ok_or_else(|| AppError::not_found("Sarcina nu există."))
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

  /// Validează titlul unei sarcini: obligatoriu și lungime limitată.
  fn validate_title(title: &str) -> Result<String, AppError> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
      return Err(AppError::validation("Titlul sarcinii este obligatoriu."));
    }
    if trimmed.chars().count() > MAX_TASK_TITLE_LENGTH {
      return Err(AppError::validation("Titlul sarcinii este prea lung."));
    }
    Ok(trimmed.to_string())
  }

  /// Normalizează o dată opțională (goală => `None`).
  fn optional_date(value: Option<&str>) -> Result<Option<String>, AppError> {
    match value {
      Some(text) if !text.trim().is_empty() => Ok(Some(validate_date(text)?)),
      _ => Ok(None),
    }
  }

  /// Adună zile la o dată ISO; `None` dacă data nu poate fi parsată.
  fn add_days(date: &str, days: i64) -> Option<String> {
    use chrono::NaiveDate;
    let parsed = NaiveDate::parse_from_str(date, "%Y-%m-%d").ok()?;
    parsed
      .checked_add_signed(chrono::Duration::days(days))
      .map(|value| value.format("%Y-%m-%d").to_string())
  }

  /// Sortează sarcinile după criteriul cerut; cele fără scadență vin la final.
  fn sort(tasks: &mut [Task], sort: Option<&str>) {
    match sort {
      Some("title") => tasks.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase())),
      Some("category") => tasks.sort_by(|a, b| {
        a.category_id
          .unwrap_or(i64::MAX)
          .cmp(&b.category_id.unwrap_or(i64::MAX))
          .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
      }),
      _ => tasks.sort_by(|a, b| {
        // Rândurile fără scadență se ordonează mereu la final, indiferent de valoarea celorlalte date.
        let by_due = match (&a.due_on, &b.due_on) {
          (Some(left), Some(right)) => left.cmp(right),
          (Some(_), None) => std::cmp::Ordering::Less,
          (None, Some(_)) => std::cmp::Ordering::Greater,
          (None, None) => std::cmp::Ordering::Equal,
        };
        by_due.then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
      }),
    }
  }
}

impl TaskRepo for SqliteTaskRepo<'_> {
  fn list(&self, filter: &TaskFilter) -> Result<Vec<Task>, AppError> {
    let today = self.today.clone();
    let connection = self.db.conn()?;
    let mut conditions: Vec<String> = vec!["deleted_at IS NULL".to_string()];
    let mut values: Vec<Value> = Vec::new();
    let mut index = 1;

    if let Some(event_id) = filter.event_id {
      // Evenimentul ales afișează sarcinile lui plus cele generale.
      conditions.push(format!("(event_id = ?{index} OR event_id IS NULL)"));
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
          "(title LIKE ?{index} ESCAPE '\\' OR COALESCE(notes, '') LIKE ?{} ESCAPE '\\')",
          index + 1
        ));
        values.push(Value::from(pattern.clone()));
        values.push(Value::from(pattern));
        index += 2;
      }
    }
    if let Some(category_id) = filter.category_id {
      conditions.push(format!("category_id = ?{index}"));
      values.push(Value::from(category_id));
      index += 1;
    }
    let _ = index;

    let sql = format!(
      "{} WHERE {}",
      Self::SELECT,
      conditions.join(" AND ")
    );
    let mut statement = connection.prepare(&sql)?;
    let rows = statement.query_map(params_from_iter(values), |row| Self::map_row(row, &today))?;
    let mut tasks = Vec::new();
    for row in rows {
      tasks.push(row?);
    }

    // Starea depinde de `done_on`, deci filtrarea se face în memorie.
    match filter.status.as_deref() {
      Some("done") => tasks.retain(|task| task.done),
      Some("all") => {}
      _ => tasks.retain(|task| !task.done),
    }
    if filter.only_overdue.unwrap_or(false) {
      tasks.retain(|task| task.overdue);
    }

    Self::sort(&mut tasks, filter.sort.as_deref());
    Ok(tasks)
  }

  fn get(&self, id: i64) -> Result<Task, AppError> {
    let connection = self.db.conn()?;
    Self::fetch(&connection, id, &self.today)
  }

  fn create(&self, input: &NewTask) -> Result<Task, AppError> {
    let title = Self::validate_title(&input.title)?;
    let notes = validate_optional_text(input.notes.as_deref(), MAX_TASK_NOTES_LENGTH, "Notele")?;
    let due_on = Self::optional_date(input.due_on.as_deref())?;

    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    if let Some(category_id) = input.category_id {
      Self::ensure_nomenclature(&tx, category_id, "task_category")?;
    }
    if let Some(event_id) = input.event_id {
      Self::ensure_event(&tx, event_id)?;
    }
    tx.execute(
      "INSERT INTO tasks (title, notes, category_id, event_id, due_on) \
       VALUES (?1, ?2, ?3, ?4, ?5)",
      params![title, notes, input.category_id, input.event_id, due_on],
    )?;
    let id = tx.last_insert_rowid();
    let created = Self::fetch(&tx, id, &self.today)?;
    tx.commit()?;
    Ok(created)
  }

  fn update(&self, id: i64, patch: &TaskPatch) -> Result<Task, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch(&tx, id, &self.today)?;

    let title = match &patch.title {
      Some(value) => Self::validate_title(value)?,
      None => current.title,
    };
    let notes = match &patch.notes {
      Some(None) => None,
      Some(Some(value)) => {
        validate_optional_text(Some(value), MAX_TASK_NOTES_LENGTH, "Notele")?
      }
      None => current.notes,
    };
    let category_id = match patch.category_id {
      Some(None) => None,
      Some(Some(value)) => {
        Self::ensure_nomenclature(&tx, value, "task_category")?;
        Some(value)
      }
      None => current.category_id,
    };
    let event_id = match patch.event_id {
      Some(None) => None,
      Some(Some(value)) => {
        Self::ensure_event(&tx, value)?;
        Some(value)
      }
      None => current.event_id,
    };
    let due_on = match &patch.due_on {
      Some(None) => None,
      Some(Some(value)) => Self::optional_date(Some(value))?,
      None => current.due_on,
    };

    tx.execute(
      "UPDATE tasks SET title = ?1, notes = ?2, category_id = ?3, event_id = ?4, \
       due_on = ?5, updated_at = datetime('now') WHERE id = ?6",
      params![title, notes, category_id, event_id, due_on, id],
    )?;
    let updated = Self::fetch(&tx, id, &self.today)?;
    tx.commit()?;
    Ok(updated)
  }

  fn toggle_done(&self, id: i64, done: bool) -> Result<Task, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch(&tx, id, &self.today)?;
    // Data finalizării se setează doar automat, la ziua locală curentă.
    let done_on: Option<String> = if done { Some(self.today.clone()) } else { None };
    tx.execute(
      "UPDATE tasks SET done_on = ?1, updated_at = datetime('now') WHERE id = ?2",
      params![done_on, id],
    )?;
    let updated = Self::fetch(&tx, id, &self.today)?;
    tx.commit()?;
    Ok(updated)
  }

  fn soft_delete(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch(&tx, id, &self.today)?;
    tx.execute(
      "UPDATE tasks SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn restore(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let exists: Option<i64> = tx
      .query_row("SELECT id FROM tasks WHERE id = ?1", [id], |row| row.get(0))
      .optional()?;
    if exists.is_none() {
      return Err(AppError::not_found("Sarcina nu există."));
    }
    let event_id: Option<i64> =
      tx.query_row("SELECT event_id FROM tasks WHERE id = ?1", [id], |row| row.get(0))?;
    if let Some(value) = event_id {
      Self::ensure_event(&tx, value)?;
    }
    tx.execute(
      "UPDATE tasks SET deleted_at = NULL, updated_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn bulk_soft_delete(&self, ids: &[i64]) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    for id in ids {
      Self::fetch(&tx, *id, &self.today)?;
      tx.execute(
        "UPDATE tasks SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?1",
        [id],
      )?;
    }
    tx.commit()?;
    Ok(())
  }

  fn bulk_mark_done(&self, ids: &[i64], done: bool) -> Result<Vec<Task>, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let done_on: Option<String> = if done { Some(self.today.clone()) } else { None };
    let mut updated = Vec::new();
    for id in ids {
      Self::fetch(&tx, *id, &self.today)?;
      tx.execute(
        "UPDATE tasks SET done_on = ?1, updated_at = datetime('now') WHERE id = ?2",
        params![done_on, id],
      )?;
      updated.push(Self::fetch(&tx, *id, &self.today)?);
    }
    tx.commit()?;
    Ok(updated)
  }

  fn summary(&self, event_id: Option<i64>) -> Result<TaskSummary, AppError> {
    let connection = self.db.conn()?;
    let today = self.today.clone();
    let week_end = Self::add_days(&today, 7);
    // Scopul evenimentului include sarcinile generale, ca la listare.
    let scope = match event_id {
      Some(_) => "deleted_at IS NULL AND (event_id = ?1 OR event_id IS NULL)",
      None => "deleted_at IS NULL",
    };
    let open: i64 = match event_id {
      Some(id) => connection.query_row(
        &format!("SELECT COUNT(*) FROM tasks WHERE {scope} AND done_on IS NULL"),
        [id],
        |row| row.get(0),
      )?,
      None => connection.query_row(
        &format!("SELECT COUNT(*) FROM tasks WHERE {scope} AND done_on IS NULL"),
        [],
        |row| row.get(0),
      )?,
    };
    let done: i64 = match event_id {
      Some(id) => connection.query_row(
        &format!("SELECT COUNT(*) FROM tasks WHERE {scope} AND done_on IS NOT NULL"),
        [id],
        |row| row.get(0),
      )?,
      None => connection.query_row(
        &format!("SELECT COUNT(*) FROM tasks WHERE {scope} AND done_on IS NOT NULL"),
        [],
        |row| row.get(0),
      )?,
    };
    let overdue_sql = format!(
      "SELECT COUNT(*) FROM tasks WHERE {scope} AND done_on IS NULL AND due_on < ?{}",
      if event_id.is_some() { 2 } else { 1 }
    );
    let overdue: i64 = match event_id {
      Some(id) => connection.query_row(&overdue_sql, params![id, today], |row| row.get(0))?,
      None => connection.query_row(&overdue_sql, params![today], |row| row.get(0))?,
    };
    let due_next_7_days = match week_end {
      Some(ref end) => {
        let due_sql = format!(
          "SELECT COUNT(*) FROM tasks WHERE {scope} AND done_on IS NULL AND due_on >= ?{} AND due_on <= ?{}",
          if event_id.is_some() { 2 } else { 1 },
          if event_id.is_some() { 3 } else { 2 }
        );
        match event_id {
          Some(id) => connection.query_row(&due_sql, params![id, today, end], |row| row.get(0))?,
          None => connection.query_row(&due_sql, params![today, end], |row| row.get(0))?,
        }
      }
      None => 0,
    };

    let upcoming_sql = match event_id {
      Some(_) => format!(
        "{} WHERE {scope} AND done_on IS NULL AND due_on IS NOT NULL \
         ORDER BY due_on, id LIMIT 3",
        Self::SELECT
      ),
      None => format!(
        "{} WHERE {scope} AND done_on IS NULL AND due_on IS NOT NULL \
         ORDER BY due_on, id LIMIT 3",
        Self::SELECT
      ),
    };
    let mut statement = connection.prepare(&upcoming_sql)?;
    let mut upcoming: Vec<Task> = Vec::new();
    match event_id {
      Some(id) => {
        let rows = statement.query_map([id], |row| Self::map_row(row, &today))?;
        for row in rows {
          upcoming.push(row?);
        }
      }
      None => {
        let rows = statement.query_map([], |row| Self::map_row(row, &today))?;
        for row in rows {
          upcoming.push(row?);
        }
      }
    }

    Ok(TaskSummary {
      open,
      overdue,
      done,
      due_next_7_days,
      upcoming,
    })
  }
}