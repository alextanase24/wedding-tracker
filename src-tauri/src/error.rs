use std::fmt;

use serde::Serialize;

/// Eroare tipizată, serializabilă, întoarsă de toate comenzile Tauri.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AppError {
  /// Date invalide primite de la interfață.
  Validation { message: String },
  /// Înregistrarea cerută nu există.
  NotFound { message: String },
  /// Înregistrarea este folosită în altă parte și nu poate fi ștearsă.
  InUse { message: String, count: i64 },
  /// Rândurile de sistem pot fi doar redenumite.
  SystemRow { message: String },
  /// Eroare la nivelul bazei de date.
  Database { message: String },
}

impl AppError {
  /// Construiește o eroare de validare.
  pub fn validation(message: impl Into<String>) -> Self {
    Self::Validation { message: message.into() }
  }

  /// Construiește o eroare "nu există".
  pub fn not_found(message: impl Into<String>) -> Self {
    Self::NotFound { message: message.into() }
  }

  /// Construiește o eroare de blocare la ștergere, cu numărul de utilizări.
  pub fn in_use(message: impl Into<String>, count: i64) -> Self {
    Self::InUse { message: message.into(), count }
  }

  /// Construiește o eroare pentru rândurile de sistem.
  pub fn system_row(message: impl Into<String>) -> Self {
    Self::SystemRow { message: message.into() }
  }

  /// Construiește o eroare de bază de date.
  pub fn database(message: impl Into<String>) -> Self {
    Self::Database { message: message.into() }
  }
}

impl fmt::Display for AppError {
  fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
    match self {
      Self::Validation { message }
      | Self::NotFound { message }
      | Self::SystemRow { message }
      | Self::Database { message } => write!(formatter, "{message}"),
      Self::InUse { message, count } => write!(formatter, "{message} ({count})"),
    }
  }
}

impl std::error::Error for AppError {}

impl From<rusqlite::Error> for AppError {
  fn from(error: rusqlite::Error) -> Self {
    // Detaliile SQLite rămân în log doar în build-urile de dezvoltare.
    if cfg!(debug_assertions) {
      eprintln!("Eroare SQLite: {error}");
    }
    Self::database("Eroare internă la baza de date.")
  }
}

impl From<rusqlite_migration::Error> for AppError {
  fn from(error: rusqlite_migration::Error) -> Self {
    if cfg!(debug_assertions) {
      eprintln!("Eroare de migrare SQLite: {error}");
    }
    Self::database("Eroare internă la baza de date.")
  }
}
