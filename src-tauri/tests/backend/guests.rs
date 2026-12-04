use super::support::*;

use app_lib::error::AppError;
use app_lib::models::{GuestFilter, GuestPatch, NewEvent, NewGuest, NewNomenclature};
use app_lib::repos::{
    EventRepo,
    GuestRepo,
    InvitationRepo,
    NomenclatureRepo,
    SqliteEventRepo,
    SqliteGuestRepo,
    SqliteInvitationRepo,
    SqliteNomenclatureRepo,
};
use app_lib::validation::MAX_GUEST_EMAIL_LENGTH;

#[test]
fn soft_delete_hides_row_but_keeps_it() {
    let db = test_db();
    let repo = SqliteNomenclatureRepo::new(&db);
    let created = repo
        .create(&NewNomenclature {
            kind: "task_category".into(),
            code: "custom".into(),
            label: "Personalizat".into(),
            color: None,
            sort_order: Some(99),
        })
        .expect("creare");

    repo.soft_delete(created.id).expect("ștergere logică");

    let visible = repo.list(Some("task_category")).expect("listă");
    assert!(!visible.iter().any(|row| row.id == created.id));

    // Guardul se eliberează înainte de apelul care re-capturesază conexiunea.
    let deleted_at = {
      let conn = db.conn().expect("conexiune");
      conn.query_row(
        "SELECT deleted_at FROM nomenclature WHERE id = ?1",
        [created.id],
        |row| row.get::<_, Option<String>>(0),
      )
      .expect("rând păstrat")
    };
    assert!(deleted_at.is_some());
    assert!(matches!(
        repo.soft_delete(created.id),
        Err(AppError::NotFound { .. })
    ));
}

#[test]
fn guest_rejects_soft_deleted_event() {
    let db = test_db();
    let events = SqliteEventRepo::new(&db);
    let event = events
        .create(&NewEvent {
            name: "Logodnă".into(),
            ..Default::default()
        })
        .expect("creare eveniment");
    events.soft_delete(event.id).expect("ștergere eveniment");

    let guests = SqliteGuestRepo::new(&db);
    assert!(matches!(
        guests.create(&NewGuest {
            name: Some("Ion".into()),
            event_ids: vec![event.id],
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn guest_crud_soft_delete_restore() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteGuestRepo::new(&db);
    let created = repo
        .create(&NewGuest {
            name: Some("Ion Pop".into()),
            phone: Some("0722 123 456".into()),
            email: Some("ion@example.com".into()),
            guest_type_id: Some(nom_id(&db, "guest_type", "family")),
            side_id: Some(nom_id(&db, "side", "mire")),
            group_id: None,
            age_category: None,
            dietary_notes: None,
            notes: None,
            event_ids: vec![],
        })
        .expect("creare");
    assert_eq!(created.display_name, "Ion Pop");
    // Implicit invitat doar la „Nuntă”.
    let invitations = SqliteInvitationRepo::new(&db)
        .list_for_guest(created.id)
        .expect("invitații");
    assert_eq!(invitations.len(), 1);
    assert_eq!(invitations[0].event_id, event_id(&db, "Nuntă"));

    let fetched = repo.get(created.id).expect("get");
    assert_eq!(fetched.name.as_deref(), Some("Ion Pop"));

    repo.soft_delete(created.id).expect("ștergere");
    assert!(matches!(repo.get(created.id), Err(AppError::NotFound { .. })));
    repo.restore(created.id).expect("restaurare");
    assert_eq!(repo.get(created.id).expect("get după restore").id, created.id);
}

#[test]
fn guest_group_comes_from_nomenclature() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteGuestRepo::new(&db);
    let group = nom_id(&db, "group", "family");
    let created = repo
        .create(&NewGuest {
            name: Some("Ion".into()),
            group_id: Some(group),
            ..Default::default()
        })
        .expect("creare");
    assert_eq!(created.group_id, Some(group));
    assert_eq!(created.group_name.as_deref(), Some("Familie"));

    let listed = repo
        .list(&GuestFilter {
            group_id: Some(group),
            ..Default::default()
        })
        .expect("listă");
    assert_eq!(listed.len(), 1);

    let updated = repo
        .update(
            created.id,
            &GuestPatch {
                group_id: Some(None),
                ..Default::default()
            },
        )
        .expect("actualizare");
    assert_eq!(updated.group_id, None);
    assert_eq!(updated.group_name, None);
}

#[test]
fn guest_group_rejects_wrong_kind_and_unknown() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteGuestRepo::new(&db);
    let wrong_kind = nom_id(&db, "guest_type", "family");
    assert!(matches!(
        repo.create(&NewGuest {
            name: Some("Ion".into()),
            group_id: Some(wrong_kind),
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        repo.create(&NewGuest {
            name: Some("Ion".into()),
            group_id: Some(9999),
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));

    let guest = repo
        .create(&NewGuest {
            name: Some("Ana".into()),
            ..Default::default()
        })
        .expect("creare");
    assert!(matches!(
        repo.update(
            guest.id,
            &GuestPatch {
                group_id: Some(Some(wrong_kind)),
                ..Default::default()
            },
        ),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn group_delete_clears_guests_group() {
    let db = test_db();
    seed_events(&db);
    let nom = SqliteNomenclatureRepo::new(&db);
    let group = nom
        .create(&NewNomenclature {
            kind: "group".into(),
            code: "stergere".into(),
            label: "De șters".into(),
            color: None,
            sort_order: None,
        })
        .expect("grup");
    let guests = SqliteGuestRepo::new(&db);
    let guest = guests
        .create(&NewGuest {
            name: Some("Ion".into()),
            group_id: Some(group.id),
            ..Default::default()
        })
        .expect("invitat");

    nom.soft_delete(group.id).expect("ștergere grup");

    let after = guests.get(guest.id).expect("invitat după ștergere");
    assert_eq!(after.group_id, None);
    assert_eq!(guests.list(&GuestFilter::default()).expect("listă").len(), 1);
}

#[test]
fn guest_plus_one_unique_index_after_soft_delete() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteGuestRepo::new(&db);
    let main = repo
        .create(&NewGuest {
            name: Some("Maria Ionescu".into()),
            event_ids: vec![],
            ..Default::default()
        })
        .expect("creare principal");

    let plus = repo
        .create_plus_one(main.id, None)
        .expect("creare însoțitor");
    assert_eq!(plus.display_name, "Însoțitor Maria Ionescu");
    assert_eq!(plus.side_id, main.side_id);
    assert_eq!(plus.guest_type_id, main.guest_type_id);

    // Al doilea însoțitor activ este respins de indexul unic parțial.
    assert!(matches!(
        repo.create_plus_one(main.id, Some("Altcineva".into())),
        Err(AppError::Validation { .. })
    ));

    // După ștergerea logică a însoțitorului, slotul se eliberează.
    repo.soft_delete(plus.id).expect("ștergere însoțitor");
    let plus2 = repo
        .create_plus_one(main.id, Some("Nou".into()))
        .expect("nou însoțitor după ștergere");
    assert!(plus2.id != plus.id);

    // Slotul este din nou ocupat, deci al treilea este respins.
    assert!(matches!(
        repo.create_plus_one(main.id, None),
        Err(AppError::Validation { .. })
    ));
    // Ștergem însoțitorul activ și restaurăm pe cel original.
    repo.soft_delete(plus2.id).expect("ștergere plus2");
    repo.restore(plus.id).expect("restaurare însoțitor");
    assert!(repo.get(plus.id).is_ok());
}

#[test]
fn plus_one_shares_events_and_cascades() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteGuestRepo::new(&db);
    let inv_repo = SqliteInvitationRepo::new(&db);
    let main = repo
        .create(&NewGuest {
            name: Some("Andrei".into()),
            event_ids: vec![event_id(&db, "Cununie"), event_id(&db, "Nuntă")],
            ..Default::default()
        })
        .expect("creare");
    let plus = repo.create_plus_one(main.id, None).expect("însoțitor");

    let main_events: Vec<i64> = inv_repo
        .list_for_guest(main.id)
        .expect("invitații principal")
        .into_iter()
        .map(|i| i.event_id)
        .collect();
    let plus_events: Vec<i64> = inv_repo
        .list_for_guest(plus.id)
        .expect("invitații însoțitor")
        .into_iter()
        .map(|i| i.event_id)
        .collect();
    assert_eq!(main_events.len(), 2);
    assert_eq!(main_events, plus_events);

    // Ștergerea principalului îl șterge și pe însoțitor.
    repo.soft_delete(main.id).expect("ștergere principal");
    assert!(matches!(repo.get(plus.id), Err(AppError::NotFound { .. })));
    // Restaurarea principalului îl restaurează și pe însoțitor.
    repo.restore(main.id).expect("restaurare principal");
    assert!(repo.get(plus.id).is_ok());
}

#[test]
fn guest_list_filters_and_sort() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteGuestRepo::new(&db);
    repo.create(&NewGuest {
        name: Some("Zoe".into()),
        side_id: Some(nom_id(&db, "side", "mireasa")),
        guest_type_id: Some(nom_id(&db, "guest_type", "friends")),
        ..Default::default()
    })
    .expect("zoe");
    repo.create(&NewGuest {
        name: Some("Ana".into()),
        side_id: Some(nom_id(&db, "side", "mire")),
        guest_type_id: Some(nom_id(&db, "guest_type", "family")),
        phone: Some("0722111222".into()),
        ..Default::default()
    })
    .expect("ana");

    let all = repo.list(&GuestFilter::default()).expect("toți");
    assert_eq!(all.len(), 2);
    // Sortare implicită după nume.
    assert_eq!(all[0].name.as_deref(), Some("Ana"));

    let by_side = repo
        .list(&GuestFilter {
            side_id: Some(nom_id(&db, "side", "mire")),
            ..Default::default()
        })
        .expect("filtru parte");
    assert_eq!(by_side.len(), 1);
    assert_eq!(by_side[0].name.as_deref(), Some("Ana"));

    let by_search = repo
        .list(&GuestFilter {
            search: Some("0722".into()),
            ..Default::default()
        })
        .expect("căutare");
    assert_eq!(by_search.len(), 1);

    let by_type = repo
        .list(&GuestFilter {
            guest_type_id: Some(nom_id(&db, "guest_type", "friends")),
            sort: Some("type".into()),
            ..Default::default()
        })
        .expect("filtru tip");
    assert_eq!(by_type.len(), 1);
}

#[test]
fn create_rejects_invalid_and_duplicate_event_ids() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let cununie = event_id(&db, "Cununie");

    // Eveniment inexistent => validare.
    assert!(matches!(
        guests.create(&NewGuest {
            name: Some("Invalid".into()),
            event_ids: vec![9999],
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));

    // Duplicate => deduplicate, o singură invitație.
    let created = guests
        .create(&NewGuest {
            name: Some("Dedup".into()),
            event_ids: vec![cununie, cununie],
            ..Default::default()
        })
        .expect("creare cu duplicate");
    let invitations = SqliteInvitationRepo::new(&db)
        .list_for_guest(created.id)
        .expect("invitații");
    assert_eq!(invitations.len(), 1);
    assert_eq!(invitations[0].event_id, cununie);
}

#[test]
fn soft_delete_rolls_back_on_missing_guest() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let main = guests
        .create(&NewGuest {
            name: Some("Principal".into()),
            ..Default::default()
        })
        .expect("principal");
    let plus = guests.create_plus_one(main.id, None).expect("însoțitor");

    // Ștergerea în bloc cu un id inexistent => eroare, fără efecte parțiale.
    assert!(matches!(
        guests.bulk_soft_delete(&[main.id, 9999]),
        Err(AppError::NotFound { .. })
    ));
    // Nici principalul, nici însoțitorul nu au fost șterși.
    assert!(guests.get(main.id).is_ok());
    assert!(guests.get(plus.id).is_ok());
}

#[test]
fn phone_and_email_validation_edges() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);

    // Telefon fără cifre => respins.
    assert!(matches!(
        guests.create(&NewGuest {
            name: Some("Fără cifre".into()),
            phone: Some("()+ -".into()),
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));
    // Telefon valid, cu cifre.
    assert!(guests
        .create(&NewGuest {
            name: Some("Telefon valid".into()),
            phone: Some("+40 (722) 111-222".into()),
            ..Default::default()
        })
        .is_ok());
    // E-mail cu punct final în domeniu => respins.
    assert!(matches!(
        guests.create(&NewGuest {
            name: Some("Email rău".into()),
            email: Some("a@b.".into()),
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));
    // E-mail valid.
    assert!(guests
        .create(&NewGuest {
            name: Some("Email bun".into()),
            email: Some("nume@exemplu.com".into()),
            ..Default::default()
        })
        .is_ok());
}

#[test]
fn guest_field_limits_at_and_over() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);

    let name_at_limit = "n".repeat(100);
    let created = guests
        .create(&NewGuest {
            name: Some(format!("  {name_at_limit}  ")),
            phone: Some("0".repeat(40)),
            email: Some(format!("{}@b.com", "a".repeat(MAX_GUEST_EMAIL_LENGTH - 6))),
            ..Default::default()
        })
        .expect("valori la limită");
    assert_eq!(created.name.as_deref(), Some(name_at_limit.as_str()));
    assert_eq!(created.phone.as_deref().map(str::len), Some(40));
    assert_eq!(created.email.as_deref().map(str::len), Some(MAX_GUEST_EMAIL_LENGTH));

    for name in [String::new(), "   ".to_string(), "n".repeat(101)] {
        assert!(
            matches!(
                guests.create(&NewGuest {
                    name: Some(name.clone()),
                    ..Default::default()
                }),
                Err(AppError::Validation { .. })
            ),
            "numele de {name:?} trebuia respins"
        );
    }
    assert!(matches!(
        guests.update(
            created.id,
            &GuestPatch {
                name: Some(Some("n".repeat(101))),
                ..Default::default()
            },
        ),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        guests.update(
            created.id,
            &GuestPatch {
                phone: Some(Some("0".repeat(41))),
                ..Default::default()
            },
        ),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        guests.update(
            created.id,
            &GuestPatch {
                email: Some(Some(format!(
                    "{}@b.com",
                    "a".repeat(MAX_GUEST_EMAIL_LENGTH - 5)
                ))),
                ..Default::default()
            },
        ),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn guest_note_limits_at_and_over() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);

    let created = guests
        .create(&NewGuest {
            name: Some("Note".into()),
            notes: Some("n".repeat(2000)),
            dietary_notes: Some("d".repeat(1000)),
            ..Default::default()
        })
        .expect("note la limită");
    assert_eq!(created.notes.as_deref().map(str::len), Some(2000));
    assert_eq!(created.dietary_notes.as_deref().map(str::len), Some(1000));

    assert!(matches!(
        guests.create(&NewGuest {
            name: Some("Prea multe note".into()),
            notes: Some("n".repeat(2001)),
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        guests.update(
            created.id,
            &GuestPatch {
                dietary_notes: Some(Some("d".repeat(1001))),
                ..Default::default()
            },
        ),
        Err(AppError::Validation { .. })
    ));

    let blank = guests
        .update(
            created.id,
            &GuestPatch {
                notes: Some(Some("   ".into())),
                ..Default::default()
            },
        )
        .expect("note goale");
    assert_eq!(blank.notes, None);
}

#[test]
fn guest_search_treats_like_wildcards_literally() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteGuestRepo::new(&db);
    for name in ["100% Ana", "Ion Pop", "Ana_1"] {
        repo.create(&NewGuest {
            name: Some(name.into()),
            ..Default::default()
        })
        .expect("invitat");
    }

    let by_percent = repo
        .list(&GuestFilter {
            search: Some("100%".into()),
            ..Default::default()
        })
        .expect("căutare procent");
    assert_eq!(by_percent.len(), 1);
    assert_eq!(by_percent[0].name.as_deref(), Some("100% Ana"));

    let literal_percent = repo
        .list(&GuestFilter {
            search: Some("%".into()),
            ..Default::default()
        })
        .expect("căutare procent literal");
    assert_eq!(literal_percent.len(), 1);

    let underscore = repo
        .list(&GuestFilter {
            search: Some("Ana_".into()),
            ..Default::default()
        })
        .expect("căutare liniuță jos");
    assert_eq!(underscore.len(), 1);
    assert_eq!(underscore[0].name.as_deref(), Some("Ana_1"));

    let missing = repo
        .list(&GuestFilter {
            search: Some("Ana_2".into()),
            ..Default::default()
        })
        .expect("fără potrivire");
    assert!(missing.is_empty());
}

#[test]
fn guest_rejects_invalid_age_category() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);

    assert!(matches!(
        guests.create(&NewGuest {
            name: Some("Vârstă".into()),
            age_category: Some("teen".into()),
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));
    let child = guests
        .create(&NewGuest {
            name: Some("Copil".into()),
            age_category: Some("child".into()),
            ..Default::default()
        })
        .expect("categorie validă");
    assert_eq!(child.age_category, "child");
    assert!(matches!(
        guests.update(
            child.id,
            &GuestPatch {
                age_category: Some("adolescent".into()),
                ..Default::default()
            },
        ),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn guest_create_fails_when_default_event_deleted() {
    let db = test_db();
    seed_events(&db);
    let events = SqliteEventRepo::new(&db);
    let nunta = event_id(&db, "Nuntă");
    events.soft_delete(nunta).expect("ștergere eveniment");

    let guests = SqliteGuestRepo::new(&db);
    let result = guests.create(&NewGuest {
        name: Some("Fără eveniment".into()),
        ..Default::default()
    });
    assert!(
        matches!(
            result,
            Err(AppError::Validation { .. }) | Err(AppError::NotFound { .. })
        ),
        "lipsa evenimentului implicit trebuie raportată clar, rezultat: {result:?}"
    );

    let conn = db.conn().expect("conexiune");
    let created: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM guests WHERE name = 'Fără eveniment'",
            [],
            |row| row.get(0),
        )
        .expect("invitați");
    assert_eq!(created, 0, "crearea se anulează fără eveniment implicit");
    let dead: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM invitations WHERE event_id = ?1",
            [nunta],
            |row| row.get(0),
        )
        .expect("invitații");
    assert_eq!(dead, 0, "nu se leagă invitații de un eveniment șters");
}

#[test]
fn restore_reactivates_only_latest_plus_one() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteGuestRepo::new(&db);
    let main = repo
        .create(&NewGuest {
            name: Some("Ion".into()),
            event_ids: vec![],
            ..Default::default()
        })
        .expect("principal");
    let old = repo
        .create_plus_one(main.id, Some("Vechi".into()))
        .expect("însoțitor vechi");
    repo.soft_delete(old.id).expect("ștergere însoțitor vechi");
    let new = repo
        .create_plus_one(main.id, Some("Nou".into()))
        .expect("însoțitor nou");

    repo.soft_delete(main.id).expect("ștergere principal");
    repo.restore(main.id).expect("restaurare fără conflict");

    let conn = db.conn().expect("conexiune");
    let mut statement = conn
        .prepare("SELECT id FROM guests WHERE plus_one_of = ?1 AND deleted_at IS NULL")
        .expect("interogare însoțitori");
    let active: Vec<i64> = statement
        .query_map([main.id], |row| row.get::<_, i64>(0))
        .expect("însoțitori activi")
        .map(|row| row.expect("rând"))
        .collect();
    assert_eq!(active, vec![new.id], "un singur însoțitor activ, cel recent");
}
