use super::support::*;

use app_lib::error::AppError;
use app_lib::models::ItineraryItemPatch;
use app_lib::repos::{EventRepo, ItineraryRepo, SqliteEventRepo};

#[test]
fn itinerary_create_appends_in_order() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);

    let first = repo.create(&new_item(nunta, "Cununie civilă", None)).expect("primul");
    let second = repo
        .create(&new_item(nunta, "Cocktail", Some("18:00")))
        .expect("al doilea");
    let third = repo.create(&new_item(nunta, "Cină", None)).expect("al treilea");

    assert_eq!((first.sort_order, second.sort_order, third.sort_order), (0, 1, 2));
    assert_eq!(item_ids(&repo.list(nunta).expect("listă")), vec![first.id, second.id, third.id]);
}

#[test]
fn itinerary_crud_roundtrip_and_clear() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);

    let mut input = new_item(nunta, "  Intrare mirilor  ", Some("16:30"));
    input.location = Some("Biserică".into());
    input.responsible = Some("Nași".into());
    input.notes = Some("Flori albe".into());
    let created = repo.create(&input).expect("creare");
    assert_eq!(created.title, "Intrare mirilor");
    assert_eq!(created.start_time.as_deref(), Some("16:30"));
    assert_eq!(created.location.as_deref(), Some("Biserică"));
    assert_eq!(created.event_id, nunta);

    let updated = repo
        .update(
            created.id,
            &ItineraryItemPatch {
                title: Some("Intrare".into()),
                start_time: Some(None),
                location: Some(None),
                ..Default::default()
            },
        )
        .expect("modificare");
    assert_eq!(updated.title, "Intrare");
    assert_eq!(updated.start_time, None);
    assert_eq!(updated.location, None);
    assert_eq!(updated.responsible.as_deref(), Some("Nași"));

    assert!(matches!(
        repo.update(999_999, &ItineraryItemPatch::default()),
        Err(AppError::NotFound { .. })
    ));
}

#[test]
fn itinerary_rejects_invalid_time() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);

    for invalid in ["24:00", "9:5", "", "12:60", "ab:cd", " 12:30 ", "12:30 ", " 12:30"] {
        assert!(
            matches!(
                repo.create(&new_item(nunta, "Punct", Some(invalid))),
                Err(AppError::Validation { .. })
            ),
            "ora „{invalid}” trebuie respinsă"
        );
    }

    let created = repo.create(&new_item(nunta, "Punct", None)).expect("creare");
    assert!(matches!(
        repo.update(
            created.id,
            &ItineraryItemPatch {
                start_time: Some(Some("25:10".into())),
                ..Default::default()
            }
        ),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn itinerary_day_date_persists_on_create_and_update() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);

    let created = repo
        .create(&dated_item(nunta, "Cununie civilă", Some("2026-09-12"), Some("11:00")))
        .expect("creare cu zi");
    assert_eq!(created.day_date.as_deref(), Some("2026-09-12"));

    let blank = repo
        .create(&dated_item(nunta, "Fără zi", Some("   "), None))
        .expect("creare fără zi");
    assert_eq!(blank.day_date, None, "textul gol devine NULL");

    let moved = repo
        .update(
            created.id,
            &ItineraryItemPatch {
                day_date: Some(Some("2026-09-13".into())),
                ..Default::default()
            },
        )
        .expect("mutare în altă zi");
    assert_eq!(moved.day_date.as_deref(), Some("2026-09-13"));

    let cleared = repo
        .update(
            moved.id,
            &ItineraryItemPatch {
                day_date: Some(Some("".into())),
                ..Default::default()
            },
        )
        .expect("golire zi");
    assert_eq!(cleared.day_date, None);

    let unset = repo
        .update(
            created.id,
            &ItineraryItemPatch {
                day_date: Some(None),
                ..Default::default()
            },
        )
        .expect("ștergere zi");
    assert_eq!(unset.day_date, None);
}

#[test]
fn itinerary_rejects_invalid_day_date_without_changes() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);
    let kept = repo
        .create(&dated_item(nunta, "Punct", Some("2026-09-12"), None))
        .expect("creare");

    for invalid in ["2026-2-3", "abc", "2026-02-30", "12.09.2026", "2026-13-01"] {
        assert!(
            matches!(
                repo.create(&dated_item(nunta, "Invalid", Some(invalid), None)),
                Err(AppError::Validation { .. })
            ),
            "ziua „{invalid}” trebuie respinsă la creare"
        );
        assert!(
            matches!(
                repo.update(
                    kept.id,
                    &ItineraryItemPatch {
                        day_date: Some(Some(invalid.into())),
                        ..Default::default()
                    }
                ),
                Err(AppError::Validation { .. })
            ),
            "ziua „{invalid}” trebuie respinsă la modificare"
        );
    }

    let items = repo.list(nunta).expect("listă");
    assert_eq!(item_ids(&items), vec![kept.id], "nu s-a scris niciun rând nou");
    assert_eq!(items[0].day_date.as_deref(), Some("2026-09-12"));
}

#[test]
fn itinerary_sort_by_time_orders_by_day_then_time() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);
    let undated = repo
        .create(&dated_item(nunta, "Fără zi", None, Some("08:00")))
        .expect("fără zi");
    let day2_late = repo
        .create(&dated_item(nunta, "Ziua 2 seara", Some("2026-09-13"), Some("20:00")))
        .expect("ziua 2 seara");
    let day1_untimed = repo
        .create(&dated_item(nunta, "Ziua 1 fără oră", Some("2026-09-12"), None))
        .expect("ziua 1 fără oră");
    let day1_late = repo
        .create(&dated_item(nunta, "Ziua 1 seara", Some("2026-09-12"), Some("18:00")))
        .expect("ziua 1 seara");
    let day1_early = repo
        .create(&dated_item(nunta, "Ziua 1 dimineața", Some("2026-09-12"), Some("09:00")))
        .expect("ziua 1 dimineața");

    let sorted = repo.sort_by_time(nunta).expect("sortare");
    assert_eq!(
        item_ids(&sorted),
        vec![
            day1_early.id,
            day1_late.id,
            day1_untimed.id,
            day2_late.id,
            undated.id
        ]
    );

    let again = repo.sort_by_time(nunta).expect("resortare");
    assert_eq!(item_ids(&again), item_ids(&sorted));
}

#[test]
fn itinerary_list_serializes_day_date_as_camel_case() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);
    repo.create(&dated_item(nunta, "Punct", Some("2026-09-12"), None))
        .expect("creare");

    let items = repo.list(nunta).expect("listă");
    let json = serde_json::to_value(&items).expect("serializare");
    assert_eq!(json[0]["dayDate"], "2026-09-12");
}

#[test]
fn itinerary_create_rejects_blank_title_and_unknown_event() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);

    assert!(matches!(
        repo.create(&new_item(nunta, "   ", None)),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        repo.create(&new_item(999_999, "Punct", None)),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn itinerary_soft_delete_and_restore_keep_position() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);
    let first = repo.create(&new_item(nunta, "Unu", None)).expect("unu");
    let second = repo.create(&new_item(nunta, "Doi", None)).expect("doi");
    let third = repo.create(&new_item(nunta, "Trei", None)).expect("trei");

    repo.soft_delete(second.id).expect("ștergere");
    assert_eq!(item_ids(&repo.list(nunta).expect("listă")), vec![first.id, third.id]);

    repo.restore(second.id).expect("restaurare");
    assert_eq!(
        item_ids(&repo.list(nunta).expect("listă")),
        vec![first.id, second.id, third.id]
    );
}

#[test]
fn itinerary_reorder_rewrites_order_and_leaves_other_events_alone() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cununie = event_id(&db, "Cununie");
    let repo = itinerary_repo(&db);
    let first = repo.create(&new_item(nunta, "Unu", None)).expect("unu");
    let second = repo.create(&new_item(nunta, "Doi", None)).expect("doi");
    let third = repo.create(&new_item(nunta, "Trei", None)).expect("trei");
    let other = repo.create(&new_item(cununie, "Alt eveniment", None)).expect("alt");

    let reordered = repo
        .reorder(nunta, &[third.id, first.id, second.id])
        .expect("reordonare");
    assert_eq!(item_ids(&reordered), vec![third.id, first.id, second.id]);
    assert_eq!(item_ids(&repo.list(nunta).expect("listă")), vec![third.id, first.id, second.id]);
    assert_eq!(item_ids(&repo.list(cununie).expect("listă")), vec![other.id]);
}

#[test]
fn itinerary_reorder_rejects_bad_lists_without_changes() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cununie = event_id(&db, "Cununie");
    let repo = itinerary_repo(&db);
    let first = repo.create(&new_item(nunta, "Unu", None)).expect("unu");
    let second = repo.create(&new_item(nunta, "Doi", None)).expect("doi");
    let foreign = repo.create(&new_item(cununie, "Alt eveniment", None)).expect("alt");
    let trashed = repo.create(&new_item(nunta, "Trei", None)).expect("trei");
    repo.soft_delete(trashed.id).expect("ștergere");

    // Listă incompletă, identificator străin, duplicat și punct șters sunt respinse.
    let bad_lists = [
        vec![first.id],
        vec![second.id, foreign.id],
        vec![first.id, first.id],
        vec![first.id, trashed.id],
    ];
    for bad in bad_lists {
        assert!(
            matches!(
                repo.reorder(nunta, &bad),
                Err(AppError::Validation { .. })
            ),
            "lista {bad:?} trebuie respinsă"
        );
    }

    // Ordinea a rămas neatinsă după respingeri.
    assert_eq!(item_ids(&repo.list(nunta).expect("listă")), vec![first.id, second.id]);
    assert_eq!(item_ids(&repo.list(cununie).expect("listă")), vec![foreign.id]);
}

#[test]
fn itinerary_sort_by_time_is_stable_and_idempotent() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);
    let untimed_a = repo.create(&new_item(nunta, "Fără oră A", None)).expect("A");
    let timed_9 = repo
        .create(&new_item(nunta, "Ora nouă", Some("09:00")))
        .expect("B");
    let timed_8 = repo
        .create(&new_item(nunta, "Ora opt", Some("08:00")))
        .expect("C");
    let untimed_b = repo.create(&new_item(nunta, "Fără oră B", None)).expect("D");
    let timed_9bis = repo
        .create(&new_item(nunta, "Ora nouă bis", Some("09:00")))
        .expect("E");

    let sorted = repo.sort_by_time(nunta).expect("sortare");
    assert_eq!(
        item_ids(&sorted),
        vec![timed_8.id, timed_9.id, timed_9bis.id, untimed_a.id, untimed_b.id]
    );

    let again = repo.sort_by_time(nunta).expect("resortare");
    assert_eq!(item_ids(&again), item_ids(&sorted));
}

#[test]
fn itinerary_create_appends_after_live_max_only() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);
    repo.create(&new_item(nunta, "Unu", None)).expect("unu");
    let second = repo.create(&new_item(nunta, "Doi", None)).expect("doi");
    assert_eq!(second.sort_order, 1);
    repo.soft_delete(second.id).expect("ștergere");

    // Poziția se calculează doar din rândurile active, nu din cele din coș.
    let third = repo.create(&new_item(nunta, "Trei", None)).expect("trei");
    assert_eq!(third.sort_order, 1);
}

#[test]
fn itinerary_restore_rejects_deleted_event() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let repo = itinerary_repo(&db);
    let item = repo.create(&new_item(nunta, "Punct", None)).expect("punct");
    SqliteEventRepo::new(&db)
        .soft_delete(nunta)
        .expect("ștergere eveniment");

    // Evenimentul nu mai este activ, deci restaurarea este o eroare de validare.
    assert!(matches!(
        repo.restore(item.id),
        Err(AppError::Validation { .. })
    ));
}
