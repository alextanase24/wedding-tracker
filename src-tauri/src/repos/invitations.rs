use rusqlite::{params, Connection, OptionalExtension, Row};

use crate::db::Db;
use crate::error::AppError;
use crate::models::{Invitation, InvitationPatch};
use crate::repos::InvitationRepo;
use crate::validation::{validate_date, validate_optional_text, MAX_INVITATION_NOTES_LENGTH};

/// Implementarea SQLite a operațiilor pe invitații.
pub struct SqliteInvitationRepo<'a> {
  db: &'a Db,
}

impl<'a> SqliteInvitationRepo<'a> {
  /// Creează repository-ul peste baza de date dată.
  pub fn new(db: &'a Db) -> Self {
    Self { db }
  }

  /// Transformă un rând SQL în modelul de domeniu.
  fn map_row(row: &Row<'_>) -> rusqlite::Result<Invitation> {
    Ok(Invitation {
      id: row.get(0)?,
      guest_id: row.get(1)?,
      event_id: row.get(2)?,
      status_id: row.get(3)?,
      channel_id: row.get(4)?,
      sent_on: row.get(5)?,
      responded_on: row.get(6)?,
      remind_on: row.get(7)?,
      notes: row.get(8)?,
      deleted_at: row.get(9)?,
    })
  }

  /// Citește o invitație activă după identificator.
  fn fetch(connection: &Connection, id: i64) -> Result<Invitation, AppError> {
    connection
      .query_row(
        "SELECT id, guest_id, event_id, status_id, channel_id, sent_on, responded_on, \
         remind_on, notes, deleted_at FROM invitations WHERE id = ?1 AND deleted_at IS NULL",
        [id],
        Self::map_row,
      )
      .optional()?
      .ok_or_else(|| AppError::not_found("Invitația nu există."))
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

  /// Codul nomenclatorului de status pentru identificatorul dat.
  fn status_code(connection: &Connection, status_id: i64) -> Result<String, AppError> {
    connection
      .query_row(
        "SELECT code FROM nomenclature WHERE id = ?1 AND kind = 'invitation_status' \
         AND deleted_at IS NULL",
        [status_id],
        |row| row.get::<_, String>(0),
      )
      .optional()?
      .ok_or_else(|| AppError::validation("Statutul invitației nu există."))
  }

  /// Azi în format ISO `YYYY-MM-DD`, folosind fusul orar local al mașinii.
  fn today() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
  }

  /// Validează și normalizează o invitație după regulile de status/date.
  /// Întoarce valorile finale pentru `sent_on` și `responded_on`.
  fn apply_status_rules(
    connection: &Connection,
    status_id: i64,
    channel_id: Option<i64>,
    sent_on: Option<String>,
    responded_on: Option<String>,
  ) -> Result<(Option<String>, Option<String>), AppError> {
    if let Some(channel) = channel_id {
      let exists: i64 = connection.query_row(
        "SELECT COUNT(*) FROM nomenclature WHERE id = ?1 AND kind = 'invitation_channel' \
         AND deleted_at IS NULL",
        [channel],
        |row| row.get(0),
      )?;
      if exists == 0 {
        return Err(AppError::validation("Canalul invitației nu există."));
      }
    }

    let sent_on = match sent_on {
      Some(value) if !value.trim().is_empty() => Some(validate_date(&value)?),
      _ => None,
    };
    let responded_on = match responded_on {
      Some(value) if !value.trim().is_empty() => Some(validate_date(&value)?),
      _ => None,
    };

    let code = Self::status_code(connection, status_id)?;
    let today = Self::today();
    let mut sent_on = sent_on;
    let mut responded_on = responded_on;

    // „Trimisă” => data trimiterii = azi dacă lipsește.
    if code == "sent" && sent_on.is_none() {
      sent_on = Some(today.clone());
    }
    // „Confirmată” / „Refuzată” => data răspunsului = azi dacă lipsește.
    if (code == "confirmed" || code == "declined") && responded_on.is_none() {
      responded_on = Some(today.clone());
    }

    // Răspunsul nu poate precede trimiterea.
    if let (Some(sent), Some(responded)) = (&sent_on, &responded_on) {
      if responded < sent {
        return Err(AppError::validation(
          "Data răspunsului nu poate precede data trimiterii.",
        ));
      }
    }

    Ok((sent_on, responded_on))
  }

  /// Modifică parțial o invitație folosind conexiunea dată (pentru a putea fi
  /// apelată în interiorul unei tranzacții).
  fn update_with_conn(
    connection: &Connection,
    id: i64,
    patch: &InvitationPatch,
  ) -> Result<Invitation, AppError> {
    let current = Self::fetch(connection, id)?;

    let status_id = patch.status_id.unwrap_or(current.status_id);
    let channel_id = match patch.channel_id {
      Some(None) => None,
      Some(Some(value)) => Some(value),
      None => current.channel_id,
    };
    let sent_on = match &patch.sent_on {
      Some(None) => None,
      Some(Some(value)) => Some(value.clone()),
      None => current.sent_on,
    };
    let responded_on = match &patch.responded_on {
      Some(None) => None,
      Some(Some(value)) => Some(value.clone()),
      None => current.responded_on,
    };
    let remind_on = match &patch.remind_on {
      Some(None) => None,
      Some(Some(value)) if value.trim().is_empty() => None,
      Some(Some(value)) => Some(validate_date(value)?),
      None => match current.remind_on {
        Some(value) if !value.trim().is_empty() => Some(validate_date(&value)?),
        _ => None,
      },
    };
    let notes = match &patch.notes {
      Some(None) => None,
      Some(Some(value)) => {
        validate_optional_text(Some(value), MAX_INVITATION_NOTES_LENGTH, "Notele invitației")?
      }
      None => current.notes,
    };

    let (sent_on, responded_on) = Self::apply_status_rules(
      connection,
      status_id,
      channel_id,
      sent_on,
      responded_on,
    )?;

    connection.execute(
      "UPDATE invitations SET status_id = ?1, channel_id = ?2, sent_on = ?3, \
       responded_on = ?4, remind_on = ?5, notes = ?6 WHERE id = ?7",
      params![status_id, channel_id, sent_on, responded_on, remind_on, notes, id],
    )?;
    Self::fetch(connection, id)
  }
}

impl InvitationRepo for SqliteInvitationRepo<'_> {
  fn list_for_guest(&self, guest_id: i64) -> Result<Vec<Invitation>, AppError> {
    let connection = self.db.conn()?;
    let mut statement = connection.prepare(
      "SELECT id, guest_id, event_id, status_id, channel_id, sent_on, responded_on, \
       remind_on, notes, deleted_at FROM invitations \
       WHERE guest_id = ?1 AND deleted_at IS NULL ORDER BY event_id",
    )?;
    let rows = statement.query_map([guest_id], Self::map_row)?;
    let mut invitations = Vec::new();
    for row in rows {
      invitations.push(row?);
    }
    Ok(invitations)
  }

  fn set_events(&self, guest_id: i64, event_ids: &[i64]) -> Result<Vec<Invitation>, AppError> {
    {
      let mut connection = self.db.conn()?;
      let tx = connection.transaction()?;
      let guest_exists: i64 = tx.query_row(
        "SELECT COUNT(*) FROM guests WHERE id = ?1 AND deleted_at IS NULL",
        [guest_id],
        |row| row.get(0),
      )?;
      if guest_exists == 0 {
        return Err(AppError::not_found("Invitatul nu există."));
      }

      let event_ids = Self::normalize_event_ids(&tx, event_ids)?;

      // Diferență: păstrăm rândurile existente, ștergem doar evenimentele scoase.
      let existing: Vec<(i64, i64)> = {
        let mut statement = tx.prepare(
          "SELECT id, event_id FROM invitations WHERE guest_id = ?1 AND deleted_at IS NULL",
        )?;
        let rows = statement.query_map([guest_id], |row| Ok((row.get(0)?, row.get(1)?)))?;
        let mut collected = Vec::new();
        for row in rows {
          collected.push(row?);
        }
        collected
      };
      for (invitation_id, event_id) in &existing {
        if !event_ids.contains(event_id) {
          tx.execute(
            "UPDATE invitations SET deleted_at = datetime('now') WHERE id = ?1",
            [invitation_id],
          )?;
          // Așezarea se elimină în aceeași tranzacție cu deconectarea invitației.
          tx.execute(
            "DELETE FROM seat_assignments WHERE event_id = ?1 AND guest_id = ?2",
            params![event_id, guest_id],
          )?;
        }
      }
      let missing: Vec<i64> = event_ids
        .iter()
        .copied()
        .filter(|event_id| !existing.iter().any(|(_, kept)| kept == event_id))
        .collect();
      if !missing.is_empty() {
        let status_id: i64 = tx.query_row(
          "SELECT id FROM nomenclature WHERE kind = 'invitation_status' AND code = 'draft'",
          [],
          |row| row.get(0),
        )?;
        for event_id in &missing {
          tx.execute(
            "INSERT INTO invitations (guest_id, event_id, status_id) VALUES (?1, ?2, ?3)",
            params![guest_id, event_id, status_id],
          )?;
        }
      }
      tx.commit()?;
    }
    self.list_for_guest(guest_id)
  }

  fn update(&self, id: i64, patch: &InvitationPatch) -> Result<Invitation, AppError> {
    let connection = self.db.conn()?;
    Self::update_with_conn(&connection, id, patch)
  }

  fn bulk_update_by_household(
    &self,
    household_id: i64,
    patch: &InvitationPatch,
  ) -> Result<Vec<Invitation>, AppError> {
    let mut connection = self.db.conn()?;
    let tx = connection.transaction()?;
    let household_exists: i64 = tx.query_row(
      "SELECT COUNT(*) FROM households WHERE id = ?1 AND deleted_at IS NULL",
      [household_id],
      |row| row.get(0),
    )?;
    if household_exists == 0 {
      return Err(AppError::not_found("Grupul nu există."));
    }
    let ids: Vec<i64> = {
      let mut statement = tx.prepare(
        "SELECT i.id FROM invitations i \
         JOIN guests g ON g.id = i.guest_id \
         WHERE g.household_id = ?1 AND g.deleted_at IS NULL AND i.deleted_at IS NULL",
      )?;
      let rows = statement.query_map([household_id], |row| row.get::<_, i64>(0))?;
      let mut collected = Vec::new();
      for row in rows {
        collected.push(row?);
      }
      collected
    };
    let mut updated = Vec::new();
    for invitation_id in ids {
      updated.push(Self::update_with_conn(&tx, invitation_id, patch)?);
    }
    tx.commit()?;
    Ok(updated)
  }
}