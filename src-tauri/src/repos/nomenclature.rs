use std::collections::HashSet;

use rusqlite::{params, Connection, OptionalExtension, Row, TransactionBehavior};

use crate::db::Db;
use crate::error::AppError;
use crate::models::{NewNomenclature, Nomenclature, NomenclaturePatch};
use crate::repos::{count_live_references, join_parent, NomenclatureRepo, REFERENCING_TABLES};
use crate::validation::{
  validate_code, validate_color, validate_kind, validate_nomenclature_label,
};

/// Renumerotează rândurile active ale unui tip de la 1, fără goluri.
fn renumber_kind(connection: &Connection, kind: &str) -> Result<(), AppError> {
  let ids: Vec<i64> = {
    let mut statement = connection.prepare(
      "SELECT id FROM nomenclature WHERE kind = ?1 AND deleted_at IS NULL \
       ORDER BY sort_order, id",
    )?;
    let rows = statement.query_map([kind], |row| row.get(0))?;
    rows.collect::<rusqlite::Result<Vec<i64>>>()?
  };
  for (index, id) in ids.iter().enumerate() {
    connection.execute(
      "UPDATE nomenclature SET sort_order = ?1 WHERE id = ?2",
      params![index as i64 + 1, id],
    )?;
  }
  Ok(())
}

/// Implementarea SQLite a operațiilor pe nomenclatoare.
pub struct SqliteNomenclatureRepo<'a> {
  db: &'a Db,
  referencing: &'static [(&'static str, &'static str)],
}

impl<'a> SqliteNomenclatureRepo<'a> {
  /// Creează repository-ul cu registrul implicit de tabele referențiale.
  pub fn new(db: &'a Db) -> Self {
    Self::with_registry(db, REFERENCING_TABLES)
  }

  /// Creează repository-ul cu un registru explicit (folosit în teste).
  pub fn with_registry(db: &'a Db, referencing: &'static [(&'static str, &'static str)]) -> Self {
    Self { db, referencing }
  }

  /// Transformă un rând SQL în modelul de domeniu.
  fn map_row(row: &Row<'_>) -> rusqlite::Result<Nomenclature> {
    Ok(Nomenclature {
      id: row.get(0)?,
      kind: row.get(1)?,
      code: row.get(2)?,
      label: row.get(3)?,
      color: row.get(4)?,
      sort_order: row.get(5)?,
      is_system: row.get::<_, i64>(6)? != 0,
      deleted_at: row.get(7)?,
      usage_count: 0,
    })
  }

  /// Citește o valoare activă după identificator, cu numărul de utilizări active.
  fn fetch(
    connection: &Connection,
    referencing: &[(&str, &str)],
    id: i64,
  ) -> Result<Nomenclature, AppError> {
    let mut value = connection
      .query_row(
        "SELECT id, kind, code, label, color, sort_order, is_system, deleted_at \
         FROM nomenclature WHERE id = ?1 AND deleted_at IS NULL",
        [id],
        Self::map_row,
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Valoarea de nomenclator nu există."))?;
    value.usage_count = count_live_references(connection, referencing, id)?;
    Ok(value)
  }

  /// Citește valorile active ale unui tip, în ordinea afișării, cu numărul de utilizări.
  fn fetch_all(
    connection: &Connection,
    referencing: &[(&str, &str)],
    kind: &str,
  ) -> Result<Vec<Nomenclature>, AppError> {
    let mut values = {
      let mut statement = connection.prepare(
        "SELECT id, kind, code, label, color, sort_order, is_system, deleted_at \
         FROM nomenclature WHERE kind = ?1 AND deleted_at IS NULL \
         ORDER BY sort_order, id",
      )?;
      let rows = statement.query_map([kind], Self::map_row)?;
      let mut values = Vec::new();
      for row in rows {
        values.push(row?);
      }
      values
    };
    for value in &mut values {
      value.usage_count = count_live_references(connection, referencing, value.id)?;
    }
    Ok(values)
  }

  /// Găsește vecinul activ al unui rând, în direcția dată.
  fn adjacent(
    connection: &Connection,
    current: &Nomenclature,
    up: bool,
  ) -> Result<Option<(i64, i64)>, AppError> {
    let comparison = if up { "<" } else { ">" };
    let order = if up { "DESC" } else { "ASC" };
    let sql = format!(
      "SELECT id, sort_order FROM nomenclature \
       WHERE kind = ?1 AND deleted_at IS NULL \
       AND (sort_order {comparison} ?2 OR (sort_order = ?2 AND id {comparison} ?3)) \
       ORDER BY sort_order {order}, id {order} LIMIT 1"
    );
    Ok(
      connection
        .query_row(
          &sql,
          params![current.kind, current.sort_order, current.id],
          |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?,
    )
  }
}

impl NomenclatureRepo for SqliteNomenclatureRepo<'_> {
  fn list(&self, kind: Option<&str>) -> Result<Vec<Nomenclature>, AppError> {
    let connection = self.db.conn()?;
    let mut values = {
      let mut statement = connection.prepare(
        "SELECT id, kind, code, label, color, sort_order, is_system, deleted_at \
         FROM nomenclature WHERE deleted_at IS NULL AND (?1 IS NULL OR kind = ?1) \
         ORDER BY kind, sort_order, id",
      )?;
      let rows = statement.query_map(params![kind], Self::map_row)?;
      let mut values = Vec::new();
      for row in rows {
        values.push(row?);
      }
      values
    };
    for value in &mut values {
      value.usage_count = count_live_references(&connection, self.referencing, value.id)?;
    }
    Ok(values)
  }

  fn create(&self, input: &NewNomenclature) -> Result<Nomenclature, AppError> {
    let kind = validate_kind(&input.kind)?;
    let label = validate_nomenclature_label(&input.label)?;
    let code = validate_code(&input.code)?;
    let color = match input.color.as_deref() {
      Some(value) if !value.trim().is_empty() => Some(validate_color(value)?),
      _ => None,
    };

    let mut connection = self.db.conn()?;
    // Verificarea de duplicat și inserarea trebuie serializate: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let duplicate: i64 = tx.query_row(
      "SELECT COUNT(*) FROM nomenclature WHERE kind = ?1 AND code = ?2 AND deleted_at IS NULL",
      params![kind, code],
      |row| row.get(0),
    )?;
    if duplicate > 0 {
      return Err(AppError::validation(format!(
        "Codul „{code}” există deja pentru tipul „{kind}”."
      )));
    }

    let sort_order = match input.sort_order {
      Some(value) => value,
      None => tx.query_row(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM nomenclature WHERE kind = ?1",
        [&kind],
        |row| row.get(0),
      )?,
    };

    tx.execute(
      "INSERT INTO nomenclature (kind, code, label, color, sort_order, is_system) \
       VALUES (?1, ?2, ?3, ?4, ?5, 0)",
      params![kind, code, label, color, sort_order],
    )?;
    let id = tx.last_insert_rowid();
    renumber_kind(&tx, &kind)?;
    let created = Self::fetch(&tx, self.referencing, id)?;
    tx.commit()?;
    Ok(created)
  }

  fn update(&self, id: i64, patch: &NomenclaturePatch) -> Result<Nomenclature, AppError> {
    let mut connection = self.db.conn()?;
    // Redenumirea și reordonarea trebuie serializate: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch(&tx, self.referencing, id)?;
    if current.is_system && (patch.color.is_some() || patch.sort_order.is_some()) {
      return Err(AppError::system_row(
        "Rândurile de sistem pot fi doar redenumite.",
      ));
    }
    let kind = current.kind.clone();

    let label = match &patch.label {
      Some(Some(value)) => validate_nomenclature_label(value)?,
      Some(None) => return Err(AppError::validation("Eticheta este obligatorie.")),
      None => current.label,
    };
    let color = match &patch.color {
      Some(None) => None,
      Some(Some(value)) if value.trim().is_empty() => None,
      Some(Some(value)) => Some(validate_color(value)?),
      None => current.color,
    };
    let sort_order = patch.sort_order.unwrap_or(current.sort_order);

    tx.execute(
      "UPDATE nomenclature SET label = ?1, color = ?2, sort_order = ?3 WHERE id = ?4",
      params![label, color, sort_order, id],
    )?;
    if patch.sort_order.is_some() {
      renumber_kind(&tx, &kind)?;
    }
    let updated = Self::fetch(&tx, self.referencing, id)?;
    tx.commit()?;
    Ok(updated)
  }

  fn soft_delete(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    // Citirea utilizării și ștergerea logică trebuie serializate: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch(&tx, self.referencing, id)?;
    if current.is_system {
      return Err(AppError::system_row(
        "Rândurile de sistem nu pot fi șterse.",
      ));
    }

    // Grupurile de invitați nu blochează ștergerea: invitații rămân fără grup.
    if current.kind == "group" {
      tx.execute(
        "UPDATE guests SET group_id = NULL, updated_at = datetime('now') WHERE group_id = ?1",
        [id],
      )?;
    }

    // Referințele din coș nu reapar la restaurare, dar nomenclatorul trebuie păstrat pentru ele.
    let mut usage = count_live_references(&tx, self.referencing, id)?;
    for (table, column) in self.referencing {
      // Tabelele de legătură nu au `deleted_at`; viața lor vine din părinte.
      if join_parent(table).is_some() {
        continue;
      }
      let sql = format!("SELECT COUNT(*) FROM {table} WHERE {column} = ?1 AND deleted_at IS NOT NULL");
      let count: i64 = tx.query_row(&sql, [id], |row| row.get(0))?;
      usage += count;
    }
    if usage > 0 {
      return Err(AppError::in_use(
        "Valoarea este folosită și nu poate fi ștearsă.",
        usage,
      ));
    }

    tx.execute(
      "UPDATE nomenclature SET deleted_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    renumber_kind(&tx, &current.kind)?;
    tx.commit()?;
    Ok(())
  }

  fn move_value(&self, id: i64, direction: &str) -> Result<(), AppError> {
    let up = match direction {
      "up" => true,
      "down" => false,
      _ => {
        return Err(AppError::validation(
          "Direcția trebuie să fie „up” sau „down”.",
        ))
      }
    };
    let mut connection = self.db.conn()?;
    // Citirea vecinului și schimbul de poziții trebuie serializate: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch(&tx, self.referencing, id)?;
    if current.is_system {
      return Err(AppError::system_row(
        "Rândurile de sistem nu pot fi reordonate.",
      ));
    }

    // Normalizăm întâi ordinea tipului, ca duplicatele moștenite să nu anuleze schimbul.
    renumber_kind(&tx, &current.kind)?;
    let current = Self::fetch(&tx, self.referencing, id)?;

    if let Some((other_id, other_order)) = Self::adjacent(&tx, &current, up)? {
      tx.execute(
        "UPDATE nomenclature SET sort_order = ?1 WHERE id = ?2",
        params![other_order, id],
      )?;
      tx.execute(
        "UPDATE nomenclature SET sort_order = ?1 WHERE id = ?2",
        params![current.sort_order, other_id],
      )?;
      renumber_kind(&tx, &current.kind)?;
    }
    tx.commit()?;
    Ok(())
  }

  fn reorder(&self, kind: &str, ordered_ids: &[i64]) -> Result<Vec<Nomenclature>, AppError> {
    let kind = validate_kind(kind)?;
    let mut connection = self.db.conn()?;
    // Validarea mulțimii și rescrierea ordinii trebuie atomice: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;

    let live = Self::fetch_all(&tx, self.referencing, &kind)?;
    let live_ids: HashSet<i64> = live.iter().map(|value| value.id).collect();
    let requested: HashSet<i64> = ordered_ids.iter().copied().collect();
    let exact = requested.len() == ordered_ids.len()
      && ordered_ids.len() == live_ids.len()
      && requested == live_ids;
    if !exact {
      return Err(AppError::validation(
        "Lista de reordonare trebuie să conțină exact valorile active ale tipului.",
      ));
    }

    for (index, id) in ordered_ids.iter().enumerate() {
      tx.execute(
        "UPDATE nomenclature SET sort_order = ?1 WHERE id = ?2",
        params![index as i64, id],
      )?;
    }
    let reordered = Self::fetch_all(&tx, self.referencing, &kind)?;
    tx.commit()?;
    Ok(reordered)
  }

  fn reassign_delete(&self, id: i64, target_id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    // Reasignarea și ștergerea trebuie să fie atomice: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let source = Self::fetch(&tx, self.referencing, id)?;
    if source.is_system {
      return Err(AppError::system_row(
        "Rândurile de sistem nu pot fi șterse.",
      ));
    }
    if id == target_id {
      return Err(AppError::validation(
        "Ținta reasignării trebuie să fie altă valoare.",
      ));
    }
    // Doar sursa nu poate fi rând de sistem; ținta de sistem este permisă.
    let target = Self::fetch(&tx, self.referencing, target_id)?;
    if target.kind != source.kind {
      return Err(AppError::validation(
        "Valorile trebuie să fie de același tip.",
      ));
    }

    // Mutăm toate referințele, inclusiv rândurile din coș, apoi ștergem sursa.
    for (table, column) in self.referencing {
      if let Some((foreign_key, _)) = join_parent(table) {
        // Legăturile care au deja ținta ar încălca cheia primară: le eliminăm întâi.
        tx.execute(
          &format!(
            "DELETE FROM {table} WHERE {column} = ?1 AND {foreign_key} IN \
             (SELECT {foreign_key} FROM {table} WHERE {column} = ?2)"
          ),
          params![id, target_id],
        )?;
      }
      tx.execute(
        &format!("UPDATE {table} SET {column} = ?1 WHERE {column} = ?2"),
        params![target_id, id],
      )?;
    }
    tx.execute(
      "UPDATE nomenclature SET deleted_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    renumber_kind(&tx, &source.kind)?;
    tx.commit()?;
    Ok(())
  }

  fn usage_count(&self, id: i64) -> Result<i64, AppError> {
    let connection = self.db.conn()?;
    count_live_references(&connection, self.referencing, id)
  }
}
