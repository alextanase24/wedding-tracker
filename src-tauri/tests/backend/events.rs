use super::support::*;

use app_lib::error::AppError;
use app_lib::models::{EventPatch, GuestPatch, InvitationPatch, NewEvent, NewGuest, NewHousehold};
use app_lib::repos::{
    EventRepo,
    GuestRepo,
    HouseholdRepo,
    InvitationRepo,
    ItineraryRepo,
    SqliteEventRepo,
    SqliteGuestRepo,
    SqliteHouseholdRepo,
    SqliteInvitationRepo,
};

#[test]
fn events_can_be_updated() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteEventRepo::new(&db);
    let event = repo.list().expect("listă").remove(0);

    let updated = repo
        .update(
            event.id,
            &EventPatch {
                name: None,
                date: Some(Some("2027-09-25".into())),
                location: Some(Some("Cluj-Napoca".into())),
                is_estimated: Some(false),
            },
        )
        .expect("actualizare eveniment");
    assert_eq!(updated.date.as_deref(), Some("2027-09-25"));
    assert_eq!(updated.location.as_deref(), Some("Cluj-Napoca"));
    assert!(!updated.is_estimated);
    assert_eq!(repo.list().expect("listă").len(), 2);

    assert!(matches!(
        repo.update(
            999,
            &EventPatch {
                name: None,
                date: None,
                location: None,
                is_estimated: None,
            },
        ),
        Err(AppError::NotFound { .. })
    ));
    assert!(matches!(
        repo.update(
            event.id,
            &EventPatch {
                name: None,
                date: Some(Some("25.09.2027".into())),
                location: None,
                is_estimated: None,
            },
        ),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn events_create_validates_name_and_roundtrips() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteEventRepo::new(&db);
    let long_name: String = "x".repeat(81);

    let created = repo
        .create(&NewEvent {
            name: "  Logodnă  ".into(),
            date: Some("2027-05-01".into()),
            location: Some("  Iași ".into()),
            is_estimated: true,
        })
        .expect("creare eveniment");
    assert_eq!(created.name, "Logodnă");
    assert_eq!(created.date.as_deref(), Some("2027-05-01"));
    assert_eq!(created.location.as_deref(), Some("Iași"));
    assert!(created.is_estimated);

    for name in ["", "   ", "Cununie", " Logodnă ", long_name.as_str()] {
        assert!(
            matches!(
                repo.create(&NewEvent {
                    name: name.into(),
                    ..Default::default()
                }),
                Err(AppError::Validation { .. })
            ),
            "numele {name:?} trebuia respins"
        );
    }

    assert!(matches!(
        repo.create(&NewEvent {
            name: "Alt eveniment".into(),
            date: Some("01.05.2027".into()),
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));

    let undated = repo
        .create(&NewEvent {
            name: "Fără dată".into(),
            is_estimated: false,
            ..Default::default()
        })
        .expect("creare fără dată");
    assert!(undated.is_estimated);
}

#[test]
fn events_update_renames_and_rejects_duplicates() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteEventRepo::new(&db);
    let event = repo.list().expect("listă evenimente").remove(0);
    let long_name: String = "y".repeat(81);

    let renamed = repo
        .update(
            event.id,
            &EventPatch {
                name: Some("  Cununie civilă ".into()),
                ..Default::default()
            },
        )
        .expect("redenumire");
    assert_eq!(renamed.name, "Cununie civilă");

    for name in ["Nuntă", "  ", long_name.as_str()] {
        assert!(
            matches!(
                repo.update(
                    event.id,
                    &EventPatch {
                        name: Some(name.into()),
                        ..Default::default()
                    },
                ),
                Err(AppError::Validation { .. })
            ),
            "numele {name:?} trebuia respins"
        );
    }

    let untouched = repo
        .update(event.id, &EventPatch::default())
        .expect("fără modificări");
    assert_eq!(untouched.name, "Cununie civilă");
}

#[test]
fn events_delete_unlinks_live_invitations() {
    let db = test_db();
    let repo = SqliteEventRepo::new(&db);
    let event = repo
        .create(&NewEvent {
            name: "Logodnă".into(),
            ..Default::default()
        })
        .expect("creare eveniment");
    let guests = SqliteGuestRepo::new(&db);
    let first = guests
        .create(&NewGuest {
            name: Some("Ion".into()),
            event_ids: vec![event.id],
            ..Default::default()
        })
        .expect("invitat");
    let second = guests
        .create(&NewGuest {
            name: Some("Ana".into()),
            event_ids: vec![event.id],
            ..Default::default()
        })
        .expect("invitat");

    assert_eq!(repo.usage_count(event.id).expect("număr invitații"), 2);

    // Invitația ștearsă logic înainte de ștergerea evenimentului este eliminată definitiv.
    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "UPDATE invitations SET deleted_at = '2000-01-01 00:00:00' WHERE guest_id = ?1",
            [first.id],
        )
        .expect("ștergere logică invitație");
    }

    // Se deconectează doar legătura activă; numărul returnat este cel al legăturilor active.
    assert_eq!(repo.soft_delete(event.id).expect("ștergere").unlinked, 1);

    {
        let conn = db.conn().expect("conexiune");
        let live: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM invitations WHERE event_id = ?1 AND deleted_at IS NULL",
                [event.id],
                |row| row.get(0),
            )
            .expect("invitații active");
        assert_eq!(live, 0, "invitația activă trebuie deconectată");

        let remaining: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM invitations WHERE event_id = ?1",
                [event.id],
                |row| row.get(0),
            )
            .expect("invitații rămase");
        assert_eq!(remaining, 0, "invitațiile evenimentului șters se elimină definitiv");

        let kept_guests: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM guests WHERE id IN (?1, ?2) AND deleted_at IS NULL",
                [first.id, second.id],
                |row| row.get(0),
            )
            .expect("invitați");
        assert_eq!(kept_guests, 2, "invitații înșiși nu se șterg");
    }

    // Un eveniment deja șters nu mai există pentru nicio operație.
    assert!(matches!(
        repo.update(event.id, &EventPatch::default()),
        Err(AppError::NotFound { .. })
    ));
    assert!(matches!(
        repo.soft_delete(event.id),
        Err(AppError::NotFound { .. })
    ));
}

#[test]
fn events_delete_never_blocks_on_other_tables() {
    let db = test_db();
    {
        let conn = db.conn().expect("conexiune");
        conn.execute_batch("CREATE TABLE test_event_refs (event_id INTEGER NOT NULL)")
            .expect("tabel de referință");
    }
    let repo = SqliteEventRepo::new(&db);
    let event = repo
        .create(&NewEvent {
            name: "Logodnă".into(),
            ..Default::default()
        })
        .expect("creare eveniment");

    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "INSERT INTO test_event_refs (event_id) VALUES (?1)",
            [event.id],
        )
        .expect("referință inserată");
    }

    // `in_use` nu mai există pentru evenimente: referințele altor tabele nu blochează.
    assert_eq!(repo.soft_delete(event.id).expect("ștergere permisă").unlinked, 0);
}

#[test]
fn events_delete_removes_only_trash_invitations() {
    let db = test_db();
    let repo = SqliteEventRepo::new(&db);
    let event = repo
        .create(&NewEvent {
            name: "Logodnă".into(),
            ..Default::default()
        })
        .expect("creare eveniment");
    let guests = SqliteGuestRepo::new(&db);
    for name in ["Ion", "Ana", "Vlad"] {
        guests
            .create(&NewGuest {
                name: Some(name.into()),
                event_ids: vec![event.id],
                ..Default::default()
            })
            .expect("invitat");
    }

    // Toate cele trei invitații sunt deja în coș.
    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "UPDATE invitations SET deleted_at = datetime('now') WHERE event_id = ?1",
            [event.id],
        )
        .expect("ștergere logică invitații");
    }

    assert_eq!(repo.usage_count(event.id).expect("număr invitații"), 0);
    assert_eq!(repo.soft_delete(event.id).expect("ștergere").unlinked, 0);

    let conn = db.conn().expect("conexiune");
    let remaining: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM invitations WHERE event_id = ?1",
            [event.id],
            |row| row.get(0),
        )
        .expect("invitații rămase");
    assert_eq!(remaining, 0, "rândurile din coș se elimină definitiv");
}

#[test]
fn events_delete_counts_live_and_removes_trash() {
    let db = test_db();
    let repo = SqliteEventRepo::new(&db);
    let event = repo
        .create(&NewEvent {
            name: "Logodnă".into(),
            ..Default::default()
        })
        .expect("creare eveniment");
    let guests = SqliteGuestRepo::new(&db);
    let mut guest_ids = Vec::new();
    for name in ["Ion", "Ana", "Vlad"] {
        guest_ids.push(
            guests
                .create(&NewGuest {
                    name: Some(name.into()),
                    event_ids: vec![event.id],
                    ..Default::default()
                })
                .expect("invitat")
                .id,
        );
    }

    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "UPDATE invitations SET deleted_at = datetime('now') WHERE guest_id = ?1",
            [guest_ids[0]],
        )
        .expect("ștergere logică invitație");
    }

    // N numără doar invitațiile active, iar rândul din coș dispare.
    assert_eq!(repo.soft_delete(event.id).expect("ștergere").unlinked, 2);

    let conn = db.conn().expect("conexiune");
    let remaining: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM invitations WHERE event_id = ?1",
            [event.id],
            |row| row.get(0),
        )
        .expect("invitații rămase");
    assert_eq!(remaining, 0);
}

#[test]
fn household_list_counts_and_delete_unassigns() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteHouseholdRepo::new(&db);
    let guest_repo = SqliteGuestRepo::new(&db);
    let household = repo
        .create(&NewHousehold {
            name: "Familia Pop".into(),
        })
        .expect("creare gospodărie");
    assert_eq!(household.member_count, 0);

    let member = guest_repo
        .create(&NewGuest {
            name: Some("Pop".into()),
            ..Default::default()
        })
        .expect("membru");
    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "UPDATE guests SET household_id = ?1 WHERE id = ?2",
            [household.id, member.id],
        )
        .expect("membru în tabela legacy");
    }

    let listed = repo.list().expect("listă");
    let found = listed.iter().find(|h| h.id == household.id).expect("gospodărie");
    assert_eq!(found.member_count, 1);

    repo.delete(household.id).expect("ștergere gospodărie");
    let conn = db.conn().expect("conexiune");
    let member_after: Option<i64> = conn
        .query_row(
            "SELECT household_id FROM guests WHERE id = ?1",
            [member.id],
            |row| row.get(0),
        )
        .expect("membru după ștergere");
    assert_eq!(member_after, None);
    drop(conn);
    assert!(repo.list().expect("listă").iter().all(|h| h.id != household.id));
}

#[test]
fn events_delete_rolls_back_when_event_update_fails() {
    let db = test_db();
    let repo = SqliteEventRepo::new(&db);
    let event = repo
        .create(&NewEvent {
            name: "Logodnă".into(),
            ..Default::default()
        })
        .expect("creare eveniment");
    let guests = SqliteGuestRepo::new(&db);
    let guest = guests
        .create(&NewGuest {
            name: Some("Ion".into()),
            event_ids: vec![event.id],
            ..Default::default()
        })
        .expect("invitat");

    // Forțăm eșecul celei de-a doua instrucțiuni, după deconectarea invitațiilor.
    {
        let conn = db.conn().expect("conexiune");
        conn.execute_batch(
            "CREATE TRIGGER block_event_delete BEFORE UPDATE OF deleted_at ON events \
             BEGIN SELECT RAISE(ABORT, 'blocat'); END;",
        )
        .expect("trigger de blocare");
    }

    assert!(matches!(
        repo.soft_delete(event.id),
        Err(AppError::Database { .. })
    ));
    let still_listed = repo
        .list()
        .expect("listă")
        .into_iter()
        .any(|value| value.id == event.id);
    assert!(still_listed, "evenimentul nu trebuie șters după rollback");

    let conn = db.conn().expect("conexiune");
    let live: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM invitations WHERE guest_id = ?1 AND deleted_at IS NULL",
            [guest.id],
            |row| row.get(0),
        )
        .expect("invitații active");
    assert_eq!(live, 1, "deconectarea invitației trebuie anulată la rollback");
}

#[test]
fn household_name_limits_and_blank_are_rejected() {
    let db = test_db();
    let repo = SqliteHouseholdRepo::new(&db);

    let created = repo
        .create(&NewHousehold {
            name: format!("  {}  ", "g".repeat(120)),
        })
        .expect("nume la limită");
    assert_eq!(created.name.chars().count(), 120);

    assert!(matches!(
        repo.create(&NewHousehold {
            name: "g".repeat(121),
        }),
        Err(AppError::Validation { .. })
    ));
    for name in ["", "   "] {
        assert!(
            matches!(
                repo.create(&NewHousehold { name: name.into() }),
                Err(AppError::Validation { .. })
            ),
            "numele {name:?} trebuia respins la creare"
        );
        assert!(
            matches!(repo.rename(created.id, name), Err(AppError::Validation { .. })),
            "numele {name:?} trebuia respins la redenumire"
        );
    }
    assert!(matches!(
        repo.rename(created.id, &"g".repeat(121)),
        Err(AppError::Validation { .. })
    ));
    assert_eq!(repo.rename(created.id, "  Grup  ").expect("redenumire").name, "Grup");
}

#[test]
fn event_location_limit_and_blank_normalization() {
    let db = test_db();
    let repo = SqliteEventRepo::new(&db);

    let created = repo
        .create(&NewEvent {
            name: "Logodnă".into(),
            location: Some("l".repeat(200)),
            ..Default::default()
        })
        .expect("locație la limită");
    assert_eq!(created.location.as_deref().map(str::len), Some(200));

    assert!(matches!(
        repo.create(&NewEvent {
            name: "Altă logodnă".into(),
            location: Some("l".repeat(201)),
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        repo.update(
            created.id,
            &EventPatch {
                location: Some(Some("l".repeat(201))),
                ..Default::default()
            },
        ),
        Err(AppError::Validation { .. })
    ));
    let blank = repo
        .update(
            created.id,
            &EventPatch {
                location: Some(Some("   ".into())),
                ..Default::default()
            },
        )
        .expect("locație goală");
    assert_eq!(blank.location, None);
}

#[test]
fn update_conflicts_return_validation_not_database_error() {
    let db = test_db();
    seed_events(&db);
    let events = SqliteEventRepo::new(&db);
    let cununie = events
        .list()
        .expect("listă evenimente")
        .into_iter()
        .find(|event| event.name == "Cununie")
        .expect("eveniment Cununie");
    let conflict = events.update(
        cununie.id,
        &EventPatch {
            name: Some("Nuntă".into()),
            ..Default::default()
        },
    );
    assert!(
        matches!(conflict, Err(AppError::Validation { .. })),
        "conflictul de nume trebuie să fie validare, rezultat: {conflict:?}"
    );
    let unchanged = events
        .list()
        .expect("listă")
        .into_iter()
        .find(|event| event.id == cununie.id)
        .expect("eveniment păstrat");
    assert_eq!(unchanged.name, "Cununie", "numele rămâne neatins");

    let guests = SqliteGuestRepo::new(&db);
    let guest = guests
        .create(&NewGuest {
            name: Some("Fără casă".into()),
            ..Default::default()
        })
        .expect("invitat");
    let bad = guests.update(
        guest.id,
        &GuestPatch {
            group_id: Some(Some(9999)),
            ..Default::default()
        },
    );
    assert!(
        matches!(bad, Err(AppError::Validation { .. })),
        "referința invalidă trebuie să fie validare, rezultat: {bad:?}"
    );
    assert_eq!(
        guests.get(guest.id).expect("invitat").group_id,
        None,
        "nimic nu se scrie la eșec"
    );
}

#[test]
fn bulk_update_by_household_rejects_missing_household() {
    let db = test_db();
    seed_events(&db);
    let households = SqliteHouseholdRepo::new(&db);
    let inv = SqliteInvitationRepo::new(&db);
    let household = households
        .create(&NewHousehold {
            name: "Familia".into(),
        })
        .expect("grup");
    let sent = nom_id(&db, "invitation_status", "sent");
    let patch = InvitationPatch {
        status_id: Some(sent),
        ..Default::default()
    };

    assert!(matches!(
        inv.bulk_update_by_household(household.id + 100, &patch),
        Err(AppError::NotFound { .. })
    ));

    households.delete(household.id).expect("ștergere grup");
    assert!(matches!(
        inv.bulk_update_by_household(household.id, &patch),
        Err(AppError::NotFound { .. })
    ));
}

#[test]
fn household_create_and_rename_reject_duplicate_active_names() {
    let db = test_db();
    let repo = SqliteHouseholdRepo::new(&db);
    repo.create(&NewHousehold {
        name: "Familia Pop".into(),
    })
    .expect("prima gospodărie");

    // Duplicatul la creare este respins ca validare, nu ca eroare de bază de date.
    let duplicate = repo.create(&NewHousehold {
        name: "Familia Pop".into(),
    });
    assert!(
        matches!(duplicate, Err(AppError::Validation { .. })),
        "duplicatul la creare trebuie să fie validare, rezultat: {duplicate:?}"
    );

    // Redenumirea peste un nume activ existent este respinsă ca validare.
    let second = repo
        .create(&NewHousehold {
            name: "Familia Ionescu".into(),
        })
        .expect("a doua gospodărie");
    let conflict = repo.rename(second.id, "Familia Pop");
    assert!(
        matches!(conflict, Err(AppError::Validation { .. })),
        "conflictul la redenumire trebuie să fie validare, rezultat: {conflict:?}"
    );
    assert_eq!(
        repo.rename(second.id, "Familia Ionescu")
            .expect("redenumire fără schimbare")
            .name,
        "Familia Ionescu",
        "numele rămâne neatins după conflict"
    );
}

#[test]
fn household_name_of_soft_deleted_is_reusable() {
    let db = test_db();
    let repo = SqliteHouseholdRepo::new(&db);
    let first = repo
        .create(&NewHousehold {
            name: "Familia Pop".into(),
        })
        .expect("gospodărie");
    repo.delete(first.id).expect("ștergere logică");

    let reused = repo
        .create(&NewHousehold {
            name: "Familia Pop".into(),
        })
        .expect("refolosirea numelui după ștergere logică");
    assert_ne!(reused.id, first.id);
    assert_eq!(reused.name, "Familia Pop");
}

#[test]
fn event_delete_removes_live_itinerary_and_purges_trash() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cununie = event_id(&db, "Cununie");
    let repo = itinerary_repo(&db);
    repo.create(&new_item(nunta, "Unu", None)).expect("unu");
    repo.create(&new_item(nunta, "Doi", None)).expect("doi");
    let trashed = repo.create(&new_item(nunta, "Trei", None)).expect("trei");
    repo.soft_delete(trashed.id).expect("ștergere punct");
    let kept = repo.create(&new_item(cununie, "Alt eveniment", None)).expect("alt");

    let outcome = SqliteEventRepo::new(&db)
        .soft_delete(nunta)
        .expect("ștergere eveniment");
    assert_eq!(outcome.itinerary_items, 2, "doar punctele active se numără");
    assert_eq!(outcome.unlinked, 0);

    let conn = db.conn().expect("conexiune");
    let remaining: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM itinerary_items WHERE event_id = ?1",
            [nunta],
            |row| row.get(0),
        )
        .expect("puncte rămase");
    assert_eq!(remaining, 2, "punctele active rămân, șterse logic");
    let live: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM itinerary_items WHERE event_id = ?1 AND deleted_at IS NULL",
            [nunta],
            |row| row.get(0),
        )
        .expect("puncte active");
    assert_eq!(live, 0);
    let trashed_kept: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM itinerary_items WHERE id = ?1",
            [trashed.id],
            |row| row.get(0),
        )
        .expect("punct din coș");
    assert_eq!(trashed_kept, 0, "punctele deja din coș dispar definitiv");
    drop(conn);

    assert_eq!(item_ids(&repo.list(cununie).expect("listă")), vec![kept.id]);
    assert!(
        repo.list(nunta).expect("listă eveniment șters").is_empty(),
        "punctele evenimentului șters nu mai sunt active"
    );
}
