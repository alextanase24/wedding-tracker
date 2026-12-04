use rusqlite::{params, Connection, OptionalExtension, Row, TransactionBehavior};

use crate::db::Db;
use crate::error::AppError;
use crate::models::{Event, EventDeleteOutcome, EventPatch, NewEvent};
use crate::repos::EventRepo;
use crate::validation::{validate_date, validate_event_name, validate_optional_text, MAX_EVENT_LOCATION_LENGTH};

/// Implementarea SQLite a operațiilor pe evenimente.
pub struct SqliteEventRepo<'a> {
  db: &'a Db,
}

impl<'a> SqliteEventRepo<'a> {
  /// Creează repository-ul peste baza de date dată.
  pub fn new(db: &'a Db) -> Self {
    Self { db }
  }

  /// Transformă un rând SQL în modelul de domeniu.
  fn map_row(row: &Row<'_>) -> rusqlite::Result<Event> {
    Ok(Event {
      id: row.get(0)?,
      name: row.get(1)?,
      date: row.get(2)?,
      location: row.get(3)?,
      is_estimated: row.get::<_, i64>(4)? != 0,
    })
  }

  /// Citește un eveniment activ după identificator.
  fn fetch(connection: &Connection, id: i64) -> Result<Event, AppError> {
    connection
      .query_row(
        "SELECT id, name, date, location, is_estimated FROM events \
         WHERE id = ?1 AND deleted_at IS NULL",
        [id],
        Self::map_row,
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Evenimentul nu există."))
  }

  /// Verifică dacă numele este deja folosit de un alt eveniment activ.
  fn ensure_unique_name(
    connection: &Connection,
    name: &str,
    exclude_id: Option<i64>,
  ) -> Result<(), AppError> {
    let duplicate: i64 = connection.query_row(
      "SELECT COUNT(*) FROM events WHERE name = ?1 AND deleted_at IS NULL \
       AND (?2 IS NULL OR id <> ?2)",
      params![name, exclude_id],
      |row| row.get(0),
    )?;
    if duplicate > 0 {
      return Err(AppError::validation(format!(
        "Există deja un eveniment cu numele „{name}”."
      )));
    }
    Ok(())
  }
}

impl EventRepo for SqliteEventRepo<'_> {
  fn list(&self) -> Result<Vec<Event>, AppError> {
    let connection = self.db.conn()?;
    let mut statement = connection.prepare(
      "SELECT id, name, date, location, is_estimated FROM events \
       WHERE deleted_at IS NULL ORDER BY date IS NULL, date, id",
    )?;
    let rows = statement.query_map([], Self::map_row)?;
    let mut events = Vec::new();
    for row in rows {
      events.push(row?);
    }
    Ok(events)
  }

  fn create(&self, input: &NewEvent) -> Result<Event, AppError> {
    let name = validate_event_name(&input.name)?;
    let date = match input.date.as_deref() {
      Some(value) if !value.trim().is_empty() => Some(validate_date(value)?),
      _ => None,
    };
    let location = validate_optional_text(
      input.location.as_deref(),
      MAX_EVENT_LOCATION_LENGTH,
      "Locația",
    )?;
    // Invarianță: fără dată => estimat; cu dată => estimat doar dacă e cerut explicit.
    let is_estimated = date.is_none() || input.is_estimated;

    let mut connection = self.db.conn()?;
    // Verificarea de nume unic și inserarea trebuie serializate: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_unique_name(&tx, &name, None)?;
    tx.execute(
      "INSERT INTO events (name, date, location, is_estimated) VALUES (?1, ?2, ?3, ?4)",
      params![name, date, location, i64::from(is_estimated)],
    )?;
    let id = tx.last_insert_rowid();
    let created = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(created)
  }

  fn update(&self, id: i64, patch: &EventPatch) -> Result<Event, AppError> {
    let mut connection = self.db.conn()?;
    // Verificarea de nume unic și scrierea trebuie serializate: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch(&tx, id)?;

    let name = match &patch.name {
      Some(value) => validate_event_name(value)?,
      None => current.name.clone(),
    };
    if name != current.name {
      Self::ensure_unique_name(&tx, &name, Some(id))?;
    }
    let date = match &patch.date {
      Some(None) => None,
      Some(Some(value)) if value.trim().is_empty() => None,
      Some(Some(value)) => Some(validate_date(value)?),
      None => current.date,
    };
    let location = match &patch.location {
      Some(None) => None,
      Some(Some(value)) => validate_optional_text(
        Some(value),
        MAX_EVENT_LOCATION_LENGTH,
        "Locația",
      )?,
      None => current.location,
    };
    // Invarianță: fără dată => estimat; dată setată => estimat doar dacă e cerut explicit.
    let is_estimated = if date.is_none() {
      true
    } else if let Some(explicit) = patch.is_estimated {
      explicit
    } else if patch.date.is_some() {
      false
    } else {
      current.is_estimated
    };

    tx.execute(
      "UPDATE events SET name = ?1, date = ?2, location = ?3, is_estimated = ?4 WHERE id = ?5",
      params![name, date, location, i64::from(is_estimated), id],
    )?;
    let updated = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(updated)
  }

  fn soft_delete(&self, id: i64) -> Result<EventDeleteOutcome, AppError> {
    let mut connection = self.db.conn()?;
    // Deconectarea invitațiilor și ștergerea evenimentului trebuie atomice.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch(&tx, id)?;

    // Se deconectează legăturile active ale evenimentului.
    let unlinked = tx.execute(
      "UPDATE invitations SET deleted_at = datetime('now') \
       WHERE event_id = ?1 AND deleted_at IS NULL",
      [id],
    )?;

    // Invitațiile rămase șterse logic pentru acest eveniment se elimină definitiv.
    tx.execute(
      "DELETE FROM invitations WHERE event_id = ?1 AND deleted_at IS NOT NULL",
      [id],
    )?;

    // Punctele active ale evenimentului se șterge logic; cele deja din coș dispar definitiv.
    let itinerary_items = tx.query_row(
      "SELECT COUNT(*) FROM itinerary_items WHERE event_id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get::<_, i64>(0),
    )?;
    tx.execute(
      "DELETE FROM itinerary_items WHERE event_id = ?1 AND deleted_at IS NOT NULL",
      [id],
    )?;
    tx.execute(
      "UPDATE itinerary_items SET deleted_at = datetime('now'), updated_at = datetime('now') \
       WHERE event_id = ?1 AND deleted_at IS NULL",
      [id],
    )?;

    // Cheltuielile evenimentului (active și din coș) devin generale.
    let expenses_unlinked = tx.query_row(
      "SELECT COUNT(*) FROM expenses WHERE event_id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get::<_, i64>(0),
    )?;
    tx.execute(
      "UPDATE expenses SET event_id = NULL, updated_at = datetime('now') \
       WHERE event_id = ?1",
      [id],
    )?;

    // Sarcinile evenimentului (active și din coș) devin generale.
    let tasks_unlinked = tx.query_row(
      "SELECT COUNT(*) FROM tasks WHERE event_id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get::<_, i64>(0),
    )?;
    tx.execute(
      "UPDATE tasks SET event_id = NULL, updated_at = datetime('now') \
       WHERE event_id = ?1",
      [id],
    )?;

    // Cadourile evenimentului (active și din coș) devin generale.
    let gifts_unlinked = tx.query_row(
      "SELECT COUNT(*) FROM gifts WHERE event_id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get::<_, i64>(0),
    )?;
    tx.execute(
      "UPDATE gifts SET event_id = NULL, updated_at = datetime('now') \
       WHERE event_id = ?1",
      [id],
    )?;

    // Elementele active din meniu se șterg logic; cele deja din coș dispar definitiv.
    let menu_items = tx.query_row(
      "SELECT COUNT(*) FROM menu_items WHERE event_id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get::<_, i64>(0),
    )?;
    tx.execute(
      "DELETE FROM menu_items WHERE event_id = ?1 AND deleted_at IS NOT NULL",
      [id],
    )?;
    tx.execute(
      "UPDATE menu_items SET deleted_at = datetime('now'), updated_at = datetime('now') \
       WHERE event_id = ?1 AND deleted_at IS NULL",
      [id],
    )?;

    // Mesele evenimentului: cele active se șterg logic, cele din coș dispar definitiv.
    let tables = tx.query_row(
      "SELECT COUNT(*) FROM seating_tables WHERE event_id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get::<_, i64>(0),
    )?;
    tx.execute("DELETE FROM seat_assignments WHERE event_id = ?1", [id])?;
    tx.execute(
      "DELETE FROM seating_tables WHERE event_id = ?1 AND deleted_at IS NOT NULL",
      [id],
    )?;
    tx.execute(
      "UPDATE seating_tables SET deleted_at = datetime('now'), updated_at = datetime('now') \
       WHERE event_id = ?1 AND deleted_at IS NULL",
      [id],
    )?;

    tx.execute(
      "UPDATE events SET deleted_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(EventDeleteOutcome {
      unlinked: unlinked as i64 + expenses_unlinked + tasks_unlinked + gifts_unlinked,
      itinerary_items,
      menu_items,
      tables,
    })
  }

  fn usage_count(&self, id: i64) -> Result<i64, AppError> {
    let connection = self.db.conn()?;
    let count: i64 = connection.query_row(
      "SELECT COUNT(*) FROM invitations WHERE event_id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get(0),
    )?;
    Ok(count)
  }
}
