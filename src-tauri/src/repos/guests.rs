use rusqlite::{params, params_from_iter, Connection, OptionalExtension, Row, TransactionBehavior};
use rusqlite::types::Value;

use crate::db::Db;
use crate::error::AppError;
use crate::models::{Guest, GuestFilter, GuestPatch, NewGuest};
use crate::repos::GuestRepo;
use crate::validation::{
  validate_email, validate_guest_name, validate_optional_text, validate_phone,
  MAX_DIETARY_NOTES_LENGTH, MAX_GUEST_NOTES_LENGTH,
};

/// Implementarea SQLite a operațiilor pe invitați.
pub struct SqliteGuestRepo<'a> {
  db: &'a Db,
}

impl<'a> SqliteGuestRepo<'a> {
  /// Creează repository-ul peste baza de date dată.
  pub fn new(db: &'a Db) -> Self {
    Self { db }
  }

  /// Coloanele selectate pentru un invitat, cu numele afișat calculat.
  /// Numele compuse evită părțile goale: fără spații rămase în capete.
  const SELECT: &'static str = "SELECT g.id, g.name, g.phone, g.email, g.guest_type_id, \
     g.side_id, g.group_id, gn.label, g.plus_one_of, g.age_category, g.dietary_notes, g.notes, \
     g.deleted_at, g.created_at, g.updated_at, \
     CASE WHEN g.name IS NOT NULL AND trim(g.name) <> '' THEN g.name \
          WHEN m.name IS NOT NULL AND trim(m.name) <> '' THEN 'Însoțitor ' || trim(m.name) \
          ELSE 'Însoțitor' END AS display_name, \
     COALESCE((SELECT group_concat(tag_id, ',') FROM guest_dietary_tags gdt \
               JOIN nomenclature tn ON tn.id = gdt.tag_id AND tn.deleted_at IS NULL \
               WHERE gdt.guest_id = g.id), '') AS tag_ids \
     FROM guests g LEFT JOIN guests m ON g.plus_one_of = m.id AND m.deleted_at IS NULL \
     LEFT JOIN nomenclature gn ON gn.id = g.group_id AND gn.kind = 'group' AND gn.deleted_at IS NULL";

  /// Transformă un rând SQL în modelul de domeniu.
  fn map_row(row: &Row<'_>) -> rusqlite::Result<Guest> {
    let tag_ids: String = row.get(16)?;
    Ok(Guest {
      id: row.get(0)?,
      name: row.get(1)?,
      display_name: row.get(15)?,
      phone: row.get(2)?,
      email: row.get(3)?,
      guest_type_id: row.get(4)?,
      side_id: row.get(5)?,
      group_id: row.get(6)?,
      group_name: row.get(7)?,
      plus_one_of: row.get(8)?,
      age_category: row.get(9)?,
      dietary_notes: row.get(10)?,
      notes: row.get(11)?,
      dietary_tag_ids: Self::parse_tag_ids(&tag_ids),
      deleted_at: row.get(12)?,
      created_at: row.get(13)?,
      updated_at: row.get(14)?,
    })
  }

  /// Desparte lista de identificatori de restricții primită din SQL.
  fn parse_tag_ids(raw: &str) -> Vec<i64> {
    raw
      .split(',')
      .filter(|part| !part.is_empty())
      .filter_map(|part| part.parse().ok())
      .collect()
  }

  /// Citește un invitat (activ) după identificator.
  fn fetch(connection: &Connection, id: i64) -> Result<Guest, AppError> {
    connection
      .query_row(
        &format!("{} WHERE g.id = ?1 AND g.deleted_at IS NULL", Self::SELECT),
        [id],
        Self::map_row,
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Invitatul nu există."))
  }

  /// Escapează metacaracterele `LIKE`, ca textul căutat să fie tratat literal.
  fn escape_like(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for character in text.chars() {
      if matches!(character, '%' | '_' | '\\') {
        escaped.push('\\');
      }
      escaped.push(character);
    }
    escaped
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

  /// Verifică faptul că identificatorul dat este un grup activ din nomenclator.
  fn ensure_group(connection: &Connection, id: i64) -> Result<(), AppError> {
    Self::ensure_nomenclature(connection, id, "group")
      .map_err(|_| AppError::validation("Grupul nu există."))
  }

  /// Validează câmpurile comune (telefon, e-mail, tip, parte, categorie).
  fn validate_common(
    connection: &Connection,
    phone: Option<&str>,
    email: Option<&str>,
    guest_type_id: Option<i64>,
    side_id: Option<i64>,
    age_category: &str,
  ) -> Result<(), AppError> {
    if let Some(value) = phone {
      validate_phone(value)?;
    }
    if let Some(value) = email {
      if !value.trim().is_empty() {
        validate_email(value)?;
      }
    }
    if let Some(id) = guest_type_id {
      Self::ensure_nomenclature(connection, id, "guest_type")?;
    }
    if let Some(id) = side_id {
      Self::ensure_nomenclature(connection, id, "side")?;
    }
    if age_category != "adult" && age_category != "child" {
      return Err(AppError::validation("Categoria de vârstă este invalidă."));
    }
    Ok(())
  }

  /// Identificatorul evenimentului implicit („Nuntă”), dacă mai este activ.
  fn default_event_id(connection: &Connection) -> Result<i64, AppError> {
    connection
      .query_row(
        "SELECT id FROM events WHERE name = 'Nuntă' AND deleted_at IS NULL",
        [],
        |row| row.get(0),
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Evenimentul implicit nu există."))
  }

  /// Identificatorul statutului implicit de invitație („Ciornă”).
  fn draft_status_id(connection: &Connection) -> Result<i64, AppError> {
    connection
      .query_row(
        "SELECT id FROM nomenclature WHERE kind = 'invitation_status' AND code = 'draft'",
        [],
        |row| row.get(0),
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Statutul implicit nu există."))
  }

  /// Validează și deduplică identificatorii de evenimente, păstrând ordinea.
  /// Fiecare eveniment trebuie să existe, altfel se întoarce eroare de validare.
  fn normalize_event_ids(
    connection: &Connection,
    event_ids: &[i64],
  ) -> Result<Vec<i64>, AppError> {
    let mut seen: Vec<i64> = Vec::new();
    for event_id in event_ids {
      let exists: i64 = connection.query_row(
        "SELECT COUNT(*) FROM events WHERE id = ?1 AND deleted_at IS NULL",
        [event_id],
        |row| row.get(0),
      )?;
      if exists == 0 {
        return Err(AppError::validation("Evenimentul ales nu există."));
      }
      if !seen.contains(event_id) {
        seen.push(*event_id);
      }
    }
    Ok(seen)
  }

  /// Inserează invitații pentru evenimentele date, cu statutul „Ciornă”.
  fn insert_invitations(
    connection: &Connection,
    guest_id: i64,
    event_ids: &[i64],
  ) -> Result<(), AppError> {
    let status_id = Self::draft_status_id(connection)?;
    for event_id in event_ids {
      connection.execute(
        "INSERT INTO invitations (guest_id, event_id, status_id) VALUES (?1, ?2, ?3)",
        params![guest_id, event_id, status_id],
      )?;
    }
    Ok(())
  }
}

impl GuestRepo for SqliteGuestRepo<'_> {
  fn list(&self, filter: &GuestFilter) -> Result<Vec<Guest>, AppError> {
    let connection = self.db.conn()?;
    let mut conditions: Vec<String> = vec!["g.deleted_at IS NULL".to_string()];
    let mut values: Vec<Value> = Vec::new();

    if let Some(event_id) = filter.event_id {
      conditions.push(
        "EXISTS (SELECT 1 FROM invitations i WHERE i.guest_id = g.id AND i.deleted_at IS NULL \
         AND i.event_id = ?)"
          .to_string(),
      );
      values.push(Value::from(event_id));
    }
    if let Some(search) = &filter.search {
      let trimmed = search.trim();
      if !trimmed.is_empty() {
        let pattern = format!("%{}%", Self::escape_like(trimmed));
        conditions.push(
          "(g.name LIKE ? ESCAPE '\\' OR g.phone LIKE ? ESCAPE '\\' \
           OR g.email LIKE ? ESCAPE '\\')"
            .to_string(),
        );
        values.push(Value::from(pattern.clone()));
        values.push(Value::from(pattern.clone()));
        values.push(Value::from(pattern));
      }
    }
    if let Some(type_id) = filter.guest_type_id {
      conditions.push("g.guest_type_id = ?".to_string());
      values.push(Value::from(type_id));
    }
    if let Some(side_id) = filter.side_id {
      conditions.push("g.side_id = ?".to_string());
      values.push(Value::from(side_id));
    }
    if let Some(group_id) = filter.group_id {
      conditions.push("g.group_id = ?".to_string());
      values.push(Value::from(group_id));
    }
    if let Some(status_id) = filter.invitation_status_id {
      if let Some(event_id) = filter.event_id {
        conditions.push(
          "EXISTS (SELECT 1 FROM invitations i WHERE i.guest_id = g.id AND i.deleted_at IS NULL \
           AND i.event_id = ? AND i.status_id = ?)"
            .to_string(),
        );
        values.push(Value::from(event_id));
      } else {
        conditions.push(
          "EXISTS (SELECT 1 FROM invitations i WHERE i.guest_id = g.id AND i.deleted_at IS NULL \
           AND i.status_id = ?)"
            .to_string(),
        );
      }
      values.push(Value::from(status_id));
    }

    if let Some(tag_id) = filter.dietary_tag_id {
      conditions.push(
        "EXISTS (SELECT 1 FROM guest_dietary_tags dt WHERE dt.guest_id = g.id AND dt.tag_id = ?)"
          .to_string(),
      );
      values.push(Value::from(tag_id));
    }

    let order = match filter.sort.as_deref() {
      Some("type") => {
        "ORDER BY (SELECT n.sort_order FROM nomenclature n WHERE n.id = g.guest_type_id), \
         display_name COLLATE NOCASE"
      }
      Some("side") => {
        "ORDER BY (SELECT n.sort_order FROM nomenclature n WHERE n.id = g.side_id), \
         display_name COLLATE NOCASE"
      }
      _ => "ORDER BY display_name COLLATE NOCASE",
    };

    let sql = format!(
      "{} WHERE {} {}",
      Self::SELECT,
      conditions.join(" AND "),
      order
    );
    let mut statement = connection.prepare(&sql)?;
    let rows = statement.query_map(params_from_iter(values), Self::map_row)?;
    let mut guests = Vec::new();
    for row in rows {
      guests.push(row?);
    }
    Ok(guests)
  }

  fn get(&self, id: i64) -> Result<Guest, AppError> {
    let connection = self.db.conn()?;
    Self::fetch(&connection, id)
  }

  fn create(&self, input: &NewGuest) -> Result<Guest, AppError> {
    let name = match input.name.as_deref() {
      Some(value) if !value.trim().is_empty() => Some(validate_guest_name(value)?),
      _ => None,
    };
    if name.is_none() {
      return Err(AppError::validation("Numele invitatului este obligatoriu."));
    }
    let phone = match &input.phone {
      Some(value) if !value.trim().is_empty() => Some(value.trim().to_string()),
      _ => None,
    };
    let email = match &input.email {
      Some(value) if !value.trim().is_empty() => Some(value.trim().to_string()),
      _ => None,
    };
    let dietary_notes = validate_optional_text(
      input.dietary_notes.as_deref(),
      MAX_DIETARY_NOTES_LENGTH,
      "Notele alimentare",
    )?;
    let notes = validate_optional_text(
      input.notes.as_deref(),
      MAX_GUEST_NOTES_LENGTH,
      "Notele",
    )?;
    let age_category = input.age_category.as_deref().unwrap_or("adult");

    let mut connection = self.db.conn()?;
    let tx = connection.transaction()?;
    Self::validate_common(
      &tx,
      phone.as_deref(),
      email.as_deref(),
      input.guest_type_id,
      input.side_id,
      age_category,
    )?;
    if let Some(group_id) = input.group_id {
      Self::ensure_group(&tx, group_id)?;
    }

    tx.execute(
      "INSERT INTO guests (name, phone, email, guest_type_id, side_id, group_id, \
       age_category, dietary_notes, notes) \
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
      params![
        name,
        phone,
        email,
        input.guest_type_id,
        input.side_id,
        input.group_id,
        age_category,
        dietary_notes,
        notes,
      ],
    )?;
    let id = tx.last_insert_rowid();

    let event_ids = if input.event_ids.is_empty() {
      vec![Self::default_event_id(&tx)?]
    } else {
      Self::normalize_event_ids(&tx, &input.event_ids)?
    };
    Self::insert_invitations(&tx, id, &event_ids)?;

    let guest = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(guest)
  }

  fn update(&self, id: i64, patch: &GuestPatch) -> Result<Guest, AppError> {
    let mut connection = self.db.conn()?;
    // Citirile de validare și scrierea trebuie serializate: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch(&tx, id)?;

    let name = match &patch.name {
      Some(Some(value)) if !value.trim().is_empty() => Some(validate_guest_name(value)?),
      Some(Some(_)) => return Err(AppError::validation("Numele nu poate fi gol.")),
      Some(None) => {
        if current.plus_one_of.is_none() {
          return Err(AppError::validation(
            "Doar însoțitorii pot rămâne fără nume.",
          ));
        }
        None
      }
      None => current.name,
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
      Some(Some(value)) => Some(validate_email(value)?),
      None => current.email,
    };
    let guest_type_id = match patch.guest_type_id {
      Some(None) => None,
      Some(Some(value)) => {
        Self::ensure_nomenclature(&tx, value, "guest_type")?;
        Some(value)
      }
      None => current.guest_type_id,
    };
    let side_id = match patch.side_id {
      Some(None) => None,
      Some(Some(value)) => {
        Self::ensure_nomenclature(&tx, value, "side")?;
        Some(value)
      }
      None => current.side_id,
    };
    let group_id = match patch.group_id {
      Some(None) => None,
      Some(Some(value)) => {
        Self::ensure_group(&tx, value)?;
        Some(value)
      }
      None => current.group_id,
    };
    let age_category = patch.age_category.as_deref().unwrap_or(&current.age_category);
    if age_category != "adult" && age_category != "child" {
      return Err(AppError::validation("Categoria de vârstă este invalidă."));
    }
    let dietary_notes = match &patch.dietary_notes {
      Some(None) => None,
      Some(Some(value)) => validate_optional_text(
        Some(value),
        MAX_DIETARY_NOTES_LENGTH,
        "Notele alimentare",
      )?,
      None => current.dietary_notes,
    };
    let notes = match &patch.notes {
      Some(None) => None,
      Some(Some(value)) => {
        validate_optional_text(Some(value), MAX_GUEST_NOTES_LENGTH, "Notele")?
      }
      None => current.notes,
    };

    tx.execute(
      "UPDATE guests SET name = ?1, phone = ?2, email = ?3, guest_type_id = ?4, side_id = ?5, \
       group_id = ?6, age_category = ?7, dietary_notes = ?8, notes = ?9, \
       updated_at = datetime('now') WHERE id = ?10",
      params![
        name,
        phone,
        email,
        guest_type_id,
        side_id,
        group_id,
        age_category,
        dietary_notes,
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
    let tx = connection.transaction()?;
    let current = Self::fetch(&tx, id)?;
    // Așezările se elimină în aceeași tranzacție cu ștergerea invitatului.
    tx.execute("DELETE FROM seat_assignments WHERE guest_id = ?1", [id])?;
    // Dacă ștergem invitatul principal, ștergem și însoțitorul.
    if current.plus_one_of.is_none() {
      tx.execute(
        "DELETE FROM seat_assignments WHERE guest_id IN \
         (SELECT id FROM guests WHERE plus_one_of = ?1)",
        [id],
      )?;
      tx.execute(
        "UPDATE guests SET deleted_at = datetime('now'), updated_at = datetime('now') \
         WHERE plus_one_of = ?1 AND deleted_at IS NULL",
        [id],
      )?;
    }
    tx.execute(
      "UPDATE guests SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn restore(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction()?;
    // Restaurarea nu readuce așezarea: ștergerea a eliminat definitiv locurile.
    // Verifică existența (chiar și șters) înainte de restaurare.
    let exists: i64 = tx.query_row(
      "SELECT COUNT(*) FROM guests WHERE id = ?1",
      [id],
      |row| row.get(0),
    )?;
    if exists == 0 {
      return Err(AppError::not_found("Invitatul nu există."));
    }
    // Referințele pot fi șterse între timp; restaurarea nu le poate readuce invalide.
    let refs: (Option<i64>, Option<i64>, Option<i64>) = tx.query_row(
      "SELECT guest_type_id, side_id, group_id FROM guests WHERE id = ?1",
      [id],
      |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    if let Some(value) = refs.0 {
      Self::ensure_nomenclature(&tx, value, "guest_type")?;
    }
    if let Some(value) = refs.1 {
      Self::ensure_nomenclature(&tx, value, "side")?;
    }
    if let Some(value) = refs.2 {
      // Grupul poate fi șters logic; referința invalidă se anulează la restaurare.
      let found: i64 = tx.query_row(
        "SELECT COUNT(*) FROM nomenclature WHERE id = ?1 AND kind = 'group' \
         AND deleted_at IS NULL",
        [value],
        |row| row.get(0),
      )?;
      if found == 0 {
        tx.execute("UPDATE guests SET group_id = NULL WHERE id = ?1", [id])?;
      }
    }
    // Se restaurează doar cel mai recent însoțitor, ca indexul unic să rămână valid.
    tx.execute(
      "UPDATE guests SET deleted_at = NULL, updated_at = datetime('now') \
       WHERE id = (SELECT MAX(id) FROM guests WHERE plus_one_of = ?1)",
      [id],
    )?;
    tx.execute(
      "UPDATE guests SET deleted_at = NULL, updated_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn bulk_soft_delete(&self, ids: &[i64]) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction()?;
    for id in ids {
      let current = Self::fetch(&tx, *id)?;
      // Așezările se elimină în aceeași tranzacție cu ștergerea invitaților.
      tx.execute("DELETE FROM seat_assignments WHERE guest_id = ?1", [*id])?;
      if current.plus_one_of.is_none() {
        tx.execute(
          "DELETE FROM seat_assignments WHERE guest_id IN \
           (SELECT id FROM guests WHERE plus_one_of = ?1)",
          [*id],
        )?;
        tx.execute(
          "UPDATE guests SET deleted_at = datetime('now'), updated_at = datetime('now') \
           WHERE plus_one_of = ?1 AND deleted_at IS NULL",
          [*id],
        )?;
      }
      tx.execute(
        "UPDATE guests SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?1",
        [*id],
      )?;
    }
    tx.commit()?;
    Ok(())
  }

  fn create_plus_one(&self, guest_id: i64, name: Option<&str>) -> Result<Guest, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction()?;
    let main = Self::fetch(&tx, guest_id)?;
    if main.plus_one_of.is_some() {
      return Err(AppError::validation(
        "Un însoțitor nu poate avea propriul însoțitor.",
      ));
    }
    let active: i64 = tx.query_row(
      "SELECT COUNT(*) FROM guests WHERE plus_one_of = ?1 AND deleted_at IS NULL",
      [guest_id],
      |row| row.get(0),
    )?;
    if active > 0 {
      return Err(AppError::validation(
        "Invitatul are deja un însoțitor activ.",
      ));
    }
    let plus_name = match name {
      Some(value) if !value.trim().is_empty() => Some(validate_guest_name(value)?),
      _ => None,
    };
    tx.execute(
      "INSERT INTO guests (name, phone, email, guest_type_id, side_id, group_id, \
       plus_one_of, age_category) VALUES (?1, NULL, NULL, ?2, ?3, ?4, ?5, 'adult')",
      params![
        plus_name,
        main.guest_type_id,
        main.side_id,
        main.group_id,
        guest_id,
      ],
    )?;
    let id = tx.last_insert_rowid();

    // Invitat la aceleași evenimente ca invitatul principal, cu statut „Ciornă”.
    let event_ids: Vec<i64> = {
      let mut statement = tx.prepare(
        "SELECT event_id FROM invitations WHERE guest_id = ?1 AND deleted_at IS NULL",
      )?;
      let rows = statement.query_map([guest_id], |row| row.get::<_, i64>(0))?;
      let mut ids = Vec::new();
      for row in rows {
        ids.push(row?);
      }
      ids
    };
    Self::insert_invitations(&tx, id, &event_ids)?;

    let plus = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(plus)
  }

  fn set_tags(&self, guest_id: i64, tag_ids: &[i64]) -> Result<Vec<i64>, AppError> {
    let mut connection = self.db.conn()?;
    // Înlocuirea completă și validarea trebuie să fie atomice: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch(&tx, guest_id)?;
    let mut unique: Vec<i64> = Vec::new();
    for tag_id in tag_ids {
      if unique.contains(tag_id) {
        continue;
      }
      let found: i64 = tx.query_row(
        "SELECT COUNT(*) FROM nomenclature WHERE id = ?1 AND kind = 'dietary_tag' \
         AND deleted_at IS NULL",
        [tag_id],
        |row| row.get(0),
      )?;
      if found == 0 {
        return Err(AppError::validation("Restricția alimentară nu există."));
      }
      unique.push(*tag_id);
    }
    tx.execute("DELETE FROM guest_dietary_tags WHERE guest_id = ?1", [guest_id])?;
    for tag_id in &unique {
      tx.execute(
        "INSERT INTO guest_dietary_tags (guest_id, tag_id) VALUES (?1, ?2)",
        params![guest_id, tag_id],
      )?;
    }
    tx.commit()?;
    Ok(unique)
  }
}