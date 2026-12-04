use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::Local;
use rusqlite::{Connection, OpenFlags};
use rusqlite_migration::{M, Migrations};
use serde::Serialize;

use crate::error::AppError;

/// Scriptul migrării 0001 (schema + nomenclatoarele).
const MIGRATION_0001: &str = include_str!("migrations/0001_init.sql");

/// Scriptul migrării 0002 (gospodării, invitați, invitații).
const MIGRATION_0002: &str = include_str!("migrations/0002_guests.sql");

/// Scriptul migrării 0003 (indexuri pentru chei străine).
const MIGRATION_0003: &str = include_str!("migrations/0003_indexes.sql");

/// Scriptul migrării 0004 (ștergere logică pentru evenimente).
const MIGRATION_0004: &str = include_str!("migrations/0004_events.sql");

/// Scriptul migrării 0005 (nume unic pentru gospodării).
const MIGRATION_0005: &str = include_str!("migrations/0005_households.sql");

/// Scriptul migrării 0006 (furnizori, cheltuieli, plăți).
const MIGRATION_0006: &str = include_str!("migrations/0006_budget.sql");

/// Scriptul migrării 0007 (sarcini).
const MIGRATION_0007: &str = include_str!("migrations/0007_tasks.sql");

/// Scriptul migrării 0008 (programul evenimentului).
const MIGRATION_0008: &str = include_str!("migrations/0008_itinerary.sql");

/// Scriptul migrării 0009 (ziua punctelor din program).
const MIGRATION_0009: &str = include_str!("migrations/0009_itinerary_day.sql");

/// Scriptul migrării 0010 (cadouri, nomenclatorul „gift_type”).
const MIGRATION_0010: &str = include_str!("migrations/0010_gifts.sql");

/// Scriptul migrării 0011 (meniu, restricții alimentare).
const MIGRATION_0011: &str = include_str!("migrations/0011_menu.sql");

/// Scriptul migrării 0012 (mese, așezări).
const MIGRATION_0012: &str = include_str!("migrations/0012_seating.sql");

/// Scriptul migrării 0013 (nomenclatorul „group”).
const MIGRATION_0013: &str = include_str!("migrations/0013_group_nomenclature.sql");

/// Scriptul migrării 0014 (layout-ul mesei: părți + poziții).
const MIGRATION_0014: &str = include_str!("migrations/0014_seating_layout.sql");

/// Scriptul migrării 0015 (spațiul între scaune).
const MIGRATION_0015: &str = include_str!("migrations/0015_seat_gap.sql");

/// Scriptul migrării 0016 (poziția și rotația mesei pe plan).
const MIGRATION_0016: &str = include_str!("migrations/0016_table_positions.sql");

/// Scriptul migrării 0017 (grupul invitatului din nomenclator).
const MIGRATION_0017: &str = include_str!("migrations/0017_guest_group_nomenclature.sql");

/// Starea partajată a bazei de date SQLite.
pub struct Db {
  connection: Mutex<Connection>,
  path: PathBuf,
}

/// Raportul unui import reușit.
#[derive(Debug, Serialize)]
pub struct DataImportReport {
  /// Numărul de copii de siguranță păstrate după import.
  pub backups_kept: usize,
  /// Versiunea schemei după aplicarea migrărilor pe fișierul importat.
  pub schema_version: i64,
}

/// Prefixul copiilor de siguranță create înainte de import.
const BACKUP_PREFIX: &str = "pre-import-";

/// Numărul maxim de copii de siguranță păstrate.
const MAX_BACKUPS: usize = 5;

/// Tabelele obligatorii într-un fișier de import.
const CORE_TABLES: [&str; 3] = ["events", "guests", "app_settings"];

impl Db {
  /// Deschide baza de date de la calea dată, aplică pragma-urile și migrările.
  pub fn open(path: &Path) -> Result<Self, AppError> {
    let connection = Connection::open(path)?;
    let connection = Self::init(connection)?;
    Ok(Self {
      connection: Mutex::new(connection),
      path: path.to_path_buf(),
    })
  }

  /// Deschide o bază de date în memorie (folosită în teste).
  pub fn in_memory() -> Result<Self, AppError> {
    let connection = Connection::open_in_memory()?;
    let connection = Self::init(connection)?;
    Ok(Self {
      connection: Mutex::new(connection),
      path: PathBuf::new(),
    })
  }

  /// Calea fișierului bazei de date (goală pentru bazele în memorie).
  pub fn path(&self) -> &Path {
    &self.path
  }

  /// Exportă o copie completă a bazei de date la calea dată, suprascriind fișierul existent.
  pub fn export_to(&self, dest: &Path) -> Result<(), AppError> {
    let connection = self.conn()?;
    let dir = Self::destination_dir(dest);
    fs::create_dir_all(dir)
      .map_err(|error| Self::io_error("Directorul de destinație nu a putut fi creat.", error))?;
    let temp = Self::temp_path(dir, "export");
    let _ = fs::remove_file(&temp);
    Self::vacuum_into(&connection, &temp)?;
    let result = Self::move_into_place(&temp, dest);
    if result.is_err() {
      let _ = fs::remove_file(&temp);
    }
    result
  }

  /// Înlocuiește baza de date curentă cu fișierul dat, după validare și copie de siguranță.
  pub fn replace_from(&self, src: &Path) -> Result<DataImportReport, AppError> {
    let latest = Self::latest_schema_version()?;
    let mut guard = self.conn()?;

    Self::validate_import_source(src, latest)?;

    let dir = Self::destination_dir(&self.path);
    let backups_dir = dir.join("backups");

    guard.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;

    let backup = Self::create_backup(&guard, &backups_dir)?;
    let backups_kept = Self::prune_backups(&backups_dir);

    // Eliberează handle-ul fișierului înainte de a-l suprascrie.
    let old = std::mem::replace(&mut *guard, Connection::open_in_memory()?);
    drop(old);

    let connection = match Self::install_file(&self.path, src) {
      Ok(connection) => connection,
      Err(error) => {
        Self::restore_backup(&self.path, &backup, &mut guard);
        return Err(Self::import_error(error, &backup));
      }
    };
    *guard = connection;

    let schema_version: i64 = guard.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    Ok(DataImportReport {
      backups_kept,
      schema_version,
    })
  }

  /// Versiunea maximă de schemă, dedusă din lista de migrări.
  fn latest_schema_version() -> Result<i64, AppError> {
    let mut probe = Connection::open_in_memory()?;
    Self::migrations().to_latest(&mut probe)?;
    Ok(probe.query_row("PRAGMA user_version", [], |row| row.get(0))?)
  }

  /// Verifică fișierul sursă înainte de a atinge baza de date curentă.
  fn validate_import_source(src: &Path, latest: i64) -> Result<(), AppError> {
    if !src.is_file() {
      return Err(AppError::validation("Fișierul ales nu există."));
    }
    let invalid = || AppError::validation("Fișierul ales nu este o bază de date validă.");
    let connection = Connection::open_with_flags(src, OpenFlags::SQLITE_OPEN_READ_ONLY)
      .map_err(|_| invalid())?;
    let check: String = connection
      .query_row("PRAGMA quick_check", [], |row| row.get(0))
      .map_err(|_| invalid())?;
    if !check.eq_ignore_ascii_case("ok") {
      return Err(AppError::validation(
        "Baza de date aleasă este deteriorată și nu poate fi importată.",
      ));
    }
    let version: i64 = connection.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if version > latest {
      return Err(AppError::validation(
        "Fișierul provine dintr-o versiune mai nouă a aplicației și nu poate fi importat.",
      ));
    }
    for table in CORE_TABLES {
      let exists: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)",
        [table],
        |row| row.get(0),
      )?;
      if !exists {
        return Err(AppError::validation(
          "Fișierul ales nu este o bază de date a aplicației.",
        ));
      }
    }
    Ok(())
  }

  /// Creează copia de siguranță a bazei curente, în directorul dat.
  fn create_backup(connection: &Connection, dir: &Path) -> Result<PathBuf, AppError> {
    fs::create_dir_all(dir).map_err(|error| {
      Self::io_error("Directorul copiilor de siguranță nu a putut fi creat.", error)
    })?;
    let stamp = Local::now().format("%Y%m%d-%H%M%S").to_string();
    let base = format!("{BACKUP_PREFIX}{stamp}");
    let mut candidate = dir.join(format!("{base}.db"));
    let mut index = 1;
    while candidate.exists() {
      candidate = dir.join(format!("{base}-{index}.db"));
      index += 1;
    }
    Self::vacuum_into(connection, &candidate)?;
    Ok(candidate)
  }

  /// Păstrează doar cele mai noi copii de siguranță și întoarce câte au rămas.
  fn prune_backups(dir: &Path) -> usize {
    let mut names: Vec<(String, PathBuf)> = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
      for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with(BACKUP_PREFIX) && name.ends_with(".db") {
          names.push((name, entry.path()));
        }
      }
    }
    names.sort_by(|left, right| right.0.cmp(&left.0));
    for (_, path) in names.iter().skip(MAX_BACKUPS) {
      let _ = fs::remove_file(path);
    }
    names.len().min(MAX_BACKUPS)
  }

  /// Copiază fișierul sursă peste baza de date și redeschide conexiunea.
  fn install_file(path: &Path, src: &Path) -> Result<Connection, AppError> {
    Self::remove_sidecars(path)?;
    fs::copy(src, path)
      .map_err(|error| Self::io_error("Fișierul importat nu a putut fi copiat.", error))?;
    let connection = Connection::open(path)?;
    Self::init(connection)
  }

  /// Reface, în cel mai bun caz, baza de date din copia de siguranță.
  fn restore_backup(path: &Path, backup: &Path, guard: &mut MutexGuard<'_, Connection>) {
    let placeholder = match Connection::open_in_memory() {
      Ok(connection) => connection,
      Err(_) => return,
    };
    let old = std::mem::replace(&mut **guard, placeholder);
    drop(old);
    if Self::remove_sidecars(path).is_err() {
      return;
    }
    if fs::copy(backup, path).is_err() {
      return;
    }
    let restored = Connection::open(path)
      .map_err(AppError::from)
      .and_then(Self::init);
    if let Ok(connection) = restored {
      **guard = connection;
    }
  }

  /// Eroul de import, cu locația copiei de siguranță în mesaj.
  fn import_error(error: AppError, backup: &Path) -> AppError {
    AppError::database(format!(
      "Importul nu a putut fi finalizat, iar baza de date a fost restaurată din copia de \
       siguranță {}. Detalii: {error}",
      backup.display()
    ))
  }

  /// Direcția în care se scrie un fișier, cu fallback la directorul curent.
  fn destination_dir(path: &Path) -> &Path {
    match path.parent() {
      Some(parent) if !parent.as_os_str().is_empty() => parent,
      _ => Path::new("."),
    }
  }

  /// Cale temporară unică, în același director cu destinația.
  fn temp_path(dir: &Path, prefix: &str) -> PathBuf {
    let nanos = SystemTime::now()
      .duration_since(UNIX_EPOCH)
      .map(|duration| duration.as_nanos())
      .unwrap_or(0);
    dir.join(format!(".{prefix}-{}-{nanos}.tmp", std::process::id()))
  }

  /// Scrie o copie completă a bazei la calea dată, prin `VACUUM INTO`.
  fn vacuum_into(connection: &Connection, target: &Path) -> Result<(), AppError> {
    let escaped = target.to_string_lossy().replace('\'', "''");
    connection.execute_batch(&format!("VACUUM INTO '{escaped}'"))?;
    Ok(())
  }

  /// Mută fișierul temporar peste destinație, înlocuind un fișier existent.
  fn move_into_place(temp: &Path, dest: &Path) -> Result<(), AppError> {
    if dest.exists() {
      fs::remove_file(dest).map_err(|error| {
        Self::io_error("Fișierul existent nu a putut fi înlocuit.", error)
      })?;
    }
    fs::rename(temp, dest)
      .map_err(|error| Self::io_error("Fișierul exportat nu a putut fi scris.", error))
  }

  /// Șterge fișierele auxiliare WAL/SHM ale bazei de date.
  fn remove_sidecars(path: &Path) -> Result<(), AppError> {
    for suffix in ["-wal", "-shm"] {
      let mut name = path.as_os_str().to_os_string();
      name.push(suffix);
      let sidecar = PathBuf::from(name);
      if sidecar.exists() {
        fs::remove_file(&sidecar).map_err(|error| {
          Self::io_error("Fișierele temporare ale bazei de date nu au putut fi șterse.", error)
        })?;
      }
    }
    Ok(())
  }

  /// Împachetează o eroare de intrare/ieșire, cu detaliile doar în dezvoltare.
  fn io_error(message: &str, error: std::io::Error) -> AppError {
    if cfg!(debug_assertions) {
      eprintln!("{message} {error}");
    }
    AppError::database(message.to_string())
  }

  /// Configurează conexiunea și aplică toate migrările.
  fn init(connection: Connection) -> Result<Connection, AppError> {
    let mut connection = connection;
    // WAL are sens doar pentru fișiere; bazele în memorie rămân pe jurnalul implicit.
    let file_backed = connection
      .query_row("PRAGMA database_list", [], |row| {
        row.get::<_, String>(2)
      })
      .map(|path| !path.is_empty())?;
    if file_backed {
      let journal_mode: String =
        connection.query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0))?;
      if !journal_mode.eq_ignore_ascii_case("wal") {
        return Err(AppError::database("Jurnalul WAL nu a putut fi activat."));
      }
    }
    connection.execute_batch("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;")?;
    Self::migrations().to_latest(&mut connection)?;
    Ok(connection)
  }

  /// Lista de migrări cunoscute, în ordine.
  fn migrations() -> Migrations<'static> {
    Migrations::new(vec![
      M::up(MIGRATION_0001),
      M::up(MIGRATION_0002),
      M::up(MIGRATION_0003),
      M::up(MIGRATION_0004),
      M::up(MIGRATION_0005),
      M::up(MIGRATION_0006),
      M::up(MIGRATION_0007),
      M::up(MIGRATION_0008),
      M::up(MIGRATION_0009),
      M::up(MIGRATION_0010),
      M::up(MIGRATION_0011),
      M::up(MIGRATION_0012),
      M::up(MIGRATION_0013),
      M::up(MIGRATION_0014),
      M::up(MIGRATION_0015),
      M::up(MIGRATION_0016),
      M::up(MIGRATION_0017),
    ])
  }

  /// Ia acces exclusiv la conexiune.
  pub fn conn(&self) -> Result<MutexGuard<'_, Connection>, AppError> {
    self
      .connection
      .lock()
      .map_err(|_| AppError::database("Conexiunea la baza de date este blocată."))
  }
}
