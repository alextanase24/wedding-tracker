use rusqlite::{params, Connection, OptionalExtension, Row, TransactionBehavior};

use crate::db::Db;
use crate::error::AppError;
use crate::models::{Household, NewHousehold};
use crate::repos::HouseholdRepo;
use crate::validation::validate_household_name;

/// Implementarea SQLite a operațiilor pe gospodării.
pub struct SqliteHouseholdRepo<'a> {
  db: &'a Db,
}

impl<'a> SqliteHouseholdRepo<'a> {
  /// Creează repository-ul peste baza de date dată.
  pub fn new(db: &'a Db) -> Self {
    Self { db }
  }

  /// Transformă un rând SQL în modelul de domeniu.
  fn map_row(row: &Row<'_>) -> rusqlite::Result<Household> {
    Ok(Household {
      id: row.get(0)?,
      name: row.get(1)?,
      member_count: row.get(2)?,
      deleted_at: row.get(3)?,
    })
  }

  /// Citește o gospodărie activă după identificator.
  fn fetch(connection: &Connection, id: i64) -> Result<Household, AppError> {
    connection
      .query_row(
        "SELECT h.id, h.name, \
         (SELECT COUNT(*) FROM guests g WHERE g.household_id = h.id AND g.deleted_at IS NULL), \
         h.deleted_at \
         FROM households h WHERE h.id = ?1 AND h.deleted_at IS NULL",
        [id],
        Self::map_row,
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Gospodăria nu există."))
  }

  /// Verifică dacă numele este deja folosit de altă gospodărie activă.
  fn ensure_unique_name(
    connection: &Connection,
    name: &str,
    exclude_id: Option<i64>,
  ) -> Result<(), AppError> {
    let duplicate: i64 = connection.query_row(
      "SELECT COUNT(*) FROM households WHERE name = ?1 AND deleted_at IS NULL \
       AND (?2 IS NULL OR id <> ?2)",
      params![name, exclude_id],
      |row| row.get(0),
    )?;
    if duplicate > 0 {
      return Err(AppError::validation(
        "Există deja un grup cu acest nume.",
      ));
    }
    Ok(())
  }
}

impl HouseholdRepo for SqliteHouseholdRepo<'_> {
  fn list(&self) -> Result<Vec<Household>, AppError> {
    let connection = self.db.conn()?;
    let mut statement = connection.prepare(
      "SELECT h.id, h.name, \
       (SELECT COUNT(*) FROM guests g WHERE g.household_id = h.id AND g.deleted_at IS NULL), \
       h.deleted_at \
       FROM households h WHERE h.deleted_at IS NULL ORDER BY h.name COLLATE NOCASE",
    )?;
    let rows = statement.query_map([], Self::map_row)?;
    let mut households = Vec::new();
    for row in rows {
      households.push(row?);
    }
    Ok(households)
  }

  fn create(&self, input: &NewHousehold) -> Result<Household, AppError> {
    let name = validate_household_name(&input.name)?;
    let mut connection = self.db.conn()?;
    // Verificarea de nume unic și inserarea trebuie serializate: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_unique_name(&tx, &name, None)?;
    tx.execute("INSERT INTO households (name) VALUES (?1)", [&name])?;
    let id = tx.last_insert_rowid();
    let created = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(created)
  }

  fn rename(&self, id: i64, name: &str) -> Result<Household, AppError> {
    let name = validate_household_name(name)?;
    let mut connection = self.db.conn()?;
    // Verificarea de nume unic și redenumirea trebuie serializate: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch(&tx, id)?;
    Self::ensure_unique_name(&tx, &name, Some(id))?;
    tx.execute(
      "UPDATE households SET name = ?1 WHERE id = ?2",
      params![name, id],
    )?;
    let renamed = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(renamed)
  }

  fn delete(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction()?;
    Self::fetch(&tx, id)?;
    // Membrii devin neasociați înainte de ștergerea logică a gospodăriei, inclusiv cei din coș.
    tx.execute(
      "UPDATE guests SET household_id = NULL, updated_at = datetime('now') \
       WHERE household_id = ?1",
      [id],
    )?;
    tx.execute(
      "UPDATE households SET deleted_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }
}