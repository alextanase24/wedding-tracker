use std::collections::HashSet;

use rusqlite::{params, Connection, OptionalExtension, Row, TransactionBehavior};

use crate::db::Db;
use crate::error::AppError;
use crate::models::{
  MenuHeadcount, MenuItem, MenuItemPatch, MenuSummary, MenuTagCount, NewMenuItem,
};
use crate::repos::MenuRepo;
use crate::validation::{
  validate_menu_item_name, validate_money, validate_optional_text, MAX_MENU_DESCRIPTION_LENGTH,
  MAX_MENU_UNIT_LENGTH,
};

/// Implementarea SQLite a operațiilor pe meniu.
pub struct SqliteMenuRepo<'a> {
  db: &'a Db,
}

impl<'a> SqliteMenuRepo<'a> {
  /// Creează repository-ul peste baza de date dată.
  pub fn new(db: &'a Db) -> Self {
    Self { db }
  }

  /// Coloanele elementului, cu restricțiile concatenate, în ordinea lui `map_row`.
  const SELECT: &'static str = "SELECT m.id, m.event_id, m.section, m.type_id, m.name, \
     m.description, m.applies_to, m.qty_per_person_x100, m.unit, m.price_per_person, \
     m.sort_order, m.deleted_at, m.created_at, m.updated_at, \
     COALESCE((SELECT group_concat(tag_id, ',') FROM menu_item_tags mt \
               JOIN nomenclature tn ON tn.id = mt.tag_id AND tn.deleted_at IS NULL \
               WHERE mt.item_id = m.id), '') \
     FROM menu_items m";

  /// Transformă un rând SQL în modelul de domeniu.
  fn map_row(row: &Row<'_>) -> rusqlite::Result<MenuItem> {
    let tag_ids: String = row.get(14)?;
    Ok(MenuItem {
      id: row.get(0)?,
      event_id: row.get(1)?,
      section: row.get(2)?,
      type_id: row.get(3)?,
      name: row.get(4)?,
      description: row.get(5)?,
      applies_to: row.get(6)?,
      qty_per_person_x100: row.get(7)?,
      unit: row.get(8)?,
      price_per_person: row.get(9)?,
      sort_order: row.get(10)?,
      tag_ids: Self::parse_tag_ids(&tag_ids),
      total_quantity_x100: None,
      total_cost: None,
      deleted_at: row.get(11)?,
      created_at: row.get(12)?,
      updated_at: row.get(13)?,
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

  /// Citește un element activ după identificator.
  fn fetch(connection: &Connection, id: i64) -> Result<MenuItem, AppError> {
    connection
      .query_row(
        &format!("{} WHERE m.id = ?1 AND m.deleted_at IS NULL", Self::SELECT),
        [id],
        Self::map_row,
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Elementul din meniu nu există."))
  }

  /// Verifică secțiunea meniului.
  fn normalize_section(section: &str) -> Result<String, AppError> {
    match section.trim() {
      "food" | "drink" => Ok(section.trim().to_string()),
      _ => Err(AppError::validation("Secțiunea meniului este invalidă.")),
    }
  }

  /// Normalizează destinația; lipsa ei înseamnă „toți”.
  fn normalize_applies_to(value: Option<&str>) -> Result<String, AppError> {
    let trimmed = value.map(str::trim).unwrap_or("all");
    match trimmed {
      "all" | "adults" | "children" => Ok(trimmed.to_string()),
      _ => Err(AppError::validation("Destinația elementului este invalidă.")),
    }
  }

  /// Verifică existența evenimentului activ.
  fn ensure_event(connection: &Connection, id: i64) -> Result<(), AppError> {
    let found: i64 = connection.query_row(
      "SELECT COUNT(*) FROM events WHERE id = ?1 AND deleted_at IS NULL",
      [id],
      |row| row.get(0),
    )?;
    if found == 0 {
      return Err(AppError::not_found("Evenimentul nu există."));
    }
    Ok(())
  }

  /// Verifică tipul elementului: mâncare pentru `food`, băutură pentru `drink`.
  fn ensure_type(connection: &Connection, section: &str, type_id: i64) -> Result<(), AppError> {
    let kind = if section == "food" { "food_type" } else { "drink_type" };
    let found: i64 = connection.query_row(
      "SELECT COUNT(*) FROM nomenclature WHERE id = ?1 AND kind = ?2 AND deleted_at IS NULL",
      params![type_id, kind],
      |row| row.get(0),
    )?;
    if found == 0 {
      return Err(AppError::validation(
        "Tipul ales nu corespunde secțiunii meniului.",
      ));
    }
    Ok(())
  }

  /// Validează o listă de restricții: numai valori active de tip `dietary_tag`.
  fn normalize_tag_ids(connection: &Connection, tag_ids: &[i64]) -> Result<Vec<i64>, AppError> {
    let mut unique: Vec<i64> = Vec::new();
    for tag_id in tag_ids {
      if unique.contains(tag_id) {
        continue;
      }
      let found: i64 = connection.query_row(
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
    Ok(unique)
  }

  /// Condiția SQL pentru baza de numărare a invitațiilor.
  fn basis_condition(basis: Option<&str>) -> Result<&'static str, AppError> {
    match basis.map(str::trim).unwrap_or("confirmed") {
      "confirmed" => Ok("st.code = 'confirmed'"),
      "not_declined" => Ok("st.code <> 'declined'"),
      _ => Err(AppError::validation("Baza de numărare este invalidă.")),
    }
  }

  /// Numără invitații activi ai evenimentului, pe categorii de vârstă.
  fn headcount(
    connection: &Connection,
    event_id: i64,
    basis: Option<&str>,
  ) -> Result<MenuHeadcount, AppError> {
    let condition = Self::basis_condition(basis)?;
    let sql = format!(
      "SELECT COUNT(*), \
         COALESCE(SUM(CASE WHEN g.age_category = 'adult' THEN 1 ELSE 0 END), 0), \
         COALESCE(SUM(CASE WHEN g.age_category = 'child' THEN 1 ELSE 0 END), 0) \
       FROM guests g JOIN invitations i ON i.guest_id = g.id \
       JOIN nomenclature st ON st.id = i.status_id \
       WHERE g.deleted_at IS NULL AND i.deleted_at IS NULL AND i.event_id = ?1 \
       AND ({condition})"
    );
    connection
      .query_row(&sql, [event_id], |row| {
        Ok(MenuHeadcount {
          all: row.get(0)?,
          adults: row.get(1)?,
          children: row.get(2)?,
        })
      })
      .map_err(AppError::from)
  }

  /// Numărul de persoane cărora li se aplică un element.
  fn applies_headcount(applies_to: &str, headcount: &MenuHeadcount) -> i64 {
    match applies_to {
      "adults" => headcount.adults,
      "children" => headcount.children,
      _ => headcount.all,
    }
  }

  /// Completează câmpurile calculate ale unui element.
  fn fill_computed(item: &mut MenuItem, headcount: &MenuHeadcount) {
    let persons = Self::applies_headcount(&item.applies_to, headcount);
    item.total_quantity_x100 = item.qty_per_person_x100.map(|qty| qty * persons);
    item.total_cost = item.price_per_person.map(|price| price * persons);
  }

  /// Listează elementele active ale evenimentului, în ordinea afișării.
  fn fetch_live(
    connection: &Connection,
    event_id: i64,
    section: Option<&str>,
  ) -> Result<Vec<MenuItem>, AppError> {
    let mut conditions: Vec<String> = vec![
      "m.event_id = ?1".to_string(),
      "m.deleted_at IS NULL".to_string(),
    ];
    if section.is_some() {
      conditions.push("m.section = ?2".to_string());
    }
    let sql = format!(
      "{} WHERE {} ORDER BY m.sort_order, m.id",
      Self::SELECT,
      conditions.join(" AND ")
    );
    let mut statement = connection.prepare(&sql)?;
    let mut rows = match section {
      Some(_) => statement.query(params![event_id, section])?,
      None => statement.query([event_id])?,
    };
    let mut items = Vec::new();
    while let Some(row) = rows.next()? {
      items.push(Self::map_row(row)?);
    }
    Ok(items)
  }
}

impl MenuRepo for SqliteMenuRepo<'_> {
  fn list(&self, event_id: i64, section: Option<&str>) -> Result<Vec<MenuItem>, AppError> {
    let section = match section {
      Some(value) => Some(Self::normalize_section(value)?),
      None => None,
    };
    let connection = self.db.conn()?;
    Self::ensure_event(&connection, event_id)?;
    let headcount = Self::headcount(&connection, event_id, None)?;
    let mut items = Self::fetch_live(&connection, event_id, section.as_deref())?;
    for item in &mut items {
      Self::fill_computed(item, &headcount);
    }
    Ok(items)
  }

  fn create(&self, input: &NewMenuItem) -> Result<MenuItem, AppError> {
    let name = validate_menu_item_name(&input.name)?;
    let section = Self::normalize_section(&input.section)?;
    let applies_to = Self::normalize_applies_to(input.applies_to.as_deref())?;
    let description = validate_optional_text(
      input.description.as_deref(),
      MAX_MENU_DESCRIPTION_LENGTH,
      "Descrierea",
    )?;
    let unit = validate_optional_text(
      input.unit.as_deref(),
      MAX_MENU_UNIT_LENGTH,
      "Unitatea",
    )?;
    let qty = match input.qty_per_person_x100 {
      Some(value) => Some(validate_money(value, "Cantitatea")?),
      None => None,
    };
    let price = match input.price_per_person {
      Some(value) => Some(validate_money(value, "Prețul")?),
      None => None,
    };

    let mut connection = self.db.conn()?;
    // Citirea tipului și inserarea trebuie serializate: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, input.event_id)?;
    Self::ensure_type(&tx, &section, input.type_id)?;
    let sort_order: i64 = tx.query_row(
      "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM menu_items \
       WHERE event_id = ?1 AND section = ?2 AND deleted_at IS NULL",
      params![input.event_id, section],
      |row| row.get(0),
    )?;
    tx.execute(
      "INSERT INTO menu_items (event_id, section, type_id, name, description, applies_to, \
       qty_per_person_x100, unit, price_per_person, sort_order) \
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
      params![
        input.event_id,
        section,
        input.type_id,
        name,
        description,
        applies_to,
        qty,
        unit,
        price,
        sort_order,
      ],
    )?;
    let id = tx.last_insert_rowid();
    let created = Self::fetch(&tx, id)?;
    tx.commit()?;
    Ok(created)
  }

  fn update(&self, id: i64, patch: &MenuItemPatch) -> Result<MenuItem, AppError> {
    let mut connection = self.db.conn()?;
    // Validarea tipului și scrierea trebuie serializate: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch(&tx, id)?;

    let section = match &patch.section {
      Some(value) => Self::normalize_section(value)?,
      None => current.section.clone(),
    };
    let type_id = patch.type_id.unwrap_or(current.type_id);
    Self::ensure_event(&tx, current.event_id)?;
    Self::ensure_type(&tx, &section, type_id)?;

    let name = match &patch.name {
      Some(value) => validate_menu_item_name(value)?,
      None => current.name.clone(),
    };
    let applies_to = match &patch.applies_to {
      Some(value) => Self::normalize_applies_to(Some(value))?,
      None => current.applies_to.clone(),
    };
    let description = match &patch.description {
      Some(None) => None,
      Some(Some(value)) => validate_optional_text(
        Some(value),
        MAX_MENU_DESCRIPTION_LENGTH,
        "Descrierea",
      )?,
      None => current.description,
    };
    let unit = match &patch.unit {
      Some(None) => None,
      Some(Some(value)) => validate_optional_text(Some(value), MAX_MENU_UNIT_LENGTH, "Unitatea")?,
      None => current.unit,
    };
    let qty = match patch.qty_per_person_x100 {
      Some(None) => None,
      Some(Some(value)) => Some(validate_money(value, "Cantitatea")?),
      None => current.qty_per_person_x100,
    };
    let price = match patch.price_per_person {
      Some(None) => None,
      Some(Some(value)) => Some(validate_money(value, "Prețul")?),
      None => current.price_per_person,
    };

    tx.execute(
      "UPDATE menu_items SET section = ?1, type_id = ?2, name = ?3, description = ?4, \
       applies_to = ?5, qty_per_person_x100 = ?6, unit = ?7, price_per_person = ?8, \
       updated_at = datetime('now') WHERE id = ?9",
      params![
        section,
        type_id,
        name,
        description,
        applies_to,
        qty,
        unit,
        price,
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
      "UPDATE menu_items SET deleted_at = datetime('now'), updated_at = datetime('now') \
       WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn restore(&self, id: i64) -> Result<(), AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let event_id: Option<i64> = tx
      .query_row("SELECT event_id FROM menu_items WHERE id = ?1", [id], |row| {
        row.get(0)
      })
      .optional()?;
    let event_id = event_id.ok_or_else(|| AppError::not_found("Elementul din meniu nu există."))?;
    // Elementul nu poate reînvia sub un eveniment șters.
    Self::ensure_event(&tx, event_id)?;
    tx.execute(
      "UPDATE menu_items SET deleted_at = NULL, updated_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(())
  }

  fn set_item_tags(&self, item_id: i64, tag_ids: &[i64]) -> Result<MenuItem, AppError> {
    let mut connection = self.db.conn()?;
    // Înlocuirea completă și validarea trebuie să fie atomice: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch(&tx, item_id)?;
    let unique = Self::normalize_tag_ids(&tx, tag_ids)?;
    tx.execute("DELETE FROM menu_item_tags WHERE item_id = ?1", [item_id])?;
    for tag_id in &unique {
      tx.execute(
        "INSERT INTO menu_item_tags (item_id, tag_id) VALUES (?1, ?2)",
        params![item_id, tag_id],
      )?;
    }
    let item = Self::fetch(&tx, item_id)?;
    tx.commit()?;
    Ok(item)
  }

  fn reorder(
    &self,
    event_id: i64,
    section: &str,
    ordered_ids: &[i64],
  ) -> Result<Vec<MenuItem>, AppError> {
    let section = Self::normalize_section(section)?;
    let mut connection = self.db.conn()?;
    // Validarea mulțimii și rescrierea ordinii trebuie atomice: tranzacție imediată.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;

    let live_ids: HashSet<i64> = Self::fetch_live(&tx, event_id, Some(&section))?
      .iter()
      .map(|item| item.id)
      .collect();
    let requested: HashSet<i64> = ordered_ids.iter().copied().collect();
    let exact = requested.len() == ordered_ids.len()
      && ordered_ids.len() == live_ids.len()
      && requested == live_ids;
    if !exact {
      return Err(AppError::validation(
        "Lista de reordonare trebuie să conțină exact elementele active ale secțiunii.",
      ));
    }

    for (index, id) in ordered_ids.iter().enumerate() {
      tx.execute(
        "UPDATE menu_items SET sort_order = ?1 WHERE id = ?2",
        params![index as i64, id],
      )?;
    }
    let reordered = Self::fetch_live(&tx, event_id, Some(&section))?;
    tx.commit()?;
    Ok(reordered)
  }

  fn summary(&self, event_id: i64, basis: Option<&str>) -> Result<MenuSummary, AppError> {
    // Validăm baza înainte de interogări, ca erorile să fie de validare.
    Self::basis_condition(basis)?;
    let connection = self.db.conn()?;
    Self::ensure_event(&connection, event_id)?;
    let headcount = Self::headcount(&connection, event_id, basis)?;
    let condition = Self::basis_condition(basis)?;

    let tag_sql = format!(
      "SELECT t.id, t.label, COUNT(*) FROM guest_dietary_tags gdt \
       JOIN guests g ON g.id = gdt.guest_id AND g.deleted_at IS NULL \
       JOIN invitations i ON i.guest_id = g.id AND i.deleted_at IS NULL AND i.event_id = ?1 \
       JOIN nomenclature st ON st.id = i.status_id \
       JOIN nomenclature t ON t.id = gdt.tag_id AND t.kind = 'dietary_tag' \
         AND t.deleted_at IS NULL \
       WHERE {condition} GROUP BY t.id ORDER BY t.sort_order, t.id"
    );
    let mut statement = connection.prepare(&tag_sql)?;
    let rows = statement.query_map([event_id], |row| {
      Ok(MenuTagCount {
        tag_id: row.get(0)?,
        tag_label: row.get(1)?,
        guests: row.get(2)?,
      })
    })?;
    let mut counts = Vec::new();
    for row in rows {
      counts.push(row?);
    }

    let mut total_cost: i64 = 0;
    {
      let mut statement = connection.prepare(
        "SELECT applies_to, price_per_person FROM menu_items \
         WHERE event_id = ?1 AND deleted_at IS NULL AND price_per_person IS NOT NULL",
      )?;
      let rows = statement.query_map([event_id], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
      })?;
      for row in rows {
        let (applies_to, price) = row?;
        total_cost += price * Self::applies_headcount(&applies_to, &headcount);
      }
    }

    let mut warnings = Vec::new();
    for count in &counts {
      if count.guests == 0 {
        continue;
      }
      let covered: i64 = connection.query_row(
        "SELECT COUNT(*) FROM menu_items m JOIN menu_item_tags mt ON mt.item_id = m.id \
         WHERE m.event_id = ?1 AND m.section = 'food' AND m.deleted_at IS NULL \
         AND mt.tag_id = ?2",
        params![event_id, count.tag_id],
        |row| row.get(0),
      )?;
      if covered == 0 {
        warnings.push(count.clone());
      }
    }

    let cost_per_person = if headcount.all == 0 {
      None
    } else {
      // Împărțire cu rotunjire half-up la subunitatea cea mai apropiată.
      Some((total_cost + headcount.all / 2) / headcount.all)
    };

    Ok(MenuSummary {
      headcount,
      tag_guest_counts: counts,
      total_cost,
      cost_per_person,
      coverage_warnings: warnings,
    })
  }
}
