use super::support::*;

use app_lib::error::AppError;
use app_lib::models::{InvitationPatch, NewEvent, NewGuest, NewHousehold};
use app_lib::repos::{
    EventRepo,
    GuestRepo,
    HouseholdRepo,
    InvitationRepo,
    SqliteEventRepo,
    SqliteGuestRepo,
    SqliteHouseholdRepo,
    SqliteInvitationRepo,
};
use app_lib::validation::validate_date;

#[test]
fn invitation_rejects_soft_deleted_event() {
    let db = test_db();
    seed_events(&db);
    let events = SqliteEventRepo::new(&db);
    let event = events
        .create(&NewEvent {
            name: "Logodnă".into(),
            ..Default::default()
        })
        .expect("creare eveniment");
    events.soft_delete(event.id).expect("ștergere eveniment");

    let guest = SqliteGuestRepo::new(&db)
        .create(&NewGuest {
            name: Some("Ion".into()),
            ..Default::default()
        })
        .expect("invitat");
    let invitations = SqliteInvitationRepo::new(&db);
    assert!(matches!(
        invitations.set_events(guest.id, &[event.id]),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn invitation_set_and_update() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let inv = SqliteInvitationRepo::new(&db);
    let g1 = guests
        .create(&NewGuest {
            name: Some("G1".into()),
            ..Default::default()
        })
        .expect("g1");

    let set = inv
        .set_events(g1.id, &[event_id(&db, "Cununie")])
        .expect("set events");
    assert_eq!(set.len(), 1);
    assert_eq!(set[0].event_id, event_id(&db, "Cununie"));

    let sent = nom_id(&db, "invitation_status", "sent");
    let updated = inv
        .update(
            set[0].id,
            &InvitationPatch {
                status_id: Some(sent),
                ..Default::default()
            },
        )
        .expect("update status");
    // „Trimisă” => sent_on = azi.
    assert!(updated.sent_on.is_some());
}

#[test]
fn invitation_status_date_rules() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let inv = SqliteInvitationRepo::new(&db);
    let guest = guests
        .create(&NewGuest {
            name: Some("Invitat".into()),
            event_ids: vec![event_id(&db, "Nuntă")],
            ..Default::default()
        })
        .expect("invitat");
    let invitation = inv.list_for_guest(guest.id).expect("invitații").remove(0);

    let confirmed = nom_id(&db, "invitation_status", "confirmed");
    let updated = inv
        .update(
            invitation.id,
            &InvitationPatch {
                status_id: Some(confirmed),
                ..Default::default()
            },
        )
        .expect("confirmare");
    // „Confirmată” => responded_on = azi.
    assert!(updated.responded_on.is_some());

    // responded_on < sent_on este respins.
    let sent = nom_id(&db, "invitation_status", "sent");
    let with_sent = inv
        .update(
            invitation.id,
            &InvitationPatch {
                status_id: Some(sent),
                ..Default::default()
            },
        )
        .expect("trimitere");
    let bad = inv.update(
        invitation.id,
        &InvitationPatch {
            responded_on: Some(Some("2000-01-01".into())),
            ..Default::default()
        },
    );
    assert!(matches!(bad, Err(AppError::Validation { .. })));
    assert!(with_sent.sent_on.is_some());
}

#[test]
fn invitation_bulk_by_household() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let households = SqliteHouseholdRepo::new(&db);
    let inv = SqliteInvitationRepo::new(&db);
    let household = households
        .create(&NewHousehold {
            name: "Familia".into(),
        })
        .expect("gospodărie");
    for name in ["A", "B"] {
        let guest = guests
            .create(&NewGuest {
                name: Some(name.into()),
                event_ids: vec![event_id(&db, "Nuntă")],
                ..Default::default()
            })
            .expect("membru");
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "UPDATE guests SET household_id = ?1 WHERE id = ?2",
            [household.id, guest.id],
        )
        .expect("membru în tabela legacy");
    }
    let sent = nom_id(&db, "invitation_status", "sent");
    let updated = inv
        .bulk_update_by_household(
            household.id,
            &InvitationPatch {
                status_id: Some(sent),
                ..Default::default()
            },
        )
        .expect("bulk household");
    assert_eq!(updated.len(), 2);
}

#[test]
fn set_events_rejects_invalid_and_rolls_back() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let inv = SqliteInvitationRepo::new(&db);
    let guest = guests
        .create(&NewGuest {
            name: Some("Cu invitație".into()),
            event_ids: vec![event_id(&db, "Nuntă")],
            ..Default::default()
        })
        .expect("creare");

    // Set nou cu eveniment invalid => eroare, iar setul vechi rămâne intact.
    let before = inv.list_for_guest(guest.id).expect("invitații inițiale");
    assert!(matches!(
        inv.set_events(guest.id, &[event_id(&db, "Cununie"), 9999]),
        Err(AppError::Validation { .. })
    ));
    let after = inv.list_for_guest(guest.id).expect("invitații după eșec");
    assert_eq!(before.len(), after.len());
    assert_eq!(before[0].event_id, after[0].event_id);
}

#[test]
fn status_rule_uses_local_date() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let inv = SqliteInvitationRepo::new(&db);
    let guest = guests
        .create(&NewGuest {
            name: Some("Local".into()),
            event_ids: vec![event_id(&db, "Nuntă")],
            ..Default::default()
        })
        .expect("invitat");
    let invitation = inv.list_for_guest(guest.id).expect("invitații").remove(0);
    let sent = nom_id(&db, "invitation_status", "sent");
    let updated = inv
        .update(
            invitation.id,
            &InvitationPatch {
                status_id: Some(sent),
                ..Default::default()
            },
        )
        .expect("trimitere");
    let local_today = chrono::Local::now().format("%Y-%m-%d").to_string();
    assert_eq!(updated.sent_on.as_deref(), Some(local_today.as_str()));
}

#[test]
fn invitation_notes_limit_and_blank_remind_on_becomes_null() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let inv = SqliteInvitationRepo::new(&db);
    let guest = guests
        .create(&NewGuest {
            name: Some("Note invitație".into()),
            ..Default::default()
        })
        .expect("invitat");
    let invitation = inv.list_for_guest(guest.id).expect("invitații").remove(0);

    let with_notes = inv
        .update(
            invitation.id,
            &InvitationPatch {
                notes: Some(Some("n".repeat(2000))),
                ..Default::default()
            },
        )
        .expect("note la limită");
    assert_eq!(with_notes.notes.as_deref().map(str::len), Some(2000));
    assert!(matches!(
        inv.update(
            invitation.id,
            &InvitationPatch {
                notes: Some(Some("n".repeat(2001))),
                ..Default::default()
            },
        ),
        Err(AppError::Validation { .. })
    ));

    let blank = inv
        .update(
            invitation.id,
            &InvitationPatch {
                remind_on: Some(Some("   ".into())),
                ..Default::default()
            },
        )
        .expect("memento gol");
    assert_eq!(blank.remind_on, None);

    let dated = inv
        .update(
            invitation.id,
            &InvitationPatch {
                remind_on: Some(Some("2028-09-01".into())),
                ..Default::default()
            },
        )
        .expect("memento valid");
    assert_eq!(dated.remind_on.as_deref(), Some("2028-09-01"));

    assert!(matches!(
        inv.update(
            invitation.id,
            &InvitationPatch {
                remind_on: Some(Some("2028-13-01".into())),
                ..Default::default()
            },
        ),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn set_events_diff_keeps_retained_status() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let inv = SqliteInvitationRepo::new(&db);
    let cununie = event_id(&db, "Cununie");
    let nunta = event_id(&db, "Nuntă");
    let guest = guests
        .create(&NewGuest {
            name: Some("Păstrează".into()),
            event_ids: vec![cununie, nunta],
            ..Default::default()
        })
        .expect("invitat");
    let before = inv.list_for_guest(guest.id).expect("invitații inițiale");
    let cununie_row = before
        .iter()
        .find(|row| row.event_id == cununie)
        .expect("rând Cununie")
        .clone();
    let nunta_row = before
        .iter()
        .find(|row| row.event_id == nunta)
        .expect("rând Nuntă")
        .clone();

    let sent = nom_id(&db, "invitation_status", "sent");
    let channel = nom_id(&db, "invitation_channel", "printed");
    let updated = inv
        .update(
            cununie_row.id,
            &InvitationPatch {
                status_id: Some(sent),
                channel_id: Some(Some(channel)),
                notes: Some(Some("notă".into())),
                ..Default::default()
            },
        )
        .expect("trimitere");

    let logodna = SqliteEventRepo::new(&db)
        .create(&NewEvent {
            name: "Logodnă".into(),
            ..Default::default()
        })
        .expect("eveniment nou")
        .id;
    let after = inv
        .set_events(guest.id, &[cununie, nunta, logodna])
        .expect("set extins");
    assert_eq!(after.len(), 3, "fără rânduri duplicate");

    let cununie_after = after
        .iter()
        .find(|row| row.event_id == cununie)
        .expect("rând Cununie păstrat");
    assert_eq!(cununie_after.id, updated.id, "rândul păstrat nu se recreează");
    assert_eq!(cununie_after.status_id, sent);
    assert_eq!(cununie_after.sent_on, updated.sent_on);
    assert_eq!(cununie_after.responded_on, updated.responded_on);
    assert_eq!(cununie_after.channel_id, Some(channel));
    assert_eq!(cununie_after.notes.as_deref(), Some("notă"));

    let nunta_after = after
        .iter()
        .find(|row| row.event_id == nunta)
        .expect("rând Nuntă neatins");
    assert_eq!(nunta_after.id, nunta_row.id);
    assert_eq!(nunta_after.status_id, nunta_row.status_id);

    let logodna_after = after
        .iter()
        .find(|row| row.event_id == logodna)
        .expect("rând Logodnă");
    assert_eq!(
        logodna_after.status_id,
        nom_id(&db, "invitation_status", "draft")
    );
}

#[test]
fn validate_date_month_and_leap_edges() {
    for valid in ["2028-02-29", "2000-02-29", "2028-12-31", "2028-04-30"] {
        assert!(validate_date(valid).is_ok(), "data {valid} trebuia acceptată");
    }
    for invalid in [
        "2027-02-29",
        "1900-02-29",
        "2028-13-01",
        "2028-00-10",
        "2028-04-31",
        "2028-01-00",
        "29.02.2028",
    ] {
        assert!(
            matches!(validate_date(invalid), Err(AppError::Validation { .. })),
            "data {invalid} trebuia respinsă"
        );
    }
}
