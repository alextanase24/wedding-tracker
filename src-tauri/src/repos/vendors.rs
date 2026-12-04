use rusqlite::{params, Connection, OptionalExtension, Row, TransactionBehavior};

use crate::db::Db;
use crate::error::AppError;
use crate::models::{NewVendor, Vendor, VendorPatch};
use crate::repos::VendorRepo;
use crate::validation::{
  validate_email, validate_optional_text, validate_phone, MAX_EXPENSE_NOTES_LENGTH,
  MAX_GUEST_EMAIL_LENGTH, MAX_VENDOR_NAME_LENGTH,
};

/// Implementarea SQLite a operațiilor pe furnizori.
pub struct SqliteVendorRepo<'a> {
  db: &'a Db,
}

impl<'a> SqliteVendorRepo<'a> {
  /// Creează repository-ul peste baza de date dată.
  pub fn new(db: &'a Db) -> Self {
    Self { db }
  }

  /// Transformă un rând SQL în modelul de domeniu.
  fn map_row(row: &Row<'_>) -> rusqlite::Result<Vendor> {
    Ok(Vendor {
      id: row.get(0)?,
      name: row.get(1)?,
      vendor_type_id: row.get(2)?,
      phone: row.get(3)?,
      email: row.get(4)?,
      notes: row.get(5)?,
      deleted_at: row.get(6)?,
      created_at: row.get(7)?,
      updated_at: row.get(8)?,
    })
  }

  /// Coloanele selectate pentru un furnizor.
  const SELECT: &'static str = "SELECT id, name, vendor_type_id, phone, email, notes, \
     deleted_at, created_at, updated_at FROM vendors";

  /// Citește un furnizor activ după identificator.
  fn fetch(connection: &Connection, id: i64) -> Result<Vendor, AppError> {
    connection
      .query_row(
        &format!("{} WHERE id = ?1 AND deleted_at IS NULL", Self::SELECT),
        [id],
        Self::map_row,
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Furnizorul nu există."))
  }

  /// Verifică că tipul există în nomenclatorul `vendor_type`.
  fn ensure_type(connection: &Connection, id: i64) -> Result<(), AppError> {
    let found: i64 = connection.query_row(
      "SELECT COUNT(*) FROM nomenclature WHERE id = ?1 AND kind = 'vendor_type' \
       AND deleted_at IS NULL",
      [id],
      |row| row.get(0),
    )?;
    if found == 0 {
      return Err(AppError::validation("Tipul furnizorului nu există."));
    }
    Ok(())
  }

  /// Verifică dacă numele este deja folosit de alt furnizor activ.
  fn ensure_unique_name(
    connection: &Connection,
    name: &str,
    exclude_id: Option<i64>,
  ) -> Result<(), AppError> {
    let duplicate: i64 = connection.query_row(
      "SELECT COUNT(*) FROM vendors WHERE name = ?1 COLLATE NOCASE AND deleted_at IS NULL \
       AND (?2 IS NULL OR id <> ?2)",
      params![name, exclude_id],
      |row| row.get(0),
    )?;
    if duplicate > 0 {
      return Err(AppError::validation(format!(
        "Există deja un furnizor cu numele „{name}”."
      )));
    }
    Ok(())
  }

  /// Validează numele unui furnizor: obligatoriu, fără spații la capete, lungime limitată.
  fn validate_name(name: &str) -> Result<String, AppError> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
      return Err(AppError::validation("Numele furnizorului este obligatoriu."));
    }
    if trimmed.chars().count() > MAX_VENDOR_NAME_LENGTH {
      return Err(AppError::validation("Numele furnizorului este prea lung."));
    }
    Ok(trimmed.to_string())
  }

  /// Validează câmpurile opționale comune (telefon, e-mail, note).
  fn validate_common(
    phone: Option<&str>,
    email: Option<&str>,
    notes: Option<&str>,
  ) -> Result<(Option<String>, Option<String>, Option<String>), AppError> {
    let phone = match phone {
      Some(value) if !value.trim().is_empty() => Some(validate_phone(value)?),
      _ => None,
    };
    let email = match email {
      Some(value) if !value.trim().is_empty() => {
        if value.trim().chars().count() > MAX_GUEST_EMAIL_LENGTH {
          return Err(AppError::validation("Adresa de e-mail este prea lungă."));
        }
        Some(validate_email(value)?)
      }
      _ => None,
    };
    let notes = validate_optional_text(notes, MAX_EXPENSE_NOTES_LENGTH, "Notele")?;
    Ok((phone, email, notes))
  }
}

impl VendorRepo for SqliteVendorRepo<'_> {
  fn list(&self) -> Result<Vec<Vendor>, AppError> {
    let connection = self.db.conn()?;
    let sql = format!(
      "{} WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE",
      Self::SELECT
    );
    let mut statement = connection.prepare(&sql)?;
    let rows = statement.query_map([], Self::map_row)?;
    let mut vendors = Vec::new();
    for row in rows {
      vendors.push(row?);
    }
    Ok(vendors)
  }

  fn get(&self, id: i64) -> Result<Vendor, AppError> {
    let connection = self.db.conn()?;
    Self::fetch(&connection, id)
  }

  fn create(&self, input: &NewVendor) -> Result<Vendor, AppError> {
    let name = Self::validate_name(&input.name)?;
    let (phone, email, notes) = Self::validate_common(
      input.phone.as_deref(),
      input.email.as_deref(),
      input.notes.as_deref(),
    )?;

    let mut connection = self.db.conn()?;
    // Verificarea unicității și inserarea trebuie serializate.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    if let Some(type_id) = input.vendor_type_id {
      Self::ensure_type(&tx, type_id)?;
    }
    Self::ensure_unique_name(&tx, &name, None)?;
    tx.execute(
      "INSERT INTO vendors (name, vendor_type_id, phone, email, notes) \
       VALUES (?1, ?2, ?3, ?4, ?5)",
      params![name, input.vendor_type_id, phone, email, notes],
    )?;
    let id = tx.last_insert_rowid();
    let created = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(created)
  }

  fn update(&self, id: i64, patch: &VendorPatch) -> Result<Vendor, AppError> {
    let mut connection = self.db.conn()?;
    // Citirile de validare și scrierea trebuie serializate.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch(&tx, id)?;

    let name = match &patch.name {
      Some(value) => Self::validate_name(value)?,
      None => current.name.clone(),
    };
    if name != current.name {
      Self::ensure_unique_name(&tx, &name, Some(id))?;
    }
    let vendor_type_id = match patch.vendor_type_id {
      Some(None) => None,
      Some(Some(value)) => {
        Self::ensure_type(&tx, value)?;
        Some(value)
      }
      None => current.vendor_type_id,
    };
    let phone = match &patch.phone {
      Some(None) => None,
      Some(Some(value)) if value.trim().is_empty() => None,
      Some(Some(value)) => Some(validate_phone(value)?),
      None => current.phone,
    };
    let email = match &patch.email {
      Some(None) => None,
      Some(Some(value)) if value.trim().is_empty() => None,
      Some(Some(value)) => {
        if value.trim().chars().count() > MAX_GUEST_EMAIL_LENGTH {
          return Err(AppError::validation("Adresa de e-mail este prea lungă."));
        }
        Some(validate_email(value)?)
      }
      None => current.email,
    };
    let notes = match &patch.notes {
      Some(None) => None,
      Some(Some(value)) => {
        validate_optional_text(Some(value), MAX_EXPENSE_NOTES_LENGTH, "Notele")?
      }
      None => current.notes,
    };

    tx.execute(
      "UPDATE vendors SET name = ?1, vendor_type_id = ?2, phone = ?3, email = ?4, \
       notes = ?5, updated_at = datetime('now') WHERE id = ?6",
      params![name, vendor_type_id, phone, email, notes, id],
    )?;
    let updated = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(updated)
  }

  fn soft_delete(&self, id: i64) -> Result<i64, AppError> {
    let mut connection = self.db.conn()?;
    // Deconectarea cheltuielilor și ștergerea furnizorului trebuie atomice.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch(&tx, id)?;

    // Numărul de cheltuieli active se citește înainte de deconectare.
    let live_count: i64 = tx.query_row(
      "SELECT COUNT(*) FROM expenses WHERE vendor_id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get(0),
    )?;
    // Cheltuielile (active și din coș) rămân fără furnizor.
    tx.execute(
      "UPDATE expenses SET vendor_id = NULL, updated_at = datetime('now') \
       WHERE vendor_id = ?1",
      [id],
    )?;
    tx.execute(
      "UPDATE vendors SET deleted_at = datetime('now'), updated_at = datetime('now') \
       WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(live_count)
  }
}