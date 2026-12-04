use super::support::*;

use app_lib::db::Db;
use app_lib::error::AppError;
use app_lib::models::{GiftFilter, GiftPatch, NewGift, NewGuest, NewNomenclature};
use app_lib::repos::{
    EventRepo,
    GiftRepo,
    GuestRepo,
    NomenclatureRepo,
    SqliteEventRepo,
    SqliteGiftRepo,
    SqliteGuestRepo,
    SqliteNomenclatureRepo,
};

/// Repository-ul de cadouri peste baza de date dată.
fn gifts_repo(db: &Db) -> SqliteGiftRepo<'_> {
    SqliteGiftRepo::new(db)
}

/// Cadou minimal, cu donator liber și tipul dat.
fn new_gift(type_id: i64, giver: &str) -> NewGift {
    NewGift {
        giver_name: Some(giver.into()),
        gift_type_id: type_id,
        ..Default::default()
    }
}

#[test]
fn gift_requires_exactly_one_donor() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let guest = guests
        .create(&NewGuest {
            name: Some("Ion".into()),
            ..Default::default()
        })
        .expect("invitat");
    let cash = nom_id(&db, "gift_type", "cash");
    let repo = gifts_repo(&db);

    // Niciun donator => respins.
    assert!(matches!(
        repo.create(&NewGift {
            gift_type_id: cash,
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));
    // Ambii donatori => respins.
    assert!(matches!(
        repo.create(&NewGift {
            guest_id: Some(guest.id),
            giver_name: Some("Ion".into()),
            gift_type_id: cash,
            amount: Some(1000),
            ..Default::default()
        }),
        Err(AppError::Validation { .. })
    ));
    // Doar invitatul => acceptat.
    let by_guest = repo
        .create(&NewGift {
            guest_id: Some(guest.id),
            gift_type_id: cash,
            amount: Some(1000),
            ..Default::default()
        })
        .expect("cadou cu invitat");
    assert_eq!(by_guest.giver_display_name, "Ion");
    // Doar numele liber => acceptat.
    let by_name = repo
        .create(&NewGift {
            amount: Some(1000),
            ..new_gift(cash, "Maria")
        })
        .expect("cadou cu nume liber");
    assert_eq!(by_name.giver_display_name, "Maria");
}

#[test]
fn gift_monetary_type_requires_amount() {
    let db = test_db();
    seed_events(&db);
    let repo = gifts_repo(&db);
    let cash = nom_id(&db, "gift_type", "cash");
    let object = nom_id(&db, "gift_type", "object");

    // Tip monetar fără sumă => respins.
    assert!(matches!(
        repo.create(&new_gift(cash, "Maria")),
        Err(AppError::Validation { .. })
    ));
    // Tip monetar cu sumă => acceptat.
    let paid = repo
        .create(&NewGift {
            amount: Some(50000),
            ..new_gift(cash, "Maria")
        })
        .expect("cadou monetar");
    assert_eq!(paid.amount, Some(50000));
    // Tip ne-monetar fără sumă => acceptat.
    let object_gift = repo
        .create(&new_gift(object, "Ion"))
        .expect("cadou ne-monetar");
    assert_eq!(object_gift.amount, None);
}

#[test]
fn gift_display_name_survives_guest_soft_delete() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let guest = guests
        .create(&NewGuest {
            name: Some("Ion Pop".into()),
            ..Default::default()
        })
        .expect("invitat");
    let cash = nom_id(&db, "gift_type", "cash");
    let repo = gifts_repo(&db);
    let gift = repo
        .create(&NewGift {
            guest_id: Some(guest.id),
            gift_type_id: cash,
            amount: Some(1000),
            ..Default::default()
        })
        .expect("cadou");

    guests.soft_delete(guest.id).expect("ștergere invitat");
    let listed = repo.list(&GiftFilter::default()).expect("listă");
    let found = listed.iter().find(|row| row.id == gift.id).expect("cadou listat");
    assert_eq!(found.giver_display_name, "Invitat șters");
}

#[test]
fn gift_list_filters_and_sort() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cash = nom_id(&db, "gift_type", "cash");
    let object = nom_id(&db, "gift_type", "object");
    let repo = gifts_repo(&db);
    let a = repo
        .create(&NewGift {
            amount: Some(1000),
            received_on: Some("2026-01-02".into()),
            ..new_gift(cash, "Zoe")
        })
        .expect("a");
    let b = repo
        .create(&NewGift {
            amount: Some(5000),
            received_on: Some("2026-01-01".into()),
            event_id: Some(nunta),
            ..new_gift(cash, "Ana")
        })
        .expect("b");
    let c = repo
        .create(&NewGift {
            event_id: Some(nunta),
            notes: Some("pentru bucătărie".into()),
            ..new_gift(object, "Maria")
        })
        .expect("c");

    let all = repo.list(&GiftFilter::default()).expect("toate");
    assert_eq!(all.iter().map(|row| row.id).collect::<Vec<i64>>(), vec![b.id, a.id, c.id]);

    let by_search = repo
        .list(&GiftFilter {
            search: Some("bucătărie".into()),
            ..Default::default()
        })
        .expect("căutare note");
    assert_eq!(by_search.len(), 1);
    assert_eq!(by_search[0].id, c.id);

    let by_type = repo
        .list(&GiftFilter {
            gift_type_id: Some(object),
            ..Default::default()
        })
        .expect("filtru tip");
    assert_eq!(by_type.len(), 1);

    let by_amount = repo
        .list(&GiftFilter {
            sort: Some("amount".into()),
            ..Default::default()
        })
        .expect("sortare sumă");
    assert_eq!(by_amount[0].id, b.id);

    let by_giver = repo
        .list(&GiftFilter {
            sort: Some("giver".into()),
            ..Default::default()
        })
        .expect("sortare donator");
    assert_eq!(by_giver[0].giver_display_name, "Ana");
}

#[test]
fn gift_summary_matches_manual_fixture() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cash = nom_id(&db, "gift_type", "cash");
    let object = nom_id(&db, "gift_type", "object");
    let repo = gifts_repo(&db);
    let a = repo
        .create(&NewGift {
            amount: Some(10000),
            event_id: Some(nunta),
            ..new_gift(cash, "A")
        })
        .expect("a");
    let b = repo
        .create(&NewGift {
            amount: Some(25000),
            ..new_gift(cash, "B")
        })
        .expect("b");
    let c = repo
        .create(&NewGift {
            event_id: Some(nunta),
            ..new_gift(object, "C")
        })
        .expect("c");
    let _trashed = repo
        .create(&NewGift {
            amount: Some(99000),
            event_id: Some(nunta),
            ..new_gift(cash, "D")
        })
        .expect("d");
    repo.soft_delete(_trashed.id).expect("ștergere d");

    // Manual: money = 10000 (A) + 25000 (B) = 35000; count = 3 (D e șters).
    let summary = repo.summary(Some(nunta)).expect("sumar");
    assert_eq!(summary.money_total, 35000);
    assert_eq!(summary.gifts_count, 3);

    // Scop general: toate cadourile vii.
    let all = repo.summary(None).expect("sumar general");
    assert_eq!(all.gifts_count, 3);
    assert_eq!(all.money_total, 35000);
    let _ = (b, c);
}

#[test]
fn gift_bulk_operations_are_atomic() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cash = nom_id(&db, "gift_type", "cash");
    let repo = gifts_repo(&db);
    let first = repo
        .create(&NewGift {
            amount: Some(1000),
            ..new_gift(cash, "A")
        })
        .expect("a");
    let second = repo
        .create(&NewGift {
            amount: Some(2000),
            ..new_gift(cash, "B")
        })
        .expect("b");

    // Un id inexistent anulează tot lotul.
    assert!(matches!(
        repo.bulk_soft_delete(&[first.id, 9999]),
        Err(AppError::NotFound { .. })
    ));
    assert!(repo.get(first.id).is_ok());
    assert!(repo.get(second.id).is_ok());

    assert!(repo.bulk_set_event(&[first.id, 9999], Some(nunta)).is_err());
    assert_eq!(repo.get(first.id).expect("a").event_id, None);

    // Operații valide.
    repo.bulk_set_event(&[first.id, second.id], Some(nunta)).expect("mutare");
    assert_eq!(repo.get(second.id).expect("b").event_id, Some(nunta));
    repo.bulk_soft_delete(&[first.id, second.id]).expect("ștergere");
    assert!(repo.get(first.id).is_err());
}

#[test]
fn event_delete_moves_gifts_to_general() {
    let db = test_db();
    seed_events(&db);
    let nunta = event_id(&db, "Nuntă");
    let cash = nom_id(&db, "gift_type", "cash");
    let repo = gifts_repo(&db);
    let gift = repo
        .create(&NewGift {
            amount: Some(1000),
            event_id: Some(nunta),
            ..new_gift(cash, "A")
        })
        .expect("cadou");
    let trashed = repo
        .create(&NewGift {
            amount: Some(2000),
            event_id: Some(nunta),
            ..new_gift(cash, "B")
        })
        .expect("cadou șters");
    repo.soft_delete(trashed.id).expect("ștergere cadou");
    let other = repo
        .create(&NewGift {
            amount: Some(3000),
            event_id: Some(event_id(&db, "Cununie")),
            ..new_gift(cash, "C")
        })
        .expect("alt cadou");

    let outcome = SqliteEventRepo::new(&db)
        .soft_delete(nunta)
        .expect("ștergere eveniment");
    // Cadoul activ al evenimentului se numără o singură dată în `unlinked`.
    assert_eq!(outcome.unlinked, 1);

    // Cadourile evenimentului șters devin generale, inclusiv cel din coș.
    assert_eq!(repo.get(gift.id).expect("cadou").event_id, None);
    assert_eq!(repo.get(trashed.id).is_err(), true);
    assert_eq!(repo.get(other.id).expect("alt").event_id, Some(event_id(&db, "Cununie")));
    let conn = db.conn().expect("conexiune");
    let general: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM gifts WHERE event_id IS NULL AND deleted_at IS NULL",
            [],
            |row| row.get(0),
        )
        .expect("cadouri generale");
    assert_eq!(general, 1);
}

#[test]
fn gift_type_reassign_then_delete_is_supported() {
    let db = test_db();
    seed_events(&db);
    let repo = SqliteNomenclatureRepo::new(&db);
    let source = repo
        .create(&NewNomenclature {
            kind: "gift_type".into(),
            code: "custom".into(),
            label: "Custom".into(),
            color: None,
            sort_order: None,
        })
        .expect("tip custom");
    let target = nom_id(&db, "gift_type", "object");
    let gifts = gifts_repo(&db);
    let gift = gifts
        .create(&new_gift(source.id, "Maria"))
        .expect("cadou");

    repo.reassign_delete(source.id, target)
        .expect("reasignare și ștergere");
    assert_eq!(gifts.get(gift.id).expect("cadou").gift_type_id, target);
}

#[test]
fn gift_rejects_unknown_type() {
    let db = test_db();
    seed_events(&db);
    let repo = gifts_repo(&db);
    assert!(matches!(
        repo.create(&new_gift(9999, "Maria")),
        Err(AppError::Validation { .. })
    ));
    // Un tip de altă listă nu este acceptat.
    let side = nom_id(&db, "side", "mire");
    assert!(matches!(
        repo.create(&new_gift(side, "Maria")),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn gift_update_amount_null_clears_or_rejects_for_monetary() {
    let db = test_db();
    seed_events(&db);
    let cash = nom_id(&db, "gift_type", "cash");
    let object = nom_id(&db, "gift_type", "object");
    let repo = gifts_repo(&db);

    // Tip ne-monetar: amount null îl golește.
    let object_gift = repo
        .create(&NewGift {
            amount: Some(5000),
            ..new_gift(object, "Maria")
        })
        .expect("cadou obiect");
    let cleared = repo
        .update(object_gift.id, &GiftPatch { amount: Some(None), ..Default::default() })
        .expect("golire sumă");
    assert_eq!(cleared.amount, None);

    // Tip monetar: amount null este respins, iar suma rămâne neatinsă.
    let cash_gift = repo
        .create(&NewGift {
            amount: Some(7000),
            ..new_gift(cash, "Ion")
        })
        .expect("cadou cash");
    assert!(matches!(
        repo.update(cash_gift.id, &GiftPatch { amount: Some(None), ..Default::default() }),
        Err(AppError::Validation { .. })
    ));
    assert_eq!(repo.get(cash_gift.id).expect("cadou").amount, Some(7000));
}
