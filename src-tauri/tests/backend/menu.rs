use super::support::*;

use app_lib::db::Db;
use app_lib::error::AppError;
use app_lib::models::{
    Guest, InvitationPatch, MenuItem, MenuItemPatch, NewEvent, NewGuest, NewMenuItem,
    NewNomenclature,
};
use app_lib::repos::{
    EventRepo, GuestRepo, InvitationRepo, MenuRepo, NomenclatureRepo, SqliteEventRepo,
    SqliteGuestRepo, SqliteInvitationRepo, SqliteMenuRepo, SqliteNomenclatureRepo,
};
use app_lib::validation::validate_kind;

/// Repository-ul de meniu peste baza de date dată.
fn menu_repo(db: &Db) -> SqliteMenuRepo<'_> {
    SqliteMenuRepo::new(db)
}

/// Identificatorul unei restricții alimentare după cod.
fn tag_id(db: &Db, code: &str) -> i64 {
    nom_id(db, "dietary_tag", code)
}

/// Element de mâncare minimal.
fn food(event_id: i64, type_id: i64, name: &str) -> NewMenuItem {
    NewMenuItem {
        event_id,
        section: "food".into(),
        type_id,
        name: name.into(),
        ..Default::default()
    }
}

/// Element de băutură minimal.
fn drink(event_id: i64, type_id: i64, name: &str) -> NewMenuItem {
    NewMenuItem {
        event_id,
        section: "drink".into(),
        type_id,
        name: name.into(),
        ..Default::default()
    }
}

/// Creează un invitat și îi setează statutul invitației pentru eveniment.
fn invited(db: &Db, name: &str, age_category: &str, status: &str) -> Guest {
    let guests = SqliteGuestRepo::new(db);
    let guest = guests
        .create(&NewGuest {
            name: Some(name.into()),
            age_category: Some(age_category.into()),
            ..Default::default()
        })
        .expect("invitat");
    set_status(db, guest.id, status);
    guest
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

#[test]
fn migration_creates_menu_tables_and_dietary_seeds() {
    let db = test_db();
    let conn = db.conn().expect("conexiune");
    let mut statement = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .expect("interogare sqlite_master");
    let tables: Vec<String> = statement
        .query_map([], |row| row.get::<_, String>(0))
        .expect("citire tabele")
        .map(|row| row.expect("rând tabel"))
        .collect();
    assert!(tables.contains(&"menu_items".to_string()));
    assert!(tables.contains(&"guest_dietary_tags".to_string()));
    assert!(tables.contains(&"menu_item_tags".to_string()));
    drop(statement);
    drop(conn);

    let tags = SqliteNomenclatureRepo::new(&db)
        .list(Some("dietary_tag"))
        .expect("listă restricții");
    assert_eq!(tags.len(), 5);
    assert!(tags.iter().all(|tag| tag.is_system));
    assert_eq!(tags[2].label, "Fără gluten");
    assert_eq!(validate_kind("dietary_tag").expect("tip acceptat"), "dietary_tag");
}

#[test]
fn section_type_mismatch_is_rejected() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let wine = nom_id(&db, "drink_type", "wine");
    let main_course = nom_id(&db, "food_type", "main_course");

    assert!(matches!(
        menu_repo(&db).create(&NewMenuItem {
            section: "food".into(),
            type_id: wine,
            ..food(event, main_course, "Vin la felul principal")
        }),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        menu_repo(&db).create(&drink(event, main_course, "Aperitiv la băuturi")),
        Err(AppError::Validation { .. })
    ));
    assert!(menu_repo(&db).create(&food(event, main_course, "Fel principal")).is_ok());
}

#[test]
fn headcount_both_bases_ignore_deleted_rows() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let guests = SqliteGuestRepo::new(&db);

    let adult = invited(&db, "Ana", "adult", "confirmed");
    invited(&db, "Copil", "child", "confirmed");
    invited(&db, "Refuzat", "adult", "declined");
    invited(&db, "Ciornă", "adult", "draft");
    invited(&db, "Neconfirmat", "adult", "unconfirmed");

    // Însoțitorul confirmat intră în numărătoare ca invitat obișnuit.
    let plus = guests.create_plus_one(adult.id, None).expect("însoțitor");
    set_status(&db, plus.id, "confirmed");

    // Invitatul șters logic și invitația ștearsă logic nu se numără.
    let deleted_guest = invited(&db, "Șters", "adult", "confirmed");
    guests.soft_delete(deleted_guest.id).expect("ștergere invitat");
    let deleted_invitation = invited(&db, "Invitație ștearsă", "adult", "confirmed");
    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "UPDATE invitations SET deleted_at = datetime('now') WHERE guest_id = ?1",
            [deleted_invitation.id],
        )
        .expect("ștergere invitație");
    }

    let confirmed = menu_repo(&db).summary(event, None).expect("sumar confirmat");
    assert_eq!(confirmed.headcount.all, 3);
    assert_eq!(confirmed.headcount.adults, 2);
    assert_eq!(confirmed.headcount.children, 1);

    let not_declined = menu_repo(&db)
        .summary(event, Some("not_declined"))
        .expect("sumar nedeclinați");
    assert_eq!(not_declined.headcount.all, 5);
    assert_eq!(not_declined.headcount.adults, 4);
    assert_eq!(not_declined.headcount.children, 1);
}

#[test]
fn quantity_and_cost_math_use_applies_to() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    invited(&db, "Adult", "adult", "confirmed");
    invited(&db, "Copil", "child", "confirmed");
    let main_course = nom_id(&db, "food_type", "main_course");
    let repo = menu_repo(&db);

    let all = repo
        .create(&NewMenuItem {
            qty_per_person_x100: Some(150),
            price_per_person: Some(2),
            ..food(event, main_course, "Pentru toți")
        })
        .expect("element all");
    let adults = repo
        .create(&NewMenuItem {
            applies_to: Some("adults".into()),
            price_per_person: Some(1),
            ..food(event, main_course, "Doar adulți")
        })
        .expect("element adulți");
    let children = repo
        .create(&NewMenuItem {
            applies_to: Some("children".into()),
            qty_per_person_x100: Some(50),
            ..food(event, main_course, "Doar copii")
        })
        .expect("element copii");

    let items = repo.list(event, Some("food")).expect("listă");
    let by_id = |id: i64| -> &MenuItem { items.iter().find(|item| item.id == id).expect("element") };
    assert_eq!(by_id(all.id).total_quantity_x100, Some(300));
    assert_eq!(by_id(all.id).total_cost, Some(4));
    assert_eq!(by_id(adults.id).total_quantity_x100, None);
    assert_eq!(by_id(adults.id).total_cost, Some(1));
    assert_eq!(by_id(children.id).total_quantity_x100, Some(50));
    assert_eq!(by_id(children.id).total_cost, None);

    let summary = repo.summary(event, None).expect("sumar");
    assert_eq!(summary.total_cost, 5);
    // 5 subunități ÷ 2 persoane = 2,5, rotunjit half-up la 3.
    assert_eq!(summary.cost_per_person, Some(3));
}

#[test]
fn cost_per_person_is_null_without_guests() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let main_course = nom_id(&db, "food_type", "main_course");
    menu_repo(&db)
        .create(&NewMenuItem {
            price_per_person: Some(100),
            ..food(event, main_course, "Fel principal")
        })
        .expect("element");

    let summary = menu_repo(&db).summary(event, None).expect("sumar");
    assert_eq!(summary.headcount.all, 0);
    assert_eq!(summary.cost_per_person, None);
}

#[test]
fn tag_counts_and_food_coverage_warnings() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let vegetarian = tag_id(&db, "vegetarian");
    let gluten_free = tag_id(&db, "gluten_free");
    let guests = SqliteGuestRepo::new(&db);
    let repo = menu_repo(&db);

    let first = invited(&db, "Ana", "adult", "confirmed");
    guests.set_tags(first.id, &[vegetarian, gluten_free]).expect("etichete");
    let second = invited(&db, "Copil", "child", "confirmed");
    guests.set_tags(second.id, &[vegetarian]).expect("etichete");

    let summary = repo.summary(event, None).expect("sumar");
    let count_of = |id: i64| -> i64 {
        summary
            .tag_guest_counts
            .iter()
            .find(|tag| tag.tag_id == id)
            .map(|tag| tag.guests)
            .unwrap_or(0)
    };
    assert_eq!(count_of(vegetarian), 2);
    assert_eq!(count_of(gluten_free), 1);
    assert_eq!(summary.coverage_warnings.len(), 2);

    let wine = nom_id(&db, "drink_type", "wine");
    let main_course = nom_id(&db, "food_type", "main_course");
    // Doar băutura acoperă restricția: avertismentul pentru mâncare rămâne.
    let drink_item = repo
        .create(&drink(event, wine, "Vin"))
        .expect("băutură");
    repo.set_item_tags(drink_item.id, &[vegetarian]).expect("etichete băutură");
    let summary = repo.summary(event, None).expect("sumar");
    assert_eq!(summary.coverage_warnings.len(), 2);

    let food_item = repo
        .create(&food(event, main_course, "Fel principal"))
        .expect("mâncare");
    repo.set_item_tags(food_item.id, &[vegetarian]).expect("etichete mâncare");
    let summary = repo.summary(event, None).expect("sumar");
    assert_eq!(summary.coverage_warnings.len(), 1);
    assert_eq!(summary.coverage_warnings[0].tag_id, gluten_free);

    repo.set_item_tags(food_item.id, &[vegetarian, gluten_free])
        .expect("etichete mâncare");
    let summary = repo.summary(event, None).expect("sumar");
    assert!(summary.coverage_warnings.is_empty());

    // Utilizarea numără invitații activi plus elementul de meniu activ.
    let nom = SqliteNomenclatureRepo::new(&db);
    assert_eq!(nom.usage_count(vegetarian).expect("utilizări"), 4);
    guests.soft_delete(second.id).expect("ștergere copil");
    assert_eq!(nom.usage_count(vegetarian).expect("utilizări"), 3);
}

#[test]
fn tag_reassign_deduplicates_join_rows() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let main_course = nom_id(&db, "food_type", "main_course");
    let nom = SqliteNomenclatureRepo::new(&db);
    let source = nom
        .create(&NewNomenclature {
            kind: "dietary_tag".into(),
            code: "custom_source".into(),
            label: "Sursă".into(),
            ..Default::default()
        })
        .expect("sursă")
        .id;
    let target = nom
        .create(&NewNomenclature {
            kind: "dietary_tag".into(),
            code: "custom_target".into(),
            label: "Țintă".into(),
            ..Default::default()
        })
        .expect("țintă")
        .id;

    let guests = SqliteGuestRepo::new(&db);
    let guest = guests
        .create(&NewGuest {
            name: Some("Ana".into()),
            ..Default::default()
        })
        .expect("invitat");
    guests
        .set_tags(guest.id, &[source, target])
        .expect("etichete invitat");
    let item = menu_repo(&db)
        .create(&food(event, main_course, "Fel principal"))
        .expect("element");
    menu_repo(&db)
        .set_item_tags(item.id, &[source, target])
        .expect("etichete element");

    nom.reassign_delete(source, target).expect("reasignare");

    let tagged = guests.get(guest.id).expect("invitat");
    assert_eq!(tagged.dietary_tag_ids, vec![target]);
    assert_eq!(
        menu_repo(&db).list(event, None).expect("listă")[0].tag_ids,
        vec![target]
    );
}

#[test]
fn usage_counts_ignore_soft_deleted_parents() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let main_course = nom_id(&db, "food_type", "main_course");
    let nom = SqliteNomenclatureRepo::new(&db);
    let tag = nom
        .create(&NewNomenclature {
            kind: "dietary_tag".into(),
            code: "custom_usage".into(),
            label: "Custom".into(),
            ..Default::default()
        })
        .expect("restricție")
        .id;

    let guests = SqliteGuestRepo::new(&db);
    let guest = guests
        .create(&NewGuest {
            name: Some("Ana".into()),
            ..Default::default()
        })
        .expect("invitat");
    guests.set_tags(guest.id, &[tag]).expect("etichete");
    assert_eq!(nom.usage_count(tag).expect("utilizări"), 1);
    guests.soft_delete(guest.id).expect("ștergere invitat");
    assert_eq!(nom.usage_count(tag).expect("utilizări"), 0);

    let repo = menu_repo(&db);
    let item = repo
        .create(&food(event, main_course, "Fel principal"))
        .expect("element");
    repo.set_item_tags(item.id, &[tag]).expect("etichete element");
    assert_eq!(nom.usage_count(tag).expect("utilizări"), 1);
    repo.soft_delete(item.id).expect("ștergere element");
    assert_eq!(nom.usage_count(tag).expect("utilizări"), 0);

    nom.soft_delete(tag).expect("ștergere restricție nefolosită");
}

#[test]
fn reorder_requires_exact_live_set_and_is_atomic() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let main_course = nom_id(&db, "food_type", "main_course");
    let wine = nom_id(&db, "drink_type", "wine");
    let repo = menu_repo(&db);
    let first = repo
        .create(&food(event, main_course, "Primul"))
        .expect("primul");
    let second = repo
        .create(&food(event, main_course, "Al doilea"))
        .expect("al doilea");
    let third = repo
        .create(&food(event, main_course, "Al treilea"))
        .expect("al treilea");
    let foreign = repo.create(&drink(event, wine, "Vin")).expect("băutură");

    assert!(matches!(
        repo.reorder(event, "food", &[first.id, second.id]),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        repo.reorder(event, "food", &[first.id, second.id, third.id, foreign.id]),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        repo.reorder(event, "food", &[first.id, first.id, second.id]),
        Err(AppError::Validation { .. })
    ));
    // Ordinea a rămas neschimbată după încercările respinse.
    let ids: Vec<i64> = repo
        .list(event, Some("food"))
        .expect("listă")
        .iter()
        .map(|item| item.id)
        .collect();
    assert_eq!(ids, vec![first.id, second.id, third.id]);

    let reordered = repo
        .reorder(event, "food", &[third.id, first.id, second.id])
        .expect("reordonare");
    assert_eq!(
        reordered.iter().map(|item| item.id).collect::<Vec<_>>(),
        vec![third.id, first.id, second.id]
    );
}

#[test]
fn event_delete_soft_deletes_live_menu_items_and_hard_deletes_tash() {
    let db = test_db();
    let event = SqliteEventRepo::new(&db)
        .create(&NewEvent {
            name: "Logodnă".into(),
            ..Default::default()
        })
        .expect("eveniment")
        .id;
    let main_course = nom_id(&db, "food_type", "main_course");
    let repo = menu_repo(&db);
    let live = repo
        .create(&food(event, main_course, "Activ"))
        .expect("element activ");
    let trashed = repo
        .create(&food(event, main_course, "Din coș"))
        .expect("element din coș");
    repo.soft_delete(trashed.id).expect("ștergere element");

    let outcome = SqliteEventRepo::new(&db)
        .soft_delete(event)
        .expect("ștergere eveniment");
    assert_eq!(outcome.menu_items, 1);

    let conn = db.conn().expect("conexiune");
    let live_deleted_at: Option<String> = conn
        .query_row(
            "SELECT deleted_at FROM menu_items WHERE id = ?1",
            [live.id],
            |row| row.get(0),
        )
        .expect("element activ");
    assert!(live_deleted_at.is_some());
    let trashed_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM menu_items WHERE id = ?1", [trashed.id], |row| {
            row.get(0)
        })
        .expect("element din coș");
    assert_eq!(trashed_count, 0);
}

#[test]
fn unknown_event_item_and_tag_are_rejected() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let main_course = nom_id(&db, "food_type", "main_course");
    let repo = menu_repo(&db);

    assert!(matches!(
        repo.list(9_999, None),
        Err(AppError::NotFound { .. })
    ));
    assert!(matches!(
        repo.create(&food(9_999, main_course, "Fără eveniment")),
        Err(AppError::NotFound { .. })
    ));
    assert!(matches!(
        repo.update(9_999, &MenuItemPatch::default()),
        Err(AppError::NotFound { .. })
    ));

    let item = repo
        .create(&food(event, main_course, "Fel principal"))
        .expect("element");
    assert!(matches!(
        repo.set_item_tags(item.id, &[9_999]),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        repo.summary(9_999, None),
        Err(AppError::NotFound { .. })
    ));
    assert!(matches!(
        repo.summary(event, Some("necunoscut")),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn set_item_tags_replaces_and_guest_filter_uses_tags() {
    let db = test_db();
    seed_events(&db);
    let event = event_id(&db, "Nuntă");
    let main_course = nom_id(&db, "food_type", "main_course");
    let vegetarian = tag_id(&db, "vegetarian");
    let vegan = tag_id(&db, "vegan");
    let repo = menu_repo(&db);
    let item = repo
        .create(&food(event, main_course, "Fel principal"))
        .expect("element");

    let updated = repo
        .set_item_tags(item.id, &[vegetarian, vegan])
        .expect("etichete")
        .tag_ids;
    assert_eq!(updated, vec![vegetarian, vegan]);
    let replaced = repo
        .set_item_tags(item.id, &[vegan])
        .expect("etichete")
        .tag_ids;
    assert_eq!(replaced, vec![vegan]);

    let guests = SqliteGuestRepo::new(&db);
    let tagged = guests
        .create(&NewGuest {
            name: Some("Vegetarian".into()),
            ..Default::default()
        })
        .expect("invitat");
    guests
        .create(&NewGuest {
            name: Some("Fără restricții".into()),
            ..Default::default()
        })
        .expect("invitat");
    guests.set_tags(tagged.id, &[vegetarian]).expect("etichete");

    let filtered = guests
        .list(&app_lib::models::GuestFilter {
            dietary_tag_id: Some(vegetarian),
            ..Default::default()
        })
        .expect("listă filtrată");
    assert_eq!(filtered.len(), 1);
    assert_eq!(filtered[0].id, tagged.id);
    assert_eq!(filtered[0].dietary_tag_ids, vec![vegetarian]);
}
