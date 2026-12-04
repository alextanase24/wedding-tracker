use rusqlite::{params, params_from_iter, Connection, OptionalExtension, Row, TransactionBehavior};
use rusqlite::types::Value;

use crate::db::Db;
use crate::error::AppError;
use crate::models::{Gift, GiftFilter, GiftPatch, GiftSummary, NewGift};
use crate::repos::GiftRepo;
use crate::validation::{
  validate_date, validate_money, validate_optional_text, MAX_GIFT_DESCRIPTION_LENGTH,
  MAX_GIFT_GIVER_NAME_LENGTH, MAX_GIFT_NOTES_LENGTH,
};

/// Implementarea SQLite a operațiilor pe cadouri.
pub struct SqliteGiftRepo<'a> {
  db: &'a Db,
}

impl<'a> SqliteGiftRepo<'a> {
  /// Creează repository-ul peste baza de date dată.
  pub fn new(db: &'a Db) -> Self {
    Self { db }
  }

  /// Coloanele cadoului, cu numele donatorului calculat, în ordinea lui `map_row`.
  const SELECT: &'static str = "SELECT g.id, g.guest_id, g.giver_name, g.event_id, \
     g.gift_type_id, g.amount, g.description, g.received_on, g.notes, \
     g.deleted_at, g.created_at, g.updated_at, \
     CASE WHEN g.guest_id IS NOT NULL AND gu.deleted_at IS NOT NULL THEN 'Invitat șters' \
          WHEN g.guest_id IS NOT NULL \
          THEN COALESCE(NULLIF(trim(gu.name), ''), 'Invitat șters') \
          ELSE g.giver_name END AS giver_display_name \
     FROM gifts g LEFT JOIN guests gu ON gu.id = g.guest_id";

  /// Transformă un rând SQL în modelul de domeniu.
  fn map_row(row: &Row<'_>) -> rusqlite::Result<Gift> {
    Ok(Gift {
      id: row.get(0)?,
      guest_id: row.get(1)?,
      giver_name: row.get(2)?,
      event_id: row.get(3)?,
      gift_type_id: row.get(4)?,
      amount: row.get(5)?,
      description: row.get(6)?,
      received_on: row.get(7)?,
      notes: row.get(8)?,
      deleted_at: row.get(9)?,
      created_at: row.get(10)?,
      updated_at: row.get(11)?,
      giver_display_name: row.get(12)?,
    })
  }

  /// Citește un cadou activ după identificator.
  fn fetch(connection: &Connection, id: i64) -> Result<Gift, AppError> {
    let sql = format!("{} WHERE g.id = ?1 AND g.deleted_at IS NULL", Self::SELECT);
    connection
      .query_row(&sql, [id], Self::map_row)
      .optional()?
      .ok_or_else(|| AppError::not_found("Cadoul nu există."))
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

  /// Verifică că invitatul există și este activ.
  fn ensure_guest(connection: &Connection, id: i64) -> Result<(), AppError> {
    let found: i64 = connection.query_row(
      "SELECT COUNT(*) FROM guests WHERE id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get(0),
    )?;
    if found == 0 {
      return Err(AppError::validation("Invitatul nu există."));
    }
    Ok(())
  }

  /// Verifică dacă tipul are codul monetar, caz în care suma devine obligatorie.
  fn is_monetary(connection: &Connection, type_id: i64) -> Result<bool, AppError> {
    let code: Option<String> = connection
      .query_row(
        "SELECT code FROM nomenclature WHERE id = ?1 AND kind = 'gift_type' AND deleted_at IS NULL",
        [type_id],
        |row| row.get(0),
      )
      .optional()?
      .flatten();
    match code {
      Some(code) => Ok(code == "cash"),
      None => Err(AppError::validation("Tipul cadoului nu există.")),
    }
  }

  /// Validează regula donatorului: exact unul dintre invitat și nume liber.
  fn validate_giver(guest_id: Option<i64>, giver_name: Option<&str>) -> Result<(), AppError> {
    let has_name = giver_name.map(str::trim).map(|text| !text.is_empty()).unwrap_or(false);
    if guest_id.is_some() == has_name {
      return Err(AppError::validation(
        "Alege un invitat sau completează numele donatorului, nu pe amândouă.",
      ));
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

  /// Validează suma, cerând-o pentru tipurile monetare.
  fn validate_amount(
    connection: &Connection,
    type_id: i64,
    amount: Option<i64>,
  ) -> Result<Option<i64>, AppError> {
    let monetary = Self::is_monetary(connection, type_id)?;
    match amount {
      Some(value) => Ok(Some(validate_money(value, "Suma")?)),
      None if monetary => Err(AppError::validation(
        "Suma este obligatorie pentru tipurile monetare.",
      )),
      None => Ok(None),
    }
  }

  /// Sortează cadourile după criteriul cerut, în memorie.
  fn sort(gifts: &mut [Gift], sort: Option<&str>) {
    match sort {
      Some("giver") => gifts.sort_by(|a, b| {
        a.giver_display_name
          .to_lowercase()
          .cmp(&b.giver_display_name.to_lowercase())
      }),
      Some("amount") => gifts.sort_by(|a, b| b.amount.unwrap_or(0).cmp(&a.amount.unwrap_or(0))),
      _ => gifts.sort_by(|a, b| {
        // Cadourile fără dată vin la final, indiferent de criteriul ales.
        let by_date = match (&a.received_on, &b.received_on) {
          (Some(left), Some(right)) => left.cmp(right),
          (Some(_), None) => std::cmp::Ordering::Less,
          (None, Some(_)) => std::cmp::Ordering::Greater,
          (None, None) => std::cmp::Ordering::Equal,
        };
        by_date.then_with(|| a.id.cmp(&b.id))
      }),
    }
  }
}

impl GiftRepo for SqliteGiftRepo<'_> {
  fn list(&self, filter: &GiftFilter) -> Result<Vec<Gift>, AppError> {
    let connection = self.db.conn()?;
    let mut conditions: Vec<String> = vec!["g.deleted_at IS NULL".to_string()];
    let mut values: Vec<Value> = Vec::new();
    let mut index = 1;

    if let Some(event_id) = filter.event_id {
      // Evenimentul ales afișează cadourile lui plus cele generale.
      conditions.push(format!("(g.event_id = ?{index} OR g.event_id IS NULL)"));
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
          "(g.giver_name LIKE ?{index} ESCAPE '\\' \
           OR COALESCE(gu.name, '') LIKE ?{} ESCAPE '\\' \
           OR COALESCE(g.notes, '') LIKE ?{} ESCAPE '\\' \
           OR COALESCE(g.description, '') LIKE ?{} ESCAPE '\\')",
          index + 1,
          index + 2,
          index + 3
        ));
        values.push(Value::from(pattern.clone()));
        values.push(Value::from(pattern.clone()));
        values.push(Value::from(pattern.clone()));
        values.push(Value::from(pattern));
        index += 4;
      }
    }
    if let Some(gift_type_id) = filter.gift_type_id {
      conditions.push(format!("g.gift_type_id = ?{index}"));
      values.push(Value::from(gift_type_id));
      index += 1;
    }
    let _ = index;

    let sql = format!(
      "{} WHERE {}",
      Self::SELECT,
      conditions.join(" AND ")
    );
    let mut statement = connection.prepare(&sql)?;
    let rows = statement.query_map(params_from_iter(values), Self::map_row)?;
    let mut gifts = Vec::new();
    for row in rows {
      gifts.push(row?);
    }

    Self::sort(&mut gifts, filter.sort.as_deref());
    Ok(gifts)
  }

  fn get(&self, id: i64) -> Result<Gift, AppError> {
    let connection = self.db.conn()?;
    Self::fetch(&connection, id)
  }

  fn create(&self, input: &NewGift) -> Result<Gift, AppError> {
    let giver_name = validate_optional_text(
      input.giver_name.as_deref(),
      MAX_GIFT_GIVER_NAME_LENGTH,
      "Numele donatorului",
    )?;
    Self::validate_giver(input.guest_id, giver_name.as_deref())?;
    let description = validate_optional_text(
      input.description.as_deref(),
      MAX_GIFT_DESCRIPTION_LENGTH,
      "Descrierea",
    )?;
    let notes = validate_optional_text(
      input.notes.as_deref(),
      MAX_GIFT_NOTES_LENGTH,
      "Notele",
    )?;
    let received_on = Self::optional_date(input.received_on.as_deref())?;

    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    if let Some(guest_id) = input.guest_id {
      Self::ensure_guest(&tx, guest_id)?;
    }
    Self::ensure_nomenclature(&tx, input.gift_type_id, "gift_type")?;
    if let Some(event_id) = input.event_id {
      Self::ensure_event(&tx, event_id)?;
    }
    let amount = Self::validate_amount(&tx, input.gift_type_id, input.amount)?;
    tx.execute(
      "INSERT INTO gifts (guest_id, giver_name, event_id, gift_type_id, amount, \
       description, received_on, notes) \
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
      params![
        input.guest_id,
        giver_name,
        input.event_id,
        input.gift_type_id,
        amount,
        description,
        received_on,
        notes,
      ],
    )?;
    let id = tx.last_insert_rowid();
    let created = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(created)
  }

  fn update(&self, id: i64, patch: &GiftPatch) -> Result<Gift, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch(&tx, id)?;

    let guest_id = match patch.guest_id {
      Some(None) => None,
      Some(Some(value)) => {
        Self::ensure_guest(&tx, value)?;
        Some(value)
      }
      None => current.guest_id,
    };
    let giver_name = match &patch.giver_name {
      Some(None) => None,
      Some(Some(value)) => {
        validate_optional_text(Some(value), MAX_GIFT_GIVER_NAME_LENGTH, "Numele donatorului")?
      }
      None => current.giver_name,
    };
    Self::validate_giver(guest_id, giver_name.as_deref())?;

    let event_id = match patch.event_id {
      Some(None) => None,
      Some(Some(value)) => {
        Self::ensure_event(&tx, value)?;
        Some(value)
      }
      None => current.event_id,
    };
    let gift_type_id = match patch.gift_type_id {
      Some(value) => {
        Self::ensure_nomenclature(&tx, value, "gift_type")?;
        value
      }
      None => current.gift_type_id,
    };
    let amount = match patch.amount {
      Some(None) => None,
      Some(Some(value)) => Some(validate_money(value, "Suma")?),
      None => current.amount,
    };
    if amount.is_none() && Self::is_monetary(&tx, gift_type_id)? {
      return Err(AppError::validation(
        "Suma este obligatorie pentru tipurile monetare.",
      ));
    }
    let description = match &patch.description {
      Some(None) => None,
      Some(Some(value)) => {
        validate_optional_text(Some(value), MAX_GIFT_DESCRIPTION_LENGTH, "Descrierea")?
      }
      None => current.description,
    };
    let received_on = match &patch.received_on {
      Some(None) => None,
      Some(Some(value)) => Self::optional_date(Some(value))?,
      None => current.received_on,
    };
    let notes = match &patch.notes {
      Some(None) => None,
      Some(Some(value)) => {
        validate_optional_text(Some(value), MAX_GIFT_NOTES_LENGTH, "Notele")?
      }
      None => current.notes,
    };

    tx.execute(
      "UPDATE gifts SET guest_id = ?1, giver_name = ?2, event_id = ?3, \
       gift_type_id = ?4, amount = ?5, description = ?6, received_on = ?7, \
       notes = ?8, updated_at = datetime('now') WHERE id = ?9",
      params![
        guest_id,
        giver_name,
        event_id,
        gift_type_id,
        amount,
        description,
        received_on,
        notes,
        id,
      ],
    )?;
    let updated = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(updated)
  }

  fn soft_delete(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch(&tx, id)?;
    tx.execute(
      "UPDATE gifts SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn restore(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let exists: Option<i64> = tx
      .query_row("SELECT id FROM gifts WHERE id = ?1", [id], |row| row.get(0))
      .optional()?;
    if exists.is_none() {
      return Err(AppError::not_found("Cadoul nu există."));
    }
    let guest_id: Option<i64> =
      tx.query_row("SELECT guest_id FROM gifts WHERE id = ?1", [id], |row| row.get(0))?;
    if let Some(value) = guest_id {
      Self::ensure_guest(&tx, value)?;
    }
    let event_id: Option<i64> =
      tx.query_row("SELECT event_id FROM gifts WHERE id = ?1", [id], |row| row.get(0))?;
    if let Some(value) = event_id {
      Self::ensure_event(&tx, value)?;
    }
    tx.execute(
      "UPDATE gifts SET deleted_at = NULL, updated_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn bulk_soft_delete(&self, ids: &[i64]) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    for id in ids {
      Self::fetch(&tx, *id)?;
      tx.execute(
        "UPDATE gifts SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?1",
        [id],
      )?;
    }
    tx.commit()?;
    Ok(())
  }

  fn bulk_set_event(&self, ids: &[i64], event_id: Option<i64>) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    if let Some(value) = event_id {
      Self::ensure_event(&tx, value)?;
    }
    for id in ids {
      Self::fetch(&tx, *id)?;
      tx.execute(
        "UPDATE gifts SET event_id = ?1, updated_at = datetime('now') WHERE id = ?2",
        params![event_id, id],
      )?;
    }
    tx.commit()?;
    Ok(())
  }

  fn summary(&self, event_id: Option<i64>) -> Result<GiftSummary, AppError> {
    let connection = self.db.conn()?;
    // Scopul evenimentului include cadourile generale, ca la listare.
    let (scope, args): (&str, Vec<Value>) = match event_id {
      Some(id) => (
        "deleted_at IS NULL AND (event_id = ?1 OR event_id IS NULL)",
        vec![Value::from(id)],
      ),
      None => ("deleted_at IS NULL", Vec::new()),
    };
    let row = connection.query_row(
      &format!(
        "SELECT \
           COALESCE(SUM(CASE WHEN amount IS NOT NULL \
                AND gift_type_id IN \
                  (SELECT id FROM nomenclature WHERE kind = 'gift_type' AND code = 'cash' \
                   AND deleted_at IS NULL) \
                THEN amount ELSE 0 END), 0), \
           COUNT(*) \
         FROM gifts WHERE {scope}"
      ),
      params_from_iter(args),
      |row| {
        Ok(GiftSummary {
          money_total: row.get(0)?,
          gifts_count: row.get(1)?,
        })
      },
    )?;
    Ok(row)
  }
}