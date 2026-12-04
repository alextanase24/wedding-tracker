//! Regresiuni pentru integritatea referințelor la ștergere/restaurare.

use app_lib::db::Db;
use app_lib::error::AppError;
use app_lib::models::{
    ExpenseFilter, ExpensePaymentPatch, GuestFilter, NewEvent, NewExpense, NewExpensePayment,
    NewGuest, NewHousehold, NewTask, TaskFilter,
};
use app_lib::repos::{
    EventRepo, ExpenseRepo, GuestRepo, HouseholdRepo, NomenclatureRepo, SqliteEventRepo,
    SqliteExpenseRepo, SqliteGuestRepo, SqliteHouseholdRepo, SqliteNomenclatureRepo,
    SqliteTaskRepo, TaskRepo,
};

/// Deschide o bază de date în memorie cu migrările aplicate.
fn db() -> Db {
    Db::in_memory().expect("baza de date în memorie trebuie să se deschidă")
}

/// Creează evenimentul „Nuntă” folosit ca eveniment implicit.
fn seed(db: &Db) {
    SqliteEventRepo::new(db)
        .create(&NewEvent {
            name: "Nuntă".into(),
            ..Default::default()
        })
        .expect("eveniment");
}

/// Prima valoare activă a tipului de nomenclator dat.
fn nom_id(db: &Db, kind: &str) -> i64 {
    let conn = db.conn().expect("conexiune");
    conn.query_row(
        "SELECT id FROM nomenclature WHERE kind = ?1 AND deleted_at IS NULL \
         ORDER BY sort_order LIMIT 1",
        [kind],
        |row| row.get(0),
    )
    .expect("nomenclator")
}

/// Șterge logic o valoare de nomenclator, direct în tabel.
fn delete_nom(db: &Db, kind: &str, id: i64) {
    let conn = db.conn().expect("conexiune");
    conn.execute(
        "UPDATE nomenclature SET deleted_at = datetime('now') WHERE id = ?1 AND kind = ?2",
        rusqlite::params![id, kind],
    )
    .expect("ștergere nomenclator");
}

#[test]
fn plus_one_ignores_soft_deleted_primary_name() {
    let db = db();
    seed(&db);
    let guests = SqliteGuestRepo::new(&db);
    let primary = guests
        .create(&NewGuest {
            name: Some("Ion".into()),
            ..Default::default()
        })
        .expect("invitat principal");
    let plus = guests
        .create_plus_one(primary.id, None)
        .expect("însoțitor");

    guests.soft_delete(primary.id).expect("ștergere principal");
    // Readucem doar însoțitorul la viață, principalul rămânând în coș.
    let conn = db.conn().expect("conexiune");
    conn.execute(
        "UPDATE guests SET deleted_at = NULL WHERE id = ?1",
        [plus.id],
    )
    .expect("restaurare doar însoțitor");
    drop(conn);

    let restored = guests.get(plus.id).expect("însoțitor restaurat");
    assert_eq!(restored.display_name, "Însoțitor");
}

#[test]
fn guest_restore_revalidates_nomenclature_refs() {
    let db = db();
    seed(&db);
    let guests = SqliteGuestRepo::new(&db);
    let nom = SqliteNomenclatureRepo::new(&db);
    let guest_type = nom
        .create(&app_lib::models::NewNomenclature {
            kind: "guest_type".into(),
            code: "custom_ref".into(),
            label: "Custom".into(),
            color: None,
            sort_order: None,
        })
        .expect("nomenclator")
        .id;
    let guest = guests
        .create(&NewGuest {
            name: Some("Maria".into()),
            guest_type_id: Some(guest_type),
            ..Default::default()
        })
        .expect("invitat");
    delete_nom(&db, "guest_type", guest_type);
    guests.soft_delete(guest.id).expect("ștergere invitat");

    assert!(matches!(
        guests.restore(guest.id),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        guests.get(guest.id),
        Err(AppError::NotFound { .. })
    ));
}

#[test]
fn guest_restore_rejects_missing_group() {
    let db = db();
    seed(&db);
    let guests = SqliteGuestRepo::new(&db);
    let nom = SqliteNomenclatureRepo::new(&db);
    let group = nom
        .create(&app_lib::models::NewNomenclature {
            kind: "group".into(),
            code: "temporar".into(),
            label: "Grup temporar".into(),
            color: None,
            sort_order: None,
        })
        .expect("grup");
    let guest = guests
        .create(&NewGuest {
            name: Some("Ana".into()),
            group_id: Some(group.id),
            ..Default::default()
        })
        .expect("invitat");
    guests.soft_delete(guest.id).expect("ștergere invitat");
    nom.soft_delete(group.id).expect("ștergere grup");

    // Referința invalidă este anulată, iar restaurarea reușește.
    guests.restore(guest.id).expect("restaurare");
    let restored = guests.get(guest.id).expect("invitat restaurat");
    assert_eq!(restored.group_id, None);
}

#[test]
fn task_restore_rejects_deleted_event() {
    let db = db();
    let event_id = SqliteEventRepo::new(&db)
        .create(&NewEvent {
            name: "Nuntă".into(),
            ..Default::default()
        })
        .expect("eveniment")
        .id;
    let tasks = SqliteTaskRepo::with_today(&db, "2027-01-10".to_string());
    let task = tasks
        .create(&NewTask {
            title: "Sarcină".into(),
            event_id: Some(event_id),
            ..Default::default()
        })
        .expect("sarcină");
    // Ștergerea evenimentului mută sarcinile la generale, deci marcăm evenimentul șters direct.
    let conn = db.conn().expect("conexiune");
    conn.execute(
        "UPDATE events SET deleted_at = datetime('now') WHERE id = ?1",
        [event_id],
    )
    .expect("ștergere eveniment");
    drop(conn);
    tasks.soft_delete(task.id).expect("ștergere sarcină");

    assert!(matches!(
        tasks.restore(task.id),
        Err(AppError::Validation { .. })
    ));
    assert!(tasks
        .list(&TaskFilter::default())
        .expect("listă")
        .is_empty());
}

#[test]
fn household_delete_nulls_soft_deleted_guests() {
    let db = db();
    seed(&db);
    let households = SqliteHouseholdRepo::new(&db);
    let guests = SqliteGuestRepo::new(&db);
    let household = households
        .create(&NewHousehold {
            name: "Familia Pop".into(),
        })
        .expect("grup de invitați");
    let member = guests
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
    guests.soft_delete(member.id).expect("ștergere membru");

    households.delete(household.id).expect("ștergere grup");
    let conn = db.conn().expect("conexiune");
    let kept: Option<i64> = conn
        .query_row(
            "SELECT household_id FROM guests WHERE id = ?1",
            [member.id],
            |row| row.get(0),
        )
        .expect("membru șters");
    assert_eq!(kept, None);
}

#[test]
fn nomenclature_delete_blocked_by_soft_deleted_reference() {
    let db = db();
    seed(&db);
    let nom = SqliteNomenclatureRepo::new(&db);
    let guests = SqliteGuestRepo::new(&db);
    let guest_type = nom
        .create(&app_lib::models::NewNomenclature {
            kind: "guest_type".into(),
            code: "custom_ref2".into(),
            label: "Custom 2".into(),
            color: None,
            sort_order: None,
        })
        .expect("nomenclator")
        .id;
    let guest = guests
        .create(&NewGuest {
            name: Some("Ion".into()),
            guest_type_id: Some(guest_type),
            ..Default::default()
        })
        .expect("invitat");
    guests.soft_delete(guest.id).expect("ștergere invitat");

    assert!(matches!(
        nom.soft_delete(guest_type),
        Err(AppError::InUse { .. })
    ));
}

#[test]
fn payment_of_soft_deleted_expense_is_not_writable() {
    let db = db();
    seed(&db);
    let expenses = SqliteExpenseRepo::with_today(&db, "2027-01-10".to_string());
    let expense = expenses
        .create(&NewExpense {
            title: "Cheltuială".into(),
            category_id: nom_id(&db, "expense_category"),
            estimated_amount: 100_000,
            ..Default::default()
        })
        .expect("cheltuială");
    let payment = expenses
        .create_payment(&NewExpensePayment {
            expense_id: expense.id,
            amount: 50_000,
            ..Default::default()
        })
        .expect("plată");
    // Ștergem doar cheltuiala, ca plățile să rămână active.
    let conn = db.conn().expect("conexiune");
    conn.execute(
        "UPDATE expenses SET deleted_at = datetime('now') WHERE id = ?1",
        [expense.id],
    )
    .expect("ștergere cheltuială");
    drop(conn);

    assert!(matches!(
        expenses.update_payment(
            payment.id,
            &ExpensePaymentPatch {
                amount: Some(60_000),
                ..Default::default()
            }
        ),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        expenses.mark_payment_paid(payment.id, Some("2027-02-01")),
        Err(AppError::Validation { .. })
    ));
    assert!(expenses
        .list(&ExpenseFilter::default())
        .expect("listă")
        .is_empty());
}

#[test]
fn guest_list_unaffected_by_restore_fixes() {
    let db = db();
    seed(&db);
    let guests = SqliteGuestRepo::new(&db);
    guests
        .create(&NewGuest {
            name: Some("Ion".into()),
            ..Default::default()
        })
        .expect("invitat");
    assert_eq!(
        guests.list(&GuestFilter::default()).expect("listă").len(),
        1
    );
}

