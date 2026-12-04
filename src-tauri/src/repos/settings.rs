use rusqlite::{params, OptionalExtension};

use crate::db::Db;
use crate::error::AppError;
use crate::repos::SettingsRepo;
use crate::validation::{validate_settings_key, validate_settings_value};

/// Implementarea SQLite a setărilor aplicației.
pub struct SqliteSettingsRepo<'a> {
  db: &'a Db,
}

impl<'a> SqliteSettingsRepo<'a> {
  /// Creează repository-ul peste baza de date dată.
  pub fn new(db: &'a Db) -> Self {
    Self { db }
  }
}

impl SettingsRepo for SqliteSettingsRepo<'_> {
  fn get(&self, key: &str) -> Result<Option<String>, AppError> {
    let trimmed_key = validate_settings_key(key)?;
    let connection = self.db.conn()?;
    let value = connection
      .query_row(
        "SELECT value FROM app_settings WHERE key = ?1",
        [trimmed_key],
        |row| row.get::<_, String>(0),
      )
      .optional()?;
    Ok(value)
  }

  fn set(&self, key: &str, value: &str) -> Result<(), AppError> {
    let trimmed_key = validate_settings_key(key)?;
    validate_settings_value(value)?;
    let connection = self.db.conn()?;
    connection.execute(
      "INSERT INTO app_settings (key, value) VALUES (?1, ?2) \
       ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      params![trimmed_key, value],
    )?;
    Ok(())
  }
}
