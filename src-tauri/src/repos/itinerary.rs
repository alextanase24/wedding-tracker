use std::collections::HashSet;

use rusqlite::{params, Connection, OptionalExtension, Row, TransactionBehavior};

use crate::db::Db;
use crate::error::AppError;
use crate::models::{ItineraryItem, ItineraryItemPatch, NewItineraryItem};
use crate::repos::ItineraryRepo;
use crate::validation::{
  validate_date, validate_itinerary_title, validate_optional_text, validate_time,
  MAX_ITINERARY_LOCATION_LENGTH, MAX_ITINERARY_NOTES_LENGTH, MAX_ITINERARY_RESPONSIBLE_LENGTH,
};

/// Implementarea SQLite a operațiilor pe programul evenimentului.
pub struct SqliteItineraryRepo<'a> {
  db: &'a Db,
}

impl<'a> SqliteItineraryRepo<'a> {
  /// Creează repository-ul peste baza de date dată.
  pub fn new(db: &'a Db) -> Self {
    Self { db }
  }

  /// Coloanele punctului din program, în ordinea lui `map_row`.
  const SELECT: &'static str = "SELECT id, event_id, title, start_time, day_date, location, \
     responsible, notes, sort_order, deleted_at, created_at, updated_at FROM itinerary_items";

  /// Transformă un rând SQL în modelul de domeniu.
  fn map_row(row: &Row<'_>) -> rusqlite::Result<ItineraryItem> {
    Ok(ItineraryItem {
      id: row.get(0)?,
      event_id: row.get(1)?,
      title: row.get(2)?,
      start_time: row.get(3)?,
      day_date: row.get(4)?,
      location: row.get(5)?,
      responsible: row.get(6)?,
      notes: row.get(7)?,
      sort_order: row.get(8)?,
      deleted_at: row.get(9)?,
      created_at: row.get(10)?,
      updated_at: row.get(11)?,
    })
  }

  /// Citește un punct activ după identificator.
  fn fetch(connection: &Connection, id: i64) -> Result<ItineraryItem, AppError> {
    let sql = format!("{} WHERE id = ?1 AND deleted_at IS NULL", Self::SELECT);
    connection
      .query_row(&sql, [id], Self::map_row)
      .optional()?
      .ok_or_else(|| AppError::not_found("Punctul din program nu există."))
  }

  /// Listează punctele active ale unui eveniment, în ordinea afișării.
  fn fetch_all(connection: &Connection, event_id: i64) -> Result<Vec<ItineraryItem>, AppError> {
    let sql = format!(
      "{} WHERE event_id = ?1 AND deleted_at IS NULL ORDER BY sort_order, id",
      Self::SELECT
    );
    let mut statement = connection.prepare(&sql)?;
    let rows = statement.query_map([event_id], Self::map_row)?;
    let mut items = Vec::new();
    for row in rows {
      items.push(row?);
    }
    Ok(items)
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

  /// Normalizează o oră opțională; textul gol este respins, ca ora lipsă să fie `None`.
  fn optional_time(value: Option<&str>) -> Result<Option<String>, AppError> {
    match value {
      None => Ok(None),
      Some(text) => Ok(Some(validate_time(text)?)),
    }
  }

  /// Normalizează o zi opțională; textul gol devine `None`.
  fn optional_date(value: Option<&str>) -> Result<Option<String>, AppError> {
    match value {
      Some(text) if !text.trim().is_empty() => Ok(Some(validate_date(text)?)),
      _ => Ok(None),
    }
  }
}

impl ItineraryRepo for SqliteItineraryRepo<'_> {
  fn list(&self, event_id: i64) -> Result<Vec<ItineraryItem>, AppError> {
    let connection = self.db.conn()?;
    Self::fetch_all(&connection, event_id)
  }

  fn create(&self, input: &NewItineraryItem) -> Result<ItineraryItem, AppError> {
    let title = validate_itinerary_title(&input.title)?;
    let start_time = Self::optional_time(input.start_time.as_deref())?;
    let day_date = Self::optional_date(input.day_date.as_deref())?;
    let location = validate_optional_text(
      input.location.as_deref(),
      MAX_ITINERARY_LOCATION_LENGTH,
      "Locația",
    )?;
    let responsible = validate_optional_text(
      input.responsible.as_deref(),
      MAX_ITINERARY_RESPONSIBLE_LENGTH,
      "Responsabilul",
    )?;
    let notes = validate_optional_text(
      input.notes.as_deref(),
      MAX_ITINERARY_NOTES_LENGTH,
      "Notele",
    )?;

    let mut connection = self.db.conn()?;
    // Calculul poziției de final și inserarea trebuie serializate.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, input.event_id)?;
    let sort_order: i64 = tx.query_row(
      "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM itinerary_items \
       WHERE event_id = ?1 AND deleted_at IS NULL",
      [input.event_id],
      |row| row.get(0),
    )?;
    tx.execute(
      "INSERT INTO itinerary_items \
       (event_id, title, start_time, day_date, location, responsible, notes, sort_order) \
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
      params![
        input.event_id,
        title,
        start_time,
        day_date,
        location,
        responsible,
        notes,
        sort_order
      ],
    )?;
    let id = tx.last_insert_rowid();
    let created = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(created)
  }

  fn update(&self, id: i64, patch: &ItineraryItemPatch) -> Result<ItineraryItem, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch(&tx, id)?;

    let title = match &patch.title {
      Some(value) => validate_itinerary_title(value)?,
      None => current.title,
    };
    let start_time = match &patch.start_time {
      Some(None) => None,
      Some(Some(value)) => Self::optional_time(Some(value))?,
      None => current.start_time,
    };
    let day_date = match &patch.day_date {
      Some(None) => None,
      Some(Some(value)) => Self::optional_date(Some(value))?,
      None => current.day_date,
    };
    let location = match &patch.location {
      Some(None) => None,
      Some(Some(value)) => validate_optional_text(
        Some(value),
        MAX_ITINERARY_LOCATION_LENGTH,
        "Locația",
      )?,
      None => current.location,
    };
    let responsible = match &patch.responsible {
      Some(None) => None,
      Some(Some(value)) => validate_optional_text(
        Some(value),
        MAX_ITINERARY_RESPONSIBLE_LENGTH,
        "Responsabilul",
      )?,
      None => current.responsible,
    };
    let notes = match &patch.notes {
      Some(None) => None,
      Some(Some(value)) => {
        validate_optional_text(Some(value), MAX_ITINERARY_NOTES_LENGTH, "Notele")?
      }
      None => current.notes,
    };

    tx.execute(
      "UPDATE itinerary_items SET title = ?1, start_time = ?2, day_date = ?3, location = ?4, \
       responsible = ?5, notes = ?6, updated_at = datetime('now') WHERE id = ?7",
      params![title, start_time, day_date, location, responsible, notes, id],
    )?;
    let updated = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(updated)
  }

  fn soft_delete(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch(&tx, id)?;
    // Ordinea rămâne neatinsă, ca restaurarea să readucă punctul la locul lui.
    tx.execute(
      "UPDATE itinerary_items SET deleted_at = datetime('now'), updated_at = datetime('now') \
       WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn restore(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let exists: Option<i64> = tx
      .query_row("SELECT id FROM itinerary_items WHERE id = ?1", [id], |row| {
        row.get(0)
      })
      .optional()?;
    if exists.is_none() {
      return Err(AppError::not_found("Punctul din program nu există."));
    }
    // Evenimentul poate fi fost șters între timp; punctul nu mai are unde reveni.
    let event_id: i64 =
      tx.query_row("SELECT event_id FROM itinerary_items WHERE id = ?1", [id], |row| {
        row.get(0)
      })?;
    Self::ensure_event(&tx, event_id)?;
    tx.execute(
      "UPDATE itinerary_items SET deleted_at = NULL, updated_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn reorder(&self, event_id: i64, ordered_ids: &[i64]) -> Result<Vec<ItineraryItem>, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;

    let live = Self::fetch_all(&tx, event_id)?;
    let live_ids: HashSet<i64> = live.iter().map(|item| item.id).collect();
    let requested: HashSet<i64> = ordered_ids.iter().copied().collect();
    let exact = requested.len() == ordered_ids.len()
      && ordered_ids.len() == live_ids.len()
      && requested == live_ids;
    if !exact {
      return Err(AppError::validation(
        "Lista de reordonare trebuie să conțină exact punctele active ale evenimentului.",
      ));
    }

    for (index, id) in ordered_ids.iter().enumerate() {
      tx.execute(
        "UPDATE itinerary_items SET sort_order = ?1, updated_at = datetime('now') WHERE id = ?2",
        params![index as i64, id],
      )?;
    }
    let reordered = Self::fetch_all(&tx, event_id)?;
    tx.commit()?;
    Ok(reordered)
  }

  fn sort_by_time(&self, event_id: i64) -> Result<Vec<ItineraryItem>, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;

    let mut items = Self::fetch_all(&tx, event_id)?;
    // Sortare stabilă: întâi ziua, apoi ora; punctele fără zi, respectiv fără oră, la final.
    items.sort_by_key(|item| {
      (
        item.day_date.is_none(),
        item.day_date.clone(),
        item.start_time.is_none(),
        item.start_time.clone(),
      )
    });
    for (index, item) in items.iter().enumerate() {
      tx.execute(
        "UPDATE itinerary_items SET sort_order = ?1, updated_at = datetime('now') WHERE id = ?2",
        params![index as i64, item.id],
      )?;
    }
    let sorted = Self::fetch_all(&tx, event_id)?;
    tx.commit()?;
    Ok(sorted)
  }
}
