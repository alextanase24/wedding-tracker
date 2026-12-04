use super::support::*;

use app_lib::db::Db;
use app_lib::error::AppError;
use app_lib::models::{
    Guest, InvitationPatch, NewGuest, NewSeatingTable, SeatChange, SeatRef, SeatingTablePatch,
};
use app_lib::repos::{
    EventRepo, GuestRepo, InvitationRepo, NomenclatureRepo, SeatingRepo, SqliteEventRepo,
    SqliteGuestRepo, SqliteInvitationRepo, SqliteSeatingRepo,
};

/// Repository-ul de așezare peste baza de date dată.
fn seating_repo(db: &Db) -> SqliteSeatingRepo<'_> {
    SqliteSeatingRepo::new(db)
}

/// Masă minimală, rotundă, cu 10 locuri.
fn table(event_id: i64) -> NewSeatingTable {
    NewSeatingTable {
        event_id,
        shape: "round".into(),
        ..Default::default()
    }
}

/// Creează un invitat invitat la eveniment, cu statutul dat.
fn guest(db: &Db, name: &str, event_id: i64, status: &str) -> Guest {
    let created = SqliteGuestRepo::new(db)
        .create(&NewGuest {
            name: Some(name.into()),
            event_ids: vec![event_id],
            ..Default::default()
        })
        .expect("invitat");
    set_status(db, created.id, status);
    created
}

/// Setează statutul primei invitații a invitatului.
fn set_status(db: &Db, guest_id: i64, code: &str) {
    let invitations = SqliteInvitationRepo::new(db);
    let list = invitations.list_for_guest(guest_id).expect("invitații");
    invitations
        .update(
            list[0].id,
            &InvitationPatch {
                status_id: Some(nom_id(db, "invitation_status", code)),
                ..Default::default()
            },
        )
        .expect("statut invitație");
}

/// Numărul de așezări ale invitatului în eveniment.
fn assignments(db: &Db, event_id: i64, guest_id: i64) -> i64 {
    let conn = db.conn().expect("conexiune");
    conn.query_row(
        "SELECT COUNT(*) FROM seat_assignments WHERE event_id = ?1 AND guest_id = ?2",
        [event_id, guest_id],
        |row| row.get(0),
    )
    .expect("așezări")
}

#[test]
fn migration_creates_seating_tables_and_constraints() {
    let db = test_db();
    let conn = db.conn().expect("conexiune");
    let mut statement = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .expect("sqlite_master");
    let tables: Vec<String> = statement
        .query_map([], |row| row.get::<_, String>(0))
        .expect("tabele")
        .map(|row| row.expect("rând"))
        .collect();
    assert!(tables.contains(&"seating_tables".to_string()));
    assert!(tables.contains(&"seat_assignments".to_string()));
    drop(statement);
    drop(conn);

    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let conn = db.conn().expect("conexiune");
    conn.execute(
        "INSERT INTO seating_tables (event_id, name, shape, seats) VALUES (?1, 'X', 'bad', 10)",
        [event],
    )
    .expect_err("forma invalidă trebuie respinsă de CHECK");
    conn.execute(
        "INSERT INTO seating_tables (event_id, name, shape, seats) VALUES (?1, 'X', 'round', 1)",
        [event],
    )
    .expect_err("locurile sub limită trebuie respinse de CHECK");
    conn.execute(
        "INSERT INTO seating_tables (event_id, name, shape, seats) VALUES (?1, 'X', 'round', 21)",
        [event],
    )
    .expect_err("locurile peste limită trebuie respinse de CHECK");
    drop(conn);
}

#[test]
fn create_defaults_and_name_numbering_after_deletions() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);

    let first = repo.create(&table(event)).expect("masa 1");
    assert_eq!(first.name, "Masa 1");
    assert_eq!(first.seats, 10);
    assert_eq!(first.shape, "round");
    assert_eq!(first.seat_gap, 3, "spațiul implicit este 3");

    let second = repo.create(&table(event)).expect("masa 2");
    assert_eq!(second.name, "Masa 2");

    repo.soft_delete(first.id).expect("ștergere masă 1");
    let third = repo.create(&table(event)).expect("masa refolosită");
    assert_eq!(third.name, "Masa 1", "cel mai mic N liber se refolosește");
}

#[test]
fn update_requires_confirm_removal_and_changes_nothing_when_refused() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&table(event)).expect("masă");
    let guest = guest(&db, "Ion", event, "confirmed");
    repo.seating_move(event, guest.id, table.id, 5).expect("așezare");

    let refused = repo.update(
        table.id,
        &SeatingTablePatch {
            seats: Some(4),
            ..Default::default()
        },
    );
    assert!(matches!(refused, Err(AppError::Validation { .. })));
    let after = repo.list(event).expect("listă").remove(0);
    assert_eq!(after.seats, 10, "nimic nu se schimbă la refuz");
    assert_eq!(after.seated_count, 1);

    let confirmed = repo
        .update(
            table.id,
            &SeatingTablePatch {
                seats: Some(4),
                confirm_removal: true,
                ..Default::default()
            },
        )
        .expect("reducere confirmată");
    assert_eq!(confirmed.seats, 4);
    // Așezarea de la locul 5 (peste noile locuri) se elimină în aceeași tranzacție.
    assert_eq!(assignments(&db, event, guest.id), 0);
    let after = repo.list(event).expect("listă").remove(0);
    assert_eq!(after.seated_count, 0);
    assert!(after.seated_count <= after.seats);
}

#[test]
fn move_seats_swaps_and_replaces_occupant() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&table(event)).expect("masă");
    let ion = guest(&db, "Ion", event, "confirmed");
    let ana = guest(&db, "Ana", event, "confirmed");
    let vlad = guest(&db, "Vlad", event, "confirmed");

    // Loc gol: așază.
    let seated = repo.seating_move(event, ion.id, table.id, 0).expect("așezare");
    assert_eq!(seated.changes.len(), 1);
    assert_eq!(seated.changes[0].from, None);

    // Același loc: no-op.
    let noop = repo.seating_move(event, ion.id, table.id, 0).expect("no-op");
    assert!(noop.changes.is_empty());

    // Așază al doilea invitat pe locul 1.
    repo.seating_move(event, ana.id, table.id, 1).expect("așezare");

    // Interschimbare: Ion (locul 0) pe locul 1 al Anei.
    let swap = repo.seating_move(event, ion.id, table.id, 1).expect("swap");
    assert_eq!(swap.changes.len(), 2);
    assert_eq!(swap.changes[0].to, Some(SeatRef { table_id: table.id, seat_index: 1 }));
    assert_eq!(swap.changes[1].guest_id, ana.id);
    assert_eq!(assignments(&db, event, ion.id), 1);
    assert_eq!(assignments(&db, event, ana.id), 1);

    // Invitat neașezat înlocuiește ocupantul.
    let replace = repo.seating_move(event, vlad.id, table.id, 1).expect("înlocuire");
    assert_eq!(replace.changes.len(), 2);
    assert_eq!(assignments(&db, event, vlad.id), 1);
    assert_eq!(assignments(&db, event, ion.id), 0, "Ion a devenit neașezat");
}

#[test]
fn move_rejects_other_event_and_out_of_range_seat() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cununie = event_id(&db, "Cununie");
    let repo = seating_repo(&db);
    let table = repo.create(&table(nunta)).expect("masă");
    let guest = guest(&db, "Ion", nunta, "confirmed");

    assert!(matches!(
        repo.seating_move(cununie, guest.id, table.id, 0),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        repo.seating_move(nunta, guest.id, table.id, 10),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        repo.seating_move(nunta, guest.id, table.id, -1),
        Err(AppError::Validation { .. })
    ));
    assert_eq!(assignments(&db, nunta, guest.id), 0);
}

#[test]
fn first_free_seats_in_order_and_full_table_errors() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo
        .create(&NewSeatingTable {
            event_id: event,
            shape: "square".into(),
            seats: Some(2),
            ..Default::default()
        })
        .expect("masă");
    let ion = guest(&db, "Ion", event, "confirmed");
    let ana = guest(&db, "Ana", event, "confirmed");
    let vlad = guest(&db, "Vlad", event, "confirmed");

    repo.seating_seat_first_free(event, ion.id, table.id).expect("loc 0");
    repo.seating_seat_first_free(event, ana.id, table.id).expect("loc 1");
    assert!(matches!(
        repo.seating_seat_first_free(event, vlad.id, table.id),
        Err(AppError::Validation { .. })
    ));
    let conn = db.conn().expect("conexiune");
    let index: i64 = conn
        .query_row(
            "SELECT seat_index FROM seat_assignments WHERE guest_id = ?1",
            [ion.id],
            |row| row.get(0),
        )
        .expect("loc Ion");
    assert_eq!(index, 0);
}

#[test]
fn seat_group_handles_plus_ones_partial_fit_and_skips_seated() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo
        .create(&NewSeatingTable {
            event_id: event,
            shape: "rectangle".into(),
            seats: Some(3),
            ..Default::default()
        })
        .expect("masă");

    let group = nom_id(&db, "group", "family");
    let main = SqliteGuestRepo::new(&db)
        .create(&NewGuest {
            name: Some("Pop".into()),
            group_id: Some(group),
            event_ids: vec![event],
            ..Default::default()
        })
        .expect("membru");
    set_status(&db, main.id, "confirmed");
    let plus = SqliteGuestRepo::new(&db)
        .create_plus_one(main.id, None)
        .expect("însoțitor");
    let other = guest(&db, "Ionescu", event, "confirmed");
    SqliteGuestRepo::new(&db)
        .update(
            other.id,
            &app_lib::models::GuestPatch {
                group_id: Some(Some(group)),
                ..Default::default()
            },
        )
        .expect("membru 2");

    // 3 locuri, 3 persoane (2 membri + 1 însoțitor) => toate încap.
    let result = repo.seating_seat_group(event, group, table.id).expect("grup");
    assert_eq!(result.seated, 3);
    assert_eq!(result.not_fit, 0);
    assert_eq!(assignments(&db, event, main.id), 1);
    assert_eq!(assignments(&db, event, plus.id), 1);
    assert_eq!(assignments(&db, event, other.id), 1);

    // Membrii deja așezați se sar la a doua rulare.
    let again = repo.seating_seat_group(event, group, table.id).expect("grup din nou");
    assert_eq!(again.seated, 0);
    assert_eq!(again.changes.len(), 0);
}

#[test]
fn seating_reads_groups_from_nomenclature() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&table(event)).expect("masă");
    let nom = app_lib::repos::SqliteNomenclatureRepo::new(&db);
    let group = nom
        .create(&app_lib::models::NewNomenclature {
            kind: "group".into(),
            code: "test_seating".into(),
            label: "Test".into(),
            color: None,
            sort_order: None,
        })
        .expect("grup");
    for (index, name) in ["Unu", "Doi"].iter().enumerate() {
        let created = SqliteGuestRepo::new(&db)
            .create(&NewGuest {
                name: Some((*name).into()),
                group_id: Some(group.id),
                event_ids: vec![event],
                ..Default::default()
            })
            .expect("invitat");
        set_status(&db, created.id, "confirmed");
        repo.seating_move(event, created.id, table.id, index as i64)
            .expect("așezare");
    }

    let listed = repo.list(event).expect("mese");
    let found = listed.iter().find(|row| row.id == table.id).expect("masă");
    assert_eq!(found.groups.len(), 1);
    assert_eq!(found.groups[0].id, group.id);
    assert_eq!(found.groups[0].name, "Test");
    assert_eq!(found.groups[0].count, 2);
    let guests = repo.seating_guests(event).expect("invitați");
    assert!(guests
        .iter()
        .all(|guest| guest.group_id == Some(group.id) && guest.group_name.as_deref() == Some("Test")));

    nom.soft_delete(group.id).expect("ștergere grup");
    let after = repo.list(event).expect("mese după ștergere");
    let found = after.iter().find(|row| row.id == table.id).expect("masă");
    assert!(found.groups.is_empty(), "grupul șters nu mai este numărat");
    let guests = repo.seating_guests(event).expect("invitați după ștergere");
    assert!(guests.iter().all(|guest| guest.group_name.is_none()));
}

#[test]
fn apply_skips_conflicts() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&table(event)).expect("masă");
    let ion = guest(&db, "Ion", event, "confirmed");
    let ana = guest(&db, "Ana", event, "confirmed");
    let vlad = guest(&db, "Vlad", event, "confirmed");
    repo.seating_move(event, ion.id, table.id, 0).expect("așezare Ion");

    let changes = vec![
        // Locul 0 este ocupat: sărit.
        SeatChange {
            guest_id: ana.id,
            from: None,
            to: Some(SeatRef { table_id: table.id, seat_index: 0 }),
        },
        // Locul 2 este liber: aplicat.
        SeatChange {
            guest_id: ana.id,
            from: None,
            to: Some(SeatRef { table_id: table.id, seat_index: 2 }),
        },
        // Locul 10 este peste numărul de locuri: sărit.
        SeatChange {
            guest_id: vlad.id,
            from: None,
            to: Some(SeatRef { table_id: table.id, seat_index: 10 }),
        },
    ];
    let result = repo.seating_apply(event, &changes).expect("apply");
    assert_eq!(result.skipped, 2);
    assert_eq!(result.changes.len(), 1);
    assert_eq!(assignments(&db, event, ana.id), 1);
    assert_eq!(assignments(&db, event, vlad.id), 0);
}

#[test]
fn table_delete_and_restore_round_trip() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&table(event)).expect("masă");
    let ion = guest(&db, "Ion", event, "confirmed");
    repo.seating_move(event, ion.id, table.id, 0).expect("așezare");

    let deleted = repo.soft_delete(table.id).expect("ștergere masă");
    assert_eq!(deleted.changes.len(), 1);
    assert_eq!(assignments(&db, event, ion.id), 0);
    assert!(repo.list(event).expect("listă").is_empty());

    let restored = repo.restore(table.id, &deleted.changes).expect("restaurare");
    assert_eq!(restored.changes.len(), 1);
    assert_eq!(assignments(&db, event, ion.id), 1);
    assert_eq!(repo.list(event).expect("listă").len(), 1);
}

#[test]
fn guest_delete_bulk_delete_and_uninvite_remove_assignments() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cununie = event_id(&db, "Cununie");
    let repo = seating_repo(&db);
    let table = repo.create(&table(nunta)).expect("masă");
    let ion = guest(&db, "Ion", nunta, "confirmed");
    let ana = guest(&db, "Ana", nunta, "confirmed");
    let vlad = guest(&db, "Vlad", nunta, "confirmed");
    repo.seating_move(nunta, ion.id, table.id, 0).expect("Ion");
    repo.seating_move(nunta, ana.id, table.id, 1).expect("Ana");
    repo.seating_move(nunta, vlad.id, table.id, 2).expect("Vlad");

    // Ștergere invitat simplu.
    SqliteGuestRepo::new(&db).soft_delete(ion.id).expect("ștergere Ion");
    assert_eq!(assignments(&db, nunta, ion.id), 0);

    // Ștergere în bloc.
    SqliteGuestRepo::new(&db).bulk_soft_delete(&[ana.id]).expect("ștergere Ana");
    assert_eq!(assignments(&db, nunta, ana.id), 0);

    // Deconectare de la eveniment (un-invite).
    SqliteInvitationRepo::new(&db)
        .set_events(vlad.id, &[cununie])
        .expect("un-invite");
    assert_eq!(assignments(&db, nunta, vlad.id), 0);
}

#[test]
fn stale_invitation_is_not_counted() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&table(event)).expect("masă");
    let ion = guest(&db, "Ion", event, "confirmed");
    repo.seating_move(event, ion.id, table.id, 0).expect("așezare");

    // Invitația devine ștearsă logic, dar așezarea rămâne în DB.
    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "UPDATE invitations SET deleted_at = datetime('now') WHERE guest_id = ?1",
            [ion.id],
        )
        .expect("ștergere logică invitație");
    }
    let listed = repo.list(event).expect("listă").remove(0);
    assert_eq!(listed.seated_count, 0, "așezarea stale nu se numără");
    let summary = repo.seating_summary(event).expect("sumar");
    assert_eq!(summary.seated, 0);
    assert_eq!(summary.declined_seated, 0);
}

#[test]
fn declined_guest_warns_and_is_excluded_from_unseated() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&table(event)).expect("masă");
    let declined = guest(&db, "Refuz", event, "declined");
    let confirmed = guest(&db, "Confirmat", event, "confirmed");
    repo.seating_move(event, declined.id, table.id, 0).expect("așezare refuzat");

    let listed = repo.list(event).expect("listă").remove(0);
    assert_eq!(listed.declined_seated, 1, "avertisment declined_seated");

    let summary = repo.seating_summary(event).expect("sumar");
    assert_eq!(summary.declined_seated, 1);
    assert_eq!(summary.seated, 1);
    assert_eq!(summary.unseated, 1, "refuzatul nu intră la neașezați");
    assert_eq!(assignments(&db, event, confirmed.id), 0);
}

#[test]
fn summary_math_with_rounding() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo
        .create(&NewSeatingTable {
            event_id: event,
            shape: "oval".into(),
            seats: Some(3),
            ..Default::default()
        })
        .expect("masă");
    let ion = guest(&db, "Ion", event, "confirmed");
    let ana = guest(&db, "Ana", event, "confirmed");
    let vlad = guest(&db, "Vlad", event, "confirmed");
    repo.seating_move(event, ion.id, table.id, 0).expect("Ion");

    let summary = repo.seating_summary(event).expect("sumar");
    assert_eq!(summary.tables_count, 1);
    assert_eq!(summary.seats_total, 3);
    assert_eq!(summary.seated, 1);
    assert_eq!(summary.unseated, 2, "Ana și Vlad neașezați");
    assert_eq!(summary.free_seats, 2);
    assert_eq!(summary.occupancy_percent, 33, "rotunjire half-up");
    assert_eq!(summary.missing_seats, 0);
    let _ = (ana.id, vlad.id);
}

#[test]
fn cross_event_isolation_same_guest() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cununie = event_id(&db, "Cununie");
    let repo = seating_repo(&db);
    let table_nunta = repo.create(&table(nunta)).expect("masă nuntă");
    let table_cununie = repo.create(&table(cununie)).expect("masă cununie");
    let ion = guest(&db, "Ion", nunta, "confirmed");
    SqliteInvitationRepo::new(&db)
        .set_events(ion.id, &[nunta, cununie])
        .expect("invitații");

    repo.seating_move(nunta, ion.id, table_nunta.id, 0).expect("nuntă");
    repo.seating_move(cununie, ion.id, table_cununie.id, 5).expect("cununie");
    assert_eq!(assignments(&db, nunta, ion.id), 1);
    assert_eq!(assignments(&db, cununie, ion.id), 1);
    let conn = db.conn().expect("conexiune");
    let index: i64 = conn
        .query_row(
            "SELECT seat_index FROM seat_assignments WHERE event_id = ?1 AND guest_id = ?2",
            [cununie, ion.id],
            |row| row.get(0),
        )
        .expect("loc cununie");
    assert_eq!(index, 5);
}

#[test]
fn event_delete_counts_live_tables_and_purges() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let live = repo.create(&table(event)).expect("masă live");
    let trash = repo.create(&table(event)).expect("masă coș");
    let ion = guest(&db, "Ion", event, "confirmed");
    repo.seating_move(event, ion.id, live.id, 0).expect("așezare");
    repo.soft_delete(trash.id).expect("masă la coș");

    let outcome = SqliteEventRepo::new(&db).soft_delete(event).expect("ștergere eveniment");
    assert_eq!(outcome.tables, 1, "doar masa activă se numără");

    let conn = db.conn().expect("conexiune");
    let remaining: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM seating_tables WHERE event_id = ?1",
            [event],
            |row| row.get(0),
        )
        .expect("mese rămase");
    assert_eq!(remaining, 1, "masa activă rămâne, ștearsă logic");
    let assignments: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM seat_assignments WHERE event_id = ?1",
            [event],
            |row| row.get(0),
        )
        .expect("așezări rămase");
    assert_eq!(assignments, 0, "toate așezările se elimină");
}

#[test]
fn seating_guests_returns_invited_set_with_assignment() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&table(event)).expect("masă");
    let ion = guest(&db, "Ion", event, "confirmed");
    let ana = guest(&db, "Ana", event, "declined");
    repo.seating_move(event, ion.id, table.id, 2).expect("așezare");

    let guests = repo.seating_guests(event).expect("invitați");
    assert_eq!(guests.len(), 2, "exact mulțimea invitaților activi");
    let ion_row = guests.iter().find(|g| g.id == ion.id).expect("Ion");
    assert_eq!(ion_row.status_code, "confirmed");
    let assignment = ion_row.assignment.as_ref().expect("așezare Ion");
    assert_eq!(assignment.table_id, table.id);
    assert_eq!(assignment.table_name, "Masa 1");
    assert_eq!(assignment.seat_index, 2);
    let ana_row = guests.iter().find(|g| g.id == ana.id).expect("Ana");
    assert_eq!(ana_row.status_code, "declined");
    assert!(ana_row.assignment.is_none());
}

/// Masă pătrată cu numărul de locuri dat.
fn square_table(event_id: i64, seats: i64) -> NewSeatingTable {
    NewSeatingTable {
        event_id,
        shape: "square".into(),
        seats: Some(seats),
        ..Default::default()
    }
}

#[test]
fn layout_sides_rejects_bad_sum_length_and_range() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&square_table(event, 10)).expect("masă");

    // Lungime greșită.
    let wrong_len = repo.layout_set_sides(event, table.id, &[3, 2, 3]);
    assert!(matches!(wrong_len, Err(AppError::Validation { .. })));
    // Sumă greșită.
    let wrong_sum = repo.layout_set_sides(event, table.id, &[3, 2, 3, 1]);
    assert!(matches!(wrong_sum, Err(AppError::Validation { .. })));
    // Valoare peste limită.
    let out_of_range = repo.layout_set_sides(event, table.id, &[21, 0, 0, 0]);
    assert!(matches!(out_of_range, Err(AppError::Validation { .. })));
    // Nimic nu se scrie la validare eșuată.
    let after = repo.list(event).expect("listă").remove(0);
    assert!(after.layout.is_none());

    let ok = repo.layout_set_sides(event, table.id, &[3, 2, 3, 2]).expect("părți");
    assert_eq!(ok.layout.as_ref().and_then(|l| l.sides.clone()), Some(vec![3, 2, 3, 2]));
    assert!(ok.layout.as_ref().and_then(|l| l.positions.clone()).is_none());
}

#[test]
fn layout_set_seat_position_checks_bounds_and_merges() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&square_table(event, 10)).expect("masă");

    // Loc inexistent.
    let bad_index = repo.layout_set_seat_position(event, table.id, 10, 50.0, 50.0);
    assert!(matches!(bad_index, Err(AppError::Validation { .. })));
    // Procente în afara intervalului.
    let bad_xy = repo.layout_set_seat_position(event, table.id, 0, 120.0, 50.0);
    assert!(matches!(bad_xy, Err(AppError::Validation { .. })));

    let first = repo.layout_set_seat_position(event, table.id, 0, 10.0, 20.0).expect("poziția 0");
    assert_eq!(first.layout.as_ref().and_then(|l| l.positions.clone()), Some(vec![
        app_lib::models::SeatPosition { seat_index: 0, x: 10.0, y: 20.0 },
    ]));
    let second = repo.layout_set_seat_position(event, table.id, 3, 30.0, 40.0).expect("poziția 3");
    let positions = second.layout.as_ref().and_then(|l| l.positions.clone()).expect("poziții");
    assert_eq!(positions.len(), 2, "pozițiile se cumulează");
}

#[test]
fn layout_reset_keeps_sides_and_clears_positions() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&square_table(event, 10)).expect("masă");
    repo.layout_set_sides(event, table.id, &[3, 2, 3, 2]).expect("părți");
    repo.layout_set_seat_position(event, table.id, 1, 15.0, 25.0).expect("poziție");

    let reset = repo.layout_reset(event, table.id).expect("reset");
    let layout = reset.layout.as_ref().expect("layout");
    assert_eq!(layout.sides, Some(vec![3, 2, 3, 2]), "părțile se păstrează");
    assert!(layout.positions.is_none(), "pozițiile se golesc");
}

#[test]
fn layout_commands_reject_foreign_event_and_missing_table() {
    let db = test_db();
    seed_events(&db);
    let wedding = event_id(&db, "Nuntă");
    let cununie = event_id(&db, "Cununie");
    let repo = seating_repo(&db);
    let table = repo.create(&square_table(wedding, 10)).expect("masă");

    let foreign = repo.layout_set_sides(cununie, table.id, &[3, 2, 3, 2]);
    assert!(matches!(foreign, Err(AppError::Validation { .. })));
    let missing = repo.layout_reset(wedding, 9999);
    assert!(matches!(missing, Err(AppError::NotFound { .. })));
}
#[test]
fn migration_0015_seat_gap_defaults_to_three_for_existing_rows() {
    let dir = std::env::temp_dir().join(format!("wedding-tracker-gap-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("director temporar");
    let path = dir.join("gap.sqlite");
    let _ = std::fs::remove_file(&path);

    // Baza pornește la 0014, cu o masă creată înainte de coloana nouă.
    {
        let mut conn = rusqlite::Connection::open(&path).expect("conexiune");
        let migrations = rusqlite_migration::Migrations::new(vec![
            rusqlite_migration::M::up(include_str!("../../src/migrations/0001_init.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0002_guests.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0003_indexes.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0004_events.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0005_households.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0006_budget.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0007_tasks.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0008_itinerary.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0009_itinerary_day.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0010_gifts.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0011_menu.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0012_seating.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0013_group_nomenclature.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0014_seating_layout.sql")),
        ]);
        migrations.to_latest(&mut conn).expect("migrări până la 0014");
        conn.execute_batch(
            "INSERT INTO events (id, name) VALUES (1, 'Nuntă'); \
             INSERT INTO seating_tables (event_id, name, shape, seats) \
             VALUES (1, 'Masa 1', 'round', 10);",
        )
        .expect("masă veche");
    }

    let db = Db::open(&path).expect("deschidere și migrare 0015");
    let conn = db.conn().expect("conexiune");
    let gap: i64 = conn
        .query_row("SELECT seat_gap FROM seating_tables WHERE id = 1", [], |row| row.get(0))
        .expect("spațiu");
    assert_eq!(gap, 3);
    drop(conn);
    drop(db);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn update_persists_seat_gap_and_rejects_out_of_range() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&table(event)).expect("masă");
    assert_eq!(table.seat_gap, 3);

    let updated = repo
        .update(
            table.id,
            &SeatingTablePatch {
                seat_gap: Some(7),
                ..Default::default()
            },
        )
        .expect("spațiu nou");
    assert_eq!(updated.seat_gap, 7);
    let after = repo.list(event).expect("listă").remove(0);
    assert_eq!(after.seat_gap, 7);

    for value in [11, -1] {
        assert!(
            matches!(
                repo.update(
                    table.id,
                    &SeatingTablePatch {
                        name: Some("Alt nume".into()),
                        seat_gap: Some(value),
                        ..Default::default()
                    },
                ),
                Err(AppError::Validation { .. })
            ),
            "spațiul {value} trebuia respins"
        );
    }
    let after = repo.list(event).expect("listă").remove(0);
    assert_eq!(after.seat_gap, 7, "nimic nu se schimbă la refuz");
    assert_eq!(after.name, "Masa 1", "nici celelalte câmpuri nu se schimbă");
}

#[test]
fn create_assigns_distinct_grid_positions_and_reuses_freed_slot() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);

    let first = repo.create(&table(event)).expect("masa 1");
    let second = repo.create(&table(event)).expect("masa 2");
    let third = repo.create(&table(event)).expect("masa 3");
    assert_eq!((first.pos_x, first.pos_y), (12.5, 12.0));
    assert_eq!((second.pos_x, second.pos_y), (37.5, 12.0));
    assert_eq!((third.pos_x, third.pos_y), (62.5, 12.0));
    assert_eq!(first.rotation, 0);

    repo.soft_delete(second.id).expect("ștergere masă 2");
    let reused = repo.create(&table(event)).expect("masa refolosită");
    assert_eq!((reused.pos_x, reused.pos_y), (37.5, 12.0), "slotul liber se reia");
}

#[test]
fn default_grid_helper_picks_the_first_free_slot() {
    use app_lib::repos::seating::default_table_position;

    assert_eq!(default_table_position(&[]), (12.5, 12.0));
    assert_eq!(default_table_position(&[(12.5, 12.0)]), (37.5, 12.0));
    assert_eq!(
        default_table_position(&[(12.5, 12.0), (37.5, 12.0), (62.5, 12.0), (87.5, 12.0)]),
        (12.5, 32.0),
        "rândul următor când rândul curent e plin"
    );
    assert_eq!(
        default_table_position(&[(12.5, 20.0)]),
        (37.5, 12.0),
        "o poziție liberă apropiată blochează slotul, nu rândul"
    );
}

#[test]
fn set_position_persists_and_returns_updated_table() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&table(event)).expect("masă");

    let updated = repo
        .set_position(event, table.id, 42.5, 66.0, 45)
        .expect("poziție nouă");
    assert_eq!((updated.pos_x, updated.pos_y, updated.rotation), (42.5, 66.0, 45));
    let after = repo.list(event).expect("listă").remove(0);
    assert_eq!((after.pos_x, after.pos_y, after.rotation), (42.5, 66.0, 45));
}

#[test]
fn set_position_rejects_invalid_values_and_changes_nothing() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let table = repo.create(&table(event)).expect("masă");

    for (x, y, rotation) in [(101.0, 10.0, 0), (10.0, -1.0, 0), (10.0, 10.0, 7), (10.0, 10.0, -15)] {
        assert!(
            matches!(
                repo.set_position(event, table.id, x, y, rotation),
                Err(AppError::Validation { .. })
            ),
            "poziția ({x}, {y}, {rotation}) trebuia respinsă"
        );
    }
    let after = repo.list(event).expect("listă").remove(0);
    assert_eq!((after.pos_x, after.pos_y, after.rotation), (12.5, 12.0, 0));
}

#[test]
fn set_position_rejects_foreign_event() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cununie = event_id(&db, "Cununie");
    let repo = seating_repo(&db);
    let table = repo.create(&table(nunta)).expect("masă");

    assert!(matches!(
        repo.set_position(cununie, table.id, 40.0, 40.0, 0),
        Err(AppError::Validation { .. })
    ));
    let after = repo.list(nunta).expect("listă").remove(0);
    assert_eq!((after.pos_x, after.pos_y, after.rotation), (12.5, 12.0, 0));
}

#[test]
fn duplicate_copies_shape_seats_gap_rotation_layout_and_next_name() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    repo.create(&table(event)).expect("masa 1");
    let source = repo.create(&square_table(event, 4)).expect("masa 2");
    repo.update(
        source.id,
        &SeatingTablePatch {
            seat_gap: Some(6),
            ..Default::default()
        },
    )
    .expect("spațiu");
    repo.layout_set_sides(event, source.id, &[1, 1, 1, 1])
        .expect("părți");
    repo.layout_set_seat_position(event, source.id, 0, 20.0, 30.0)
        .expect("poziție loc");
    repo.set_position(event, source.id, 30.0, 30.0, 45)
        .expect("rotație");
    let before = repo.list(event).expect("listă")[1].clone();

    let copy = repo.duplicate(event, source.id, 70.0, 80.0).expect("copie");

    assert_eq!(copy.name, "Masa 3");
    assert_eq!(copy.shape, before.shape);
    assert_eq!(copy.seats, before.seats);
    assert_eq!(copy.seat_gap, 6);
    assert_eq!(copy.rotation, 45);
    assert_eq!((copy.pos_x, copy.pos_y), (70.0, 80.0));
    assert_eq!(copy.sort_order, before.sort_order + 1);
    assert_eq!(copy.layout, before.layout);
    assert_eq!(
        copy.layout.and_then(|layout| layout.positions).map(|p| p[0].x),
        Some(20.0)
    );
}

#[test]
fn duplicate_rejects_invalid_coordinates_and_foreign_event() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cununie = event_id(&db, "Cununie");
    let repo = seating_repo(&db);
    let table = repo.create(&table(nunta)).expect("masă");

    for (x, y) in [(101.0, 10.0), (10.0, -1.0)] {
        assert!(
            matches!(
                repo.duplicate(nunta, table.id, x, y),
                Err(AppError::Validation { .. })
            ),
            "poziția ({x}, {y}) trebuia respinsă"
        );
    }
    assert!(matches!(
        repo.duplicate(cununie, table.id, 40.0, 40.0),
        Err(AppError::Validation { .. })
    ));
    assert_eq!(repo.list(nunta).expect("listă").len(), 1);
}

#[test]
fn duplicate_starts_empty_and_leaves_source_untouched() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let repo = seating_repo(&db);
    let source = repo.create(&table(event)).expect("masă");
    let ana = guest(&db, "Ana", event, "confirmed");
    repo.seating_seat_first_free(event, ana.id, source.id)
        .expect("așezare");
    let before = repo.list(event).expect("listă")[0].clone();
    assert_eq!(before.seated_count, 1);

    let copy = repo.duplicate(event, source.id, 60.0, 60.0).expect("copie");

    assert_eq!(copy.seated_count, 0);
    assert!(copy.sides.is_empty());
    assert!(copy.groups.is_empty());
    let assignments: i64 = {
        let conn = db.conn().expect("conexiune");
        conn.query_row(
            "SELECT COUNT(*) FROM seat_assignments WHERE table_id = ?1",
            [copy.id],
            |row| row.get(0),
        )
        .expect("număr așezări")
    };
    assert_eq!(assignments, 0, "copia nu primește invitați");
    let after = repo.list(event).expect("listă");
    let source_after = after.iter().find(|item| item.id == source.id).expect("sursă");
    assert_eq!(source_after.name, before.name);
    assert_eq!((source_after.pos_x, source_after.pos_y), (before.pos_x, before.pos_y));
    assert_eq!(source_after.seated_count, 1);
}
