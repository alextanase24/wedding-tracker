use rusqlite::{params, Connection, OptionalExtension, Row, TransactionBehavior};

use crate::db::Db;
use crate::error::AppError;
use crate::models::{
  NewSeatingTable, SeatChange, SeatPosition, SeatRef, SeatingGroupCount, SeatingGroupResult,
  SeatingGuest, SeatingGuestAssignment, SeatingLayout, SeatingResult, SeatingSideCount,
  SeatingSummary, SeatingTable, SeatingTablePatch,
};
use crate::repos::SeatingRepo;
use crate::validation::{
  validate_seat_position, validate_seating_gap, validate_seating_seats, validate_seating_shape,
  validate_seating_sides_shape, validate_seating_table_name, validate_table_position,
};

/// Implementarea SQLite a operațiilor pe mese și așezări.
pub struct SqliteSeatingRepo<'a> {
  db: &'a Db,
}

/// Coloanele grilei implicite a planului de sală.
const GRID_COLUMNS: [f64; 4] = [12.5, 37.5, 62.5, 87.5];
/// Rândurile grilei implicite a planului de sală.
const GRID_ROWS: [f64; 5] = [12.0, 32.0, 52.0, 72.0, 92.0];
/// Distanța minimă păstrată față de o masă existentă.
const GRID_MIN_DISTANCE: f64 = 10.0;

/// Pozițiile salivate ale meselor active ale evenimentului.
fn live_positions(connection: &Connection, event_id: i64) -> Result<Vec<(f64, f64)>, AppError> {
  let mut statement = connection.prepare(
    "SELECT pos_x, pos_y FROM seating_tables WHERE event_id = ?1 AND deleted_at IS NULL",
  )?;
  let rows = statement.query_map([event_id], |row| Ok((row.get(0)?, row.get(1)?)))?;
  let mut positions = Vec::new();
  for row in rows {
    positions.push(row?);
  }
  Ok(positions)
}

/// Primul slot al grilei aflat la cel puțin 10 unități de fiecare poziție ocupată.
pub fn default_table_position(taken: &[(f64, f64)]) -> (f64, f64) {
  for y in GRID_ROWS {
    for x in GRID_COLUMNS {
      let free = taken.iter().all(|&(ox, oy)| (x - ox).hypot(y - oy) >= GRID_MIN_DISTANCE);
      if free {
        return (x, y);
      }
    }
  }
  // Grila e plină: rămâne primul slot, ca poziția să fie stabilă și în interval.
  (GRID_COLUMNS[0], GRID_ROWS[0])
}

impl<'a> SqliteSeatingRepo<'a> {
  /// Creează repository-ul peste baza de date dată.
  pub fn new(db: &'a Db) -> Self {
    Self { db }
  }

  /// Coloanele unei mese, în ordinea lui `map_table`.
  const TABLE_SELECT: &'static str = "SELECT id, event_id, name, shape, seats, seat_gap, sort_order, \
     deleted_at, created_at, updated_at, layout, pos_x, pos_y, rotation FROM seating_tables";

  /// Transformă un rând SQL în modelul de masă (fără compoziție).
  fn map_table(row: &Row<'_>) -> rusqlite::Result<SeatingTable> {
    let layout: Option<String> = row.get(10)?;
    let layout = match layout {
      Some(text) => serde_json::from_str::<SeatingLayout>(&text).ok(),
      None => None,
    };
    Ok(SeatingTable {
      id: row.get(0)?,
      event_id: row.get(1)?,
      name: row.get(2)?,
      shape: row.get(3)?,
      seats: row.get(4)?,
      seat_gap: row.get(5)?,
      sort_order: row.get(6)?,
      deleted_at: row.get(7)?,
      created_at: row.get(8)?,
      updated_at: row.get(9)?,
      seated_count: 0,
      sides: Vec::new(),
      groups: Vec::new(),
      declined_seated: 0,
      layout,
      pos_x: row.get(11)?,
      pos_y: row.get(12)?,
      rotation: row.get(13)?,
    })
  }

  /// Citește o masă activă după identificator.
  fn fetch_table(connection: &Connection, id: i64) -> Result<SeatingTable, AppError> {
    connection
      .query_row(
        &format!("{} WHERE id = ?1 AND deleted_at IS NULL", Self::TABLE_SELECT),
        [id],
        Self::map_table,
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Masa nu există."))
  }

  /// Citește o masă după identificator, chiar și ștearsă logic.
  fn fetch_table_any(connection: &Connection, id: i64) -> Result<SeatingTable, AppError> {
    connection
      .query_row(
        &format!("{} WHERE id = ?1", Self::TABLE_SELECT),
        [id],
        Self::map_table,
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Masa nu există."))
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

  /// Verifică că invitatul este activ și invitat la eveniment.
  fn ensure_guest_invited(
    connection: &Connection,
    event_id: i64,
    guest_id: i64,
  ) -> Result<(), AppError> {
    let found: i64 = connection.query_row(
      "SELECT COUNT(*) FROM guests g \
       JOIN invitations i ON i.guest_id = g.id AND i.event_id = ?2 AND i.deleted_at IS NULL \
       WHERE g.id = ?1 AND g.deleted_at IS NULL",
      params![guest_id, event_id],
      |row| row.get(0),
    )?;
    if found == 0 {
      return Err(AppError::validation(
        "Invitatul nu este activ la acest eveniment.",
      ));
    }
    Ok(())
  }

  /// Verifică că masa este activă și aparține evenimentului.
  fn ensure_table(
    connection: &Connection,
    event_id: i64,
    table_id: i64,
  ) -> Result<SeatingTable, AppError> {
    let table = Self::fetch_table(connection, table_id)?;
    if table.event_id != event_id {
      return Err(AppError::validation(
        "Masa nu aparține acestui eveniment.",
      ));
    }
    Ok(table)
  }

  /// Așezarea curentă a invitatului în eveniment.
  fn guest_assignment(
    connection: &Connection,
    event_id: i64,
    guest_id: i64,
  ) -> Result<Option<SeatRef>, AppError> {
    connection
      .query_row(
        "SELECT table_id, seat_index FROM seat_assignments WHERE event_id = ?1 AND guest_id = ?2",
        params![event_id, guest_id],
        |row| {
          Ok(SeatRef {
            table_id: row.get(0)?,
            seat_index: row.get(1)?,
          })
        },
      )
      .optional()
      .map_err(AppError::from)
  }

  /// Ocupantul unui loc, doar dacă este invitat activ la eveniment.
  fn occupant(
    connection: &Connection,
    table_id: i64,
    seat_index: i64,
  ) -> Result<Option<i64>, AppError> {
    connection
      .query_row(
        "SELECT sa.guest_id FROM seat_assignments sa \
         JOIN guests g ON g.id = sa.guest_id AND g.deleted_at IS NULL \
         JOIN invitations i ON i.guest_id = g.id AND i.event_id = sa.event_id \
           AND i.deleted_at IS NULL \
         WHERE sa.table_id = ?1 AND sa.seat_index = ?2",
        params![table_id, seat_index],
        |row| row.get(0),
      )
      .optional()
      .map_err(AppError::from)
  }

  /// Elimină așezările care nu mai au invitat activ la eveniment.
  fn purge_stale(connection: &Connection, event_id: i64) -> Result<(), AppError> {
    connection.execute(
      "DELETE FROM seat_assignments WHERE event_id = ?1 AND NOT EXISTS (\
         SELECT 1 FROM guests g \
         JOIN invitations i ON i.guest_id = g.id AND i.event_id = seat_assignments.event_id \
           AND i.deleted_at IS NULL \
         WHERE g.id = seat_assignments.guest_id AND g.deleted_at IS NULL)",
      [event_id],
    )?;
    Ok(())
  }

  /// Completează compoziția unei mese (locuri ocupate, părți, grupuri, refuzați).
  fn fill_composition(connection: &Connection, table: &mut SeatingTable) -> Result<(), AppError> {
    let base = "FROM seat_assignments sa \
       JOIN guests g ON g.id = sa.guest_id AND g.deleted_at IS NULL \
       JOIN invitations i ON i.guest_id = g.id AND i.event_id = sa.event_id \
         AND i.deleted_at IS NULL \
       WHERE sa.table_id = ?1";

    table.seated_count = connection.query_row(
      &format!("SELECT COUNT(*) {base}"),
      [table.id],
      |row| row.get(0),
    )?;

    table.declined_seated = connection.query_row(
      "SELECT COUNT(*) FROM seat_assignments sa \
       JOIN guests g ON g.id = sa.guest_id AND g.deleted_at IS NULL \
       JOIN invitations i ON i.guest_id = g.id AND i.event_id = sa.event_id \
         AND i.deleted_at IS NULL \
       JOIN nomenclature st ON st.id = i.status_id AND st.code = 'declined' \
       WHERE sa.table_id = ?1",
      [table.id],
      |row| row.get(0),
    )?;

    let sides_sql = format!(
      "SELECT g.side_id, COUNT(*) {base} AND g.side_id IS NOT NULL \
       GROUP BY g.side_id ORDER BY g.side_id"
    );
    let mut statement = connection.prepare(&sides_sql)?;
    let rows = statement.query_map([table.id], |row| {
      Ok(SeatingSideCount {
        side_id: row.get(0)?,
        count: row.get(1)?,
      })
    })?;
    table.sides = Vec::new();
    for row in rows {
      table.sides.push(row?);
    }
    drop(statement);

    let groups_sql = "SELECT gn.id, gn.label, COUNT(*) FROM seat_assignments sa \
       JOIN guests g ON g.id = sa.guest_id AND g.deleted_at IS NULL \
       JOIN invitations i ON i.guest_id = g.id AND i.event_id = sa.event_id \
         AND i.deleted_at IS NULL \
       JOIN nomenclature gn ON gn.id = g.group_id AND gn.kind = 'group' \
         AND gn.deleted_at IS NULL \
       WHERE sa.table_id = ?1 \
       GROUP BY gn.id, gn.label ORDER BY gn.label COLLATE NOCASE";
    let mut statement = connection.prepare(&groups_sql)?;
    let rows = statement.query_map([table.id], |row| {
      Ok(SeatingGroupCount {
        id: row.get(0)?,
        name: row.get(1)?,
        count: row.get(2)?,
      })
    })?;
    table.groups = Vec::new();
    for row in rows {
      table.groups.push(row?);
    }
    Ok(())
  }

  /// Citește layout-ul brut al mesei (textul JSON), dacă există.
  fn raw_layout(connection: &Connection, id: i64) -> Result<Option<String>, AppError> {
    connection
      .query_row(
        "SELECT layout FROM seating_tables WHERE id = ?1",
        [id],
        |row| row.get::<_, Option<String>>(0),
      )
      .optional()
      .map_err(AppError::from)
      .map(|inner| inner.flatten())
  }

  /// Desparte layout-ul în părțile salvate și pozițiile fixe.
  fn split_layout(text: &Option<String>) -> (Option<Vec<i64>>, Option<Vec<SeatPosition>>) {
    match text {
      Some(raw) => match serde_json::from_str::<SeatingLayout>(raw) {
        Ok(layout) => (layout.sides, layout.positions),
        Err(_) => (None, None),
      },
      None => (None, None),
    }
  }

  /// Serializează layout-ul; `None` pentru aliniere automată completă.
  fn encode_layout(
    sides: &Option<Vec<i64>>,
    positions: &Option<Vec<SeatPosition>>,
  ) -> Option<String> {
    if sides.is_none() && positions.is_none() {
      return None;
    }
    serde_json::to_string(&SeatingLayout {
      sides: sides.clone(),
      positions: positions.clone(),
    })
    .ok()
  }

  /// Verifică că suma distribuției pe părți este exact numărul de locuri.
  fn ensure_sides_sum(sides: &[i64], seats: i64) -> Result<(), AppError> {
    let total: i64 = sides.iter().sum();
    if total != seats {
      return Err(AppError::validation(format!(
        "Distribuția pe părți ({total}) trebuie să însumeze {seats} locuri."
      )));
    }
    Ok(())
  }

  /// Numele generat „Masa N”, cel mai mic N liber între mesele active.
  fn generated_name(connection: &Connection, event_id: i64) -> Result<String, AppError> {
    let mut number = 1;
    loop {
      let name = format!("Masa {number}");
      let exists: i64 = connection.query_row(
        "SELECT COUNT(*) FROM seating_tables \
         WHERE event_id = ?1 AND name = ?2 AND deleted_at IS NULL",
        params![event_id, name],
        |row| row.get(0),
      )?;
      if exists == 0 {
        return Ok(name);
      }
      number += 1;
    }
  }

  /// Inseră o masă cu poziția liberă din grilă și o citește înapoi.
  fn insert(
    tx: &rusqlite::Transaction<'_>,
    event_id: i64,
    name: &str,
    shape: &str,
    seats: i64,
  ) -> Result<SeatingTable, AppError> {
    let taken = live_positions(tx, event_id)?;
    let (pos_x, pos_y) = default_table_position(&taken);
    let sort_order: i64 = tx.query_row(
      "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM seating_tables \
       WHERE event_id = ?1 AND deleted_at IS NULL",
      [event_id],
      |row| row.get(0),
    )?;
    tx.execute(
      "INSERT INTO seating_tables (event_id, name, shape, seats, sort_order, pos_x, pos_y) \
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
      params![event_id, name, shape, seats, sort_order, pos_x, pos_y],
    )?;
    let id = tx.last_insert_rowid();
    Self::fetch_table(tx, id)
  }

  /// Aplică o listă de așezări, sărind conflictele; întoarce modificările aplicate.
  fn apply_changes(
    connection: &Connection,
    event_id: i64,
    changes: &[SeatChange],
  ) -> Result<SeatingResult, AppError> {
    let mut applied: Vec<SeatChange> = Vec::new();
    let mut skipped = 0;
    for change in changes {
      let guest_id = change.guest_id;
      let invited = connection.query_row(
        "SELECT COUNT(*) FROM guests g \
         JOIN invitations i ON i.guest_id = g.id AND i.event_id = ?2 AND i.deleted_at IS NULL \
         WHERE g.id = ?1 AND g.deleted_at IS NULL",
        params![guest_id, event_id],
        |row| row.get::<_, i64>(0),
      )?;
      if invited == 0 {
        skipped += 1;
        continue;
      }
      match &change.to {
        Some(target) => {
          let table_live: i64 = connection.query_row(
            "SELECT COUNT(*) FROM seating_tables \
             WHERE id = ?1 AND event_id = ?2 AND deleted_at IS NULL",
            params![target.table_id, event_id],
            |row| row.get(0),
          )?;
          if table_live == 0 {
            skipped += 1;
            continue;
          }
          let table_seats: i64 = connection.query_row(
            "SELECT seats FROM seating_tables WHERE id = ?1 AND event_id = ?2 AND deleted_at IS NULL",
            params![target.table_id, event_id],
            |row| row.get(0),
          )?;
          if target.seat_index < 0 || target.seat_index >= table_seats {
            skipped += 1;
            continue;
          }
          if let Some(current) = Self::guest_assignment(connection, event_id, guest_id)? {
            // Invitatul este deja așezat: sărim, ca la o anulare cu conflict.
            let _ = current;
            skipped += 1;
            continue;
          }
          if Self::occupant(connection, target.table_id, target.seat_index)?.is_some() {
            skipped += 1;
            continue;
          }
          connection.execute(
            "INSERT INTO seat_assignments (table_id, seat_index, event_id, guest_id) \
             VALUES (?1, ?2, ?3, ?4)",
            params![target.table_id, target.seat_index, event_id, guest_id],
          )?;
          applied.push(SeatChange {
            guest_id,
            from: None,
            to: Some(*target),
          });
        }
        None => {
          if let Some(current) = Self::guest_assignment(connection, event_id, guest_id)? {
            connection.execute(
              "DELETE FROM seat_assignments WHERE table_id = ?1 AND seat_index = ?2",
              params![current.table_id, current.seat_index],
            )?;
            applied.push(SeatChange {
              guest_id,
              from: Some(current),
              to: None,
            });
          } else {
            skipped += 1;
          }
        }
      }
    }
    Ok(SeatingResult { changes: applied, skipped })
  }
}

impl SeatingRepo for SqliteSeatingRepo<'_> {
  fn list(&self, event_id: i64) -> Result<Vec<SeatingTable>, AppError> {
    let connection = self.db.conn()?;
    Self::ensure_event(&connection, event_id)?;
    let sql = format!(
      "{} WHERE event_id = ?1 AND deleted_at IS NULL ORDER BY sort_order, id",
      Self::TABLE_SELECT
    );
    let mut statement = connection.prepare(&sql)?;
    let rows = statement.query_map([event_id], Self::map_table)?;
    let mut tables = Vec::new();
    for row in rows {
      tables.push(row?);
    }
    drop(statement);
    for table in &mut tables {
      Self::fill_composition(&connection, table)?;
    }
    Ok(tables)
  }

  fn create(&self, input: &NewSeatingTable) -> Result<SeatingTable, AppError> {
    let shape = validate_seating_shape(&input.shape)?;
    let seats = validate_seating_seats(input.seats.unwrap_or(10))?;
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, input.event_id)?;
    let name = match &input.name {
      Some(value) if !value.trim().is_empty() => validate_seating_table_name(value)?,
      _ => Self::generated_name(&tx, input.event_id)?,
    };
    let created = Self::insert(&tx, input.event_id, &name, &shape, seats)?;
    tx.commit()?;
    Ok(created)
  }

  fn duplicate(
    &self,
    event_id: i64,
    table_id: i64,
    x: f64,
    y: f64,
  ) -> Result<SeatingTable, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;
    let source = Self::ensure_table(&tx, event_id, table_id)?;
    validate_table_position(x, y, source.rotation)?;
    let name = Self::generated_name(&tx, event_id)?;
    let sort_order: i64 = tx.query_row(
      "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM seating_tables \
       WHERE event_id = ?1 AND deleted_at IS NULL",
      [event_id],
      |row| row.get(0),
    )?;
    let layout = Self::raw_layout(&tx, table_id)?;
    tx.execute(
      "INSERT INTO seating_tables (event_id, name, shape, seats, seat_gap, sort_order, \
       pos_x, pos_y, rotation, layout) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
      params![
        event_id,
        name,
        source.shape,
        source.seats,
        source.seat_gap,
        sort_order,
        x,
        y,
        source.rotation,
        layout
      ],
    )?;
    let id = tx.last_insert_rowid();
    let created = Self::fetch_table(&tx, id)?;
    tx.commit()?;
    Ok(created)
  }

  fn update(&self, id: i64, patch: &SeatingTablePatch) -> Result<SeatingTable, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = Self::fetch_table(&tx, id)?;

    let name = match &patch.name {
      Some(value) if !value.trim().is_empty() => validate_seating_table_name(value)?,
      Some(_) => return Err(AppError::validation("Numele mesei este obligatoriu.")),
      None => current.name.clone(),
    };
    let shape = match &patch.shape {
      Some(value) => validate_seating_shape(value)?,
      None => current.shape.clone(),
    };
    let seats = match patch.seats {
      Some(value) => validate_seating_seats(value)?,
      None => current.seats,
    };
    let seat_gap = match patch.seat_gap {
      Some(value) => validate_seating_gap(value)?,
      None => current.seat_gap,
    };

    // Reducerea sub ultimul loc ocupat cere confirmare explicită.
    if seats < current.seats {
      let highest: Option<i64> = tx
        .query_row(
          "SELECT MAX(sa.seat_index) FROM seat_assignments sa \
           JOIN guests g ON g.id = sa.guest_id AND g.deleted_at IS NULL \
           JOIN invitations i ON i.guest_id = g.id AND i.event_id = sa.event_id \
             AND i.deleted_at IS NULL \
           WHERE sa.table_id = ?1",
          [id],
          |row| row.get(0),
        )
        .optional()?
        .flatten();
      if let Some(highest) = highest {
        if highest > seats - 1 {
          if !patch.confirm_removal {
            let names: Vec<String> = {
              let mut statement = tx.prepare(
                "SELECT g.name, g.plus_one_of, m.name FROM seat_assignments sa \
                 JOIN guests g ON g.id = sa.guest_id AND g.deleted_at IS NULL \
                 JOIN invitations i ON i.guest_id = g.id AND i.event_id = sa.event_id \
                   AND i.deleted_at IS NULL \
                 LEFT JOIN guests m ON g.plus_one_of = m.id AND m.deleted_at IS NULL \
                 WHERE sa.table_id = ?1 AND sa.seat_index > ?2",
              )?;
              let rows = statement.query_map(params![id, seats - 1], |row| {
                let name: Option<String> = row.get(0)?;
                let plus: Option<i64> = row.get(1)?;
                let main: Option<String> = row.get(2)?;
                let label = match (name, plus, main) {
                  (Some(value), _, _) => value,
                  (None, Some(_), Some(value)) => format!("Însoțitor {value}"),
                  _ => "Însoțitor".to_string(),
                };
                Ok(label)
              })?;
              let mut collected = Vec::new();
              for row in rows {
                collected.push(row?);
              }
              collected
            };
            return Err(AppError::validation(format!(
              "Reducerea locurilor ar scoate invitații: {}.",
              names.join(", ")
            )));
          }
        }
      }
    }

    tx.execute(
      "UPDATE seating_tables SET name = ?1, shape = ?2, seats = ?3, seat_gap = ?4, \
       updated_at = datetime('now') WHERE id = ?5",
      params![name, shape, seats, seat_gap, id],
    )?;
    // Așezările rămase peste noile locuri se elimină, ca masa să nu depășească locurile.
    tx.execute(
      "DELETE FROM seat_assignments WHERE table_id = ?1 AND seat_index >= ?2",
      params![id, seats],
    )?;
    let updated = Self::fetch_table(&tx, id)?;
    tx.commit()?;
    Ok(updated)
  }

  fn soft_delete(&self, id: i64) -> Result<SeatingResult, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::fetch_table(&tx, id)?;

    let changes = {
      let mut statement = tx.prepare(
        "SELECT sa.guest_id, sa.table_id, sa.seat_index FROM seat_assignments sa \
         JOIN guests g ON g.id = sa.guest_id AND g.deleted_at IS NULL \
         JOIN invitations i ON i.guest_id = g.id AND i.event_id = sa.event_id \
           AND i.deleted_at IS NULL \
         WHERE sa.table_id = ?1",
      )?;
      let rows = statement.query_map([id], |row| {
        Ok(SeatChange {
          guest_id: row.get(0)?,
          from: Some(SeatRef {
            table_id: row.get(1)?,
            seat_index: row.get(2)?,
          }),
          to: None,
        })
      })?;
      let mut collected = Vec::new();
      for row in rows {
        collected.push(row?);
      }
      collected
    };

    tx.execute("DELETE FROM seat_assignments WHERE table_id = ?1", [id])?;
    tx.execute(
      "UPDATE seating_tables SET deleted_at = datetime('now'), updated_at = datetime('now') \
       WHERE id = ?1",
      [id],
    )?;
    tx.commit()?;
    Ok(SeatingResult { changes, skipped: 0 })
  }

  fn restore(&self, id: i64, changes: &[SeatChange]) -> Result<SeatingResult, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let table = Self::fetch_table_any(&tx, id)?;
    Self::ensure_event(&tx, table.event_id)?;
    tx.execute(
      "UPDATE seating_tables SET deleted_at = NULL, updated_at = datetime('now') WHERE id = ?1",
      [id],
    )?;
    // Așezările șterse se readuc prin inversarea modificărilor (locul devine destinație).
    let inverted: Vec<SeatChange> = changes
      .iter()
      .map(|change| SeatChange {
        guest_id: change.guest_id,
        from: change.to,
        to: change.from,
      })
      .collect();
    let result = Self::apply_changes(&tx, table.event_id, &inverted)?;
    tx.commit()?;
    Ok(result)
  }

  fn seating_guests(&self, event_id: i64) -> Result<Vec<SeatingGuest>, AppError> {
    let connection = self.db.conn()?;
    Self::ensure_event(&connection, event_id)?;
    let sql = "SELECT g.id, \
         CASE WHEN g.name IS NOT NULL AND trim(g.name) <> '' THEN g.name \
              WHEN m.name IS NOT NULL AND trim(m.name) <> '' THEN 'Însoțitor ' || trim(m.name) \
              ELSE 'Însoțitor' END AS display_name, \
         g.age_category, g.plus_one_of, g.group_id, gn.label, g.side_id, st.code, \
         sa.table_id, t.name, sa.seat_index \
       FROM guests g \
       JOIN invitations i ON i.guest_id = g.id AND i.event_id = ?1 AND i.deleted_at IS NULL \
       JOIN nomenclature st ON st.id = i.status_id \
       LEFT JOIN guests m ON g.plus_one_of = m.id AND m.deleted_at IS NULL \
       LEFT JOIN nomenclature gn ON gn.id = g.group_id AND gn.kind = 'group' \
         AND gn.deleted_at IS NULL \
       LEFT JOIN seat_assignments sa ON sa.guest_id = g.id AND sa.event_id = ?1 \
       LEFT JOIN seating_tables t ON t.id = sa.table_id AND t.deleted_at IS NULL \
       WHERE g.deleted_at IS NULL \
       ORDER BY display_name COLLATE NOCASE, g.id";
    let mut statement = connection.prepare(sql)?;
    let rows = statement.query_map([event_id], |row| {
      let age_category: String = row.get(2)?;
      let table_id: Option<i64> = row.get(8)?;
      let table_name: Option<String> = row.get(9)?;
      let seat_index: Option<i64> = row.get(10)?;
      let assignment = match (table_id, table_name, seat_index) {
        (Some(table_id), Some(table_name), Some(seat_index)) => Some(SeatingGuestAssignment {
          table_id,
          table_name,
          seat_index,
        }),
        _ => None,
      };
      Ok(SeatingGuest {
        id: row.get(0)?,
        display_name: row.get(1)?,
        is_child: age_category == "child",
        plus_one_of: row.get(3)?,
        group_id: row.get(4)?,
        group_name: row.get(5)?,
        side_id: row.get(6)?,
        status_code: row.get(7)?,
        assignment,
      })
    })?;
    let mut guests = Vec::new();
    for row in rows {
      guests.push(row?);
    }
    Ok(guests)
  }

  fn seating_move(
    &self,
    event_id: i64,
    guest_id: i64,
    table_id: i64,
    seat_index: i64,
  ) -> Result<SeatingResult, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;
    Self::ensure_guest_invited(&tx, event_id, guest_id)?;
    let table = Self::ensure_table(&tx, event_id, table_id)?;
    if seat_index < 0 || seat_index >= table.seats {
      return Err(AppError::validation("Locul ales nu există la masă."));
    }
    Self::purge_stale(&tx, event_id)?;

    let current = Self::guest_assignment(&tx, event_id, guest_id)?;
    let occupant = Self::occupant(&tx, table_id, seat_index)?;
    let target = SeatRef { table_id, seat_index };
    let mut changes: Vec<SeatChange> = Vec::new();

    match occupant {
      None => {
        if current.as_ref() == Some(&target) {
          tx.commit()?;
          return Ok(SeatingResult { changes, skipped: 0 });
        }
        if let Some(from) = current {
          tx.execute(
            "DELETE FROM seat_assignments WHERE table_id = ?1 AND seat_index = ?2",
            params![from.table_id, from.seat_index],
          )?;
        }
        tx.execute(
          "INSERT INTO seat_assignments (table_id, seat_index, event_id, guest_id) \
           VALUES (?1, ?2, ?3, ?4)",
          params![table_id, seat_index, event_id, guest_id],
        )?;
        changes.push(SeatChange { guest_id, from: current, to: Some(target) });
      }
      Some(other) if other == guest_id => {
        // Același loc: nimic de făcut.
        tx.commit()?;
        return Ok(SeatingResult { changes, skipped: 0 });
      }
      Some(other) => {
        match current {
          Some(from) => {
            // Interschimbare: ocupantul merge la locul invitatului mutat.
            tx.execute(
              "DELETE FROM seat_assignments WHERE table_id = ?1 AND seat_index = ?2",
              params![from.table_id, from.seat_index],
            )?;
            tx.execute(
              "DELETE FROM seat_assignments WHERE table_id = ?1 AND seat_index = ?2",
              params![table_id, seat_index],
            )?;
            tx.execute(
              "INSERT INTO seat_assignments (table_id, seat_index, event_id, guest_id) \
               VALUES (?1, ?2, ?3, ?4)",
              params![from.table_id, from.seat_index, event_id, other],
            )?;
            tx.execute(
              "INSERT INTO seat_assignments (table_id, seat_index, event_id, guest_id) \
               VALUES (?1, ?2, ?3, ?4)",
              params![table_id, seat_index, event_id, guest_id],
            )?;
            changes.push(SeatChange { guest_id, from: Some(from), to: Some(target) });
            changes.push(SeatChange {
              guest_id: other,
              from: Some(target),
              to: Some(from),
            });
          }
          None => {
            // Invitatul neașezat înlocuiește ocupantul, care devine neașezat.
            tx.execute(
              "DELETE FROM seat_assignments WHERE table_id = ?1 AND seat_index = ?2",
              params![table_id, seat_index],
            )?;
            tx.execute(
              "INSERT INTO seat_assignments (table_id, seat_index, event_id, guest_id) \
               VALUES (?1, ?2, ?3, ?4)",
              params![table_id, seat_index, event_id, guest_id],
            )?;
            changes.push(SeatChange { guest_id, from: None, to: Some(target) });
            changes.push(SeatChange {
              guest_id: other,
              from: Some(target),
              to: None,
            });
          }
        }
      }
    }
    tx.commit()?;
    Ok(SeatingResult { changes, skipped: 0 })
  }

  fn seating_unseat(&self, event_id: i64, guest_id: i64) -> Result<SeatingResult, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;
    Self::ensure_guest_invited(&tx, event_id, guest_id)?;
    let current = Self::guest_assignment(&tx, event_id, guest_id)?;
    let mut changes = Vec::new();
    if let Some(from) = current {
      tx.execute(
        "DELETE FROM seat_assignments WHERE table_id = ?1 AND seat_index = ?2",
        params![from.table_id, from.seat_index],
      )?;
      changes.push(SeatChange { guest_id, from: Some(from), to: None });
    }
    tx.commit()?;
    Ok(SeatingResult { changes, skipped: 0 })
  }

  fn seating_seat_first_free(
    &self,
    event_id: i64,
    guest_id: i64,
    table_id: i64,
  ) -> Result<SeatingResult, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;
    Self::ensure_guest_invited(&tx, event_id, guest_id)?;
    let table = Self::ensure_table(&tx, event_id, table_id)?;
    Self::purge_stale(&tx, event_id)?;

    let free = (0..table.seats).find(|index| {
      Self::occupant(&tx, table_id, *index)
        .map(|value| value.is_none())
        .unwrap_or(false)
    });
    let seat_index = match free {
      Some(index) => index,
      None => return Err(AppError::validation("Masa este plină.")),
    };

    let current = Self::guest_assignment(&tx, event_id, guest_id)?;
    if current.as_ref() == Some(&SeatRef { table_id, seat_index }) {
      tx.commit()?;
      return Ok(SeatingResult { changes: Vec::new(), skipped: 0 });
    }
    if let Some(from) = &current {
      tx.execute(
        "DELETE FROM seat_assignments WHERE table_id = ?1 AND seat_index = ?2",
        params![from.table_id, from.seat_index],
      )?;
    }
    tx.execute(
      "INSERT INTO seat_assignments (table_id, seat_index, event_id, guest_id) \
       VALUES (?1, ?2, ?3, ?4)",
      params![table_id, seat_index, event_id, guest_id],
    )?;
    let changes = vec![SeatChange {
      guest_id,
      from: current,
      to: Some(SeatRef { table_id, seat_index }),
    }];
    tx.commit()?;
    Ok(SeatingResult { changes, skipped: 0 })
  }

  fn seating_seat_group(
    &self,
    event_id: i64,
    group_id: i64,
    table_id: i64,
  ) -> Result<SeatingGroupResult, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;
    let table = Self::ensure_table(&tx, event_id, table_id)?;
    let group_exists: i64 = tx.query_row(
      "SELECT COUNT(*) FROM nomenclature WHERE id = ?1 AND kind = 'group' \
       AND deleted_at IS NULL",
      [group_id],
      |row| row.get(0),
    )?;
    if group_exists == 0 {
      return Err(AppError::not_found("Grupul nu există."));
    }
    Self::purge_stale(&tx, event_id)?;

    // Membrii neașezați ai grupului, invitați activ la eveniment.
    let members: Vec<i64> = {
      let mut statement = tx.prepare(
        "SELECT g.id FROM guests g \
         JOIN invitations i ON i.guest_id = g.id AND i.event_id = ?1 AND i.deleted_at IS NULL \
         WHERE g.deleted_at IS NULL AND g.group_id = ?2 AND g.plus_one_of IS NULL \
           AND NOT EXISTS (SELECT 1 FROM seat_assignments sa \
                           WHERE sa.event_id = ?1 AND sa.guest_id = g.id) \
         ORDER BY g.id",
      )?;
      let rows = statement.query_map(params![event_id, group_id], |row| row.get::<_, i64>(0))?;
      let mut collected = Vec::new();
      for row in rows {
        collected.push(row?);
      }
      collected
    };

    let mut free: Vec<i64> = Vec::new();
    for index in 0..table.seats {
      if Self::occupant(&tx, table_id, index)?.is_none() {
        free.push(index);
      }
    }

    let mut seated = 0;
    let mut not_fit = 0;
    let mut changes: Vec<SeatChange> = Vec::new();

    for member_id in members {
      if free.is_empty() {
        not_fit += 1;
        continue;
      }
      let seat_index = free.remove(0);
      tx.execute(
        "INSERT INTO seat_assignments (table_id, seat_index, event_id, guest_id) \
         VALUES (?1, ?2, ?3, ?4)",
        params![table_id, seat_index, event_id, member_id],
      )?;
      changes.push(SeatChange {
        guest_id: member_id,
        from: None,
        to: Some(SeatRef { table_id, seat_index }),
      });
      seated += 1;

      // Însoțitorul neașezat al membrului, invitat activ.
      let plus: Option<i64> = tx
        .query_row(
          "SELECT g.id FROM guests g \
           JOIN invitations i ON i.guest_id = g.id AND i.event_id = ?1 AND i.deleted_at IS NULL \
           WHERE g.deleted_at IS NULL AND g.plus_one_of = ?2 \
             AND NOT EXISTS (SELECT 1 FROM seat_assignments sa \
                             WHERE sa.event_id = ?1 AND sa.guest_id = g.id) \
           ORDER BY g.id LIMIT 1",
          params![event_id, member_id],
          |row| row.get(0),
        )
        .optional()?;
      if let Some(plus_id) = plus {
        let adjacent = [seat_index - 1, seat_index + 1]
          .into_iter()
          .find(|index| free.contains(index));
        let plus_seat = match adjacent {
          Some(index) => {
            free.retain(|value| *value != index);
            index
          }
          None if !free.is_empty() => free.remove(0),
          None => {
            not_fit += 1;
            continue;
          }
        };
        tx.execute(
          "INSERT INTO seat_assignments (table_id, seat_index, event_id, guest_id) \
           VALUES (?1, ?2, ?3, ?4)",
          params![table_id, plus_seat, event_id, plus_id],
        )?;
        changes.push(SeatChange {
          guest_id: plus_id,
          from: None,
          to: Some(SeatRef { table_id, seat_index: plus_seat }),
        });
        seated += 1;
      }
    }

    tx.commit()?;
    Ok(SeatingGroupResult { seated, not_fit, changes })
  }

  fn seating_apply(
    &self,
    event_id: i64,
    changes: &[SeatChange],
  ) -> Result<SeatingResult, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;
    Self::purge_stale(&tx, event_id)?;
    let result = Self::apply_changes(&tx, event_id, changes)?;
    tx.commit()?;
    Ok(result)
  }

  fn seating_summary(&self, event_id: i64) -> Result<SeatingSummary, AppError> {
    let connection = self.db.conn()?;
    Self::ensure_event(&connection, event_id)?;

    let (tables_count, seats_total): (i64, i64) = connection.query_row(
      "SELECT COUNT(*), COALESCE(SUM(seats), 0) FROM seating_tables \
       WHERE event_id = ?1 AND deleted_at IS NULL",
      [event_id],
      |row| Ok((row.get(0)?, row.get(1)?)),
    )?;

    let seated: i64 = connection.query_row(
      "SELECT COUNT(*) FROM seat_assignments sa \
       JOIN guests g ON g.id = sa.guest_id AND g.deleted_at IS NULL \
       JOIN invitations i ON i.guest_id = g.id AND i.event_id = sa.event_id \
         AND i.deleted_at IS NULL \
       WHERE sa.event_id = ?1",
      [event_id],
      |row| row.get(0),
    )?;

    let declined_seated: i64 = connection.query_row(
      "SELECT COUNT(*) FROM seat_assignments sa \
       JOIN guests g ON g.id = sa.guest_id AND g.deleted_at IS NULL \
       JOIN invitations i ON i.guest_id = g.id AND i.event_id = sa.event_id \
         AND i.deleted_at IS NULL \
       JOIN nomenclature st ON st.id = i.status_id AND st.code = 'declined' \
       WHERE sa.event_id = ?1",
      [event_id],
      |row| row.get(0),
    )?;

    let unseated: i64 = connection.query_row(
      "SELECT COUNT(*) FROM guests g \
       JOIN invitations i ON i.guest_id = g.id AND i.event_id = ?1 AND i.deleted_at IS NULL \
       JOIN nomenclature st ON st.id = i.status_id \
       WHERE g.deleted_at IS NULL AND st.code <> 'declined' \
         AND NOT EXISTS (SELECT 1 FROM seat_assignments sa \
                         WHERE sa.event_id = ?1 AND sa.guest_id = g.id)",
      [event_id],
      |row| row.get(0),
    )?;

    let free_seats = seats_total - seated;
    let occupancy_percent = if seats_total == 0 {
      0
    } else {
      // Procent rotunjit half-up la unitate.
      (seated * 100 + seats_total / 2) / seats_total
    };
    let missing_seats = std::cmp::max(0, unseated - free_seats);

    Ok(SeatingSummary {
      tables_count,
      seats_total,
      seated,
      unseated,
      free_seats,
      occupancy_percent,
      missing_seats,
      declined_seated,
    })
  }

  fn layout_set_sides(
    &self,
    event_id: i64,
    table_id: i64,
    sides: &[i64],
  ) -> Result<SeatingTable, AppError> {
    let sides = sides.to_vec();
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;
    let table = Self::ensure_table(&tx, event_id, table_id)?;
    let checked = validate_seating_sides_shape(&table.shape, &sides)?;
    Self::ensure_sides_sum(&checked, table.seats)?;

    let encoded = Self::encode_layout(&Some(checked), &None);
    if let Some(text) = &encoded {
      tx.execute(
        "UPDATE seating_tables SET layout = ?1, updated_at = datetime('now') WHERE id = ?2",
        params![text, table_id],
      )?;
    }
    let updated = Self::fetch_table(&tx, table_id)?;
    tx.commit()?;
    Ok(updated)
  }

  fn layout_set_seat_position(
    &self,
    event_id: i64,
    table_id: i64,
    seat_index: i64,
    x: f64,
    y: f64,
  ) -> Result<SeatingTable, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;
    let table = Self::ensure_table(&tx, event_id, table_id)?;
    validate_seat_position(seat_index, table.seats, x, y)?;

    let (sides, positions) = Self::split_layout(&Self::raw_layout(&tx, table_id)?);
    let mut merged: Vec<SeatPosition> = positions.unwrap_or_default();
    let entry = SeatPosition { seat_index, x, y };
    match merged.iter_mut().find(|item| item.seat_index == seat_index) {
      Some(slot) => *slot = entry,
      None => merged.push(entry),
    }

    let encoded = Self::encode_layout(&sides, &Some(merged));
    if let Some(text) = &encoded {
      tx.execute(
        "UPDATE seating_tables SET layout = ?1, updated_at = datetime('now') WHERE id = ?2",
        params![text, table_id],
      )?;
    }
    let updated = Self::fetch_table(&tx, table_id)?;
    tx.commit()?;
    Ok(updated)
  }

  fn layout_reset(&self, event_id: i64, table_id: i64) -> Result<SeatingTable, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;
    Self::ensure_table(&tx, event_id, table_id)?;

    let (sides, _positions) = Self::split_layout(&Self::raw_layout(&tx, table_id)?);
    let encoded = Self::encode_layout(&sides, &None);
    match &encoded {
      Some(text) => {
        tx.execute(
          "UPDATE seating_tables SET layout = ?1, updated_at = datetime('now') WHERE id = ?2",
          params![text, table_id],
        )?;
      }
      None => {
        tx.execute(
          "UPDATE seating_tables SET layout = NULL, updated_at = datetime('now') WHERE id = ?1",
          [table_id],
        )?;
      }
    }
    let updated = Self::fetch_table(&tx, table_id)?;
    tx.commit()?;
    Ok(updated)
  }

  fn set_position(
    &self,
    event_id: i64,
    table_id: i64,
    x: f64,
    y: f64,
    rotation: i64,
  ) -> Result<SeatingTable, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    Self::ensure_event(&tx, event_id)?;
    Self::ensure_table(&tx, event_id, table_id)?;
    validate_table_position(x, y, rotation)?;
    tx.execute(
      "UPDATE seating_tables SET pos_x = ?1, pos_y = ?2, rotation = ?3, \
       updated_at = datetime('now') WHERE id = ?4",
      params![x, y, rotation, table_id],
    )?;
    let updated = Self::fetch_table(&tx, table_id)?;
    tx.commit()?;
    Ok(updated)
  }
}