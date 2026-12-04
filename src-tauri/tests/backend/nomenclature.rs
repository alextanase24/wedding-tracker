use super::support::*;

use app_lib::db::Db;
use app_lib::error::AppError;
use app_lib::models::{InvitationPatch, NewGuest, NewNomenclature, NomenclaturePatch};
use app_lib::repos::{
    GuestRepo,
    InvitationRepo,
    NomenclatureRepo,
    SqliteGuestRepo,
    SqliteInvitationRepo,
    SqliteNomenclatureRepo,
};
use app_lib::validation::validate_kind;

#[test]
fn create_rejects_invalid_label_and_color() {
    let db = test_db();
    let repo = SqliteNomenclatureRepo::new(&db);

    let empty_label = NewNomenclature {
        kind: "guest_type".into(),
        code: "test".into(),
        label: "   ".into(),
        color: None,
        sort_order: None,
    };
    assert!(matches!(
        repo.create(&empty_label),
        Err(AppError::Validation { .. })
    ));

    let bad_color = NewNomenclature {
        kind: "guest_type".into(),
        code: "test".into(),
        label: "Test".into(),
        color: Some("roșu".into()),
        sort_order: None,
    };
    assert!(matches!(
        repo.create(&bad_color),
        Err(AppError::Validation { .. })
    ));

    let good_color = NewNomenclature {
        kind: "guest_type".into(),
        code: "test".into(),
        label: "  Test  ".into(),
        color: Some("#a1b2c3".into()),
        sort_order: None,
    };
    let created = repo.create(&good_color).expect("creare validă");
    assert_eq!(created.label, "Test");
    assert_eq!(created.color.as_deref(), Some("#a1b2c3"));
    assert!(!created.is_system);
}

#[test]
fn create_rejects_duplicate_code_per_kind() {
    let db = test_db();
    let repo = SqliteNomenclatureRepo::new(&db);
    let duplicate = NewNomenclature {
        kind: "side".into(),
        code: "mire".into(),
        label: "Duplicat".into(),
        color: None,
        sort_order: None,
    };
    assert!(matches!(
        repo.create(&duplicate),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn system_rows_cannot_be_deleted_and_allow_rename_only() {
    let db = test_db();
    let repo = SqliteNomenclatureRepo::new(&db);
    let system_row = repo
        .list(Some("side"))
        .expect("listă laturi")
        .into_iter()
        .next()
        .expect("rând de sistem");

    assert!(matches!(
        repo.soft_delete(system_row.id),
        Err(AppError::SystemRow { .. })
    ));

    let renamed = repo
        .update(
            system_row.id,
            &NomenclaturePatch {
                label: Some(Some("Mire".into())),
                color: None,
                sort_order: None,
            },
        )
        .expect("redenumire rând de sistem");
    assert_eq!(renamed.label, "Mire");

    assert!(matches!(
        repo.update(
            system_row.id,
            &NomenclaturePatch {
                label: None,
                color: Some(Some("#ffffff".into())),
                sort_order: None,
            },
        ),
        Err(AppError::SystemRow { .. })
    ));
}

#[test]
fn delete_blocked_by_usage_registry() {
    static REGISTRY: &[(&str, &str)] = &[("test_guest_refs", "nomenclature_id")];
    let db = test_db();
    {
        let conn = db.conn().expect("conexiune");
        conn.execute_batch(
            "CREATE TABLE test_guest_refs (nomenclature_id INTEGER NOT NULL, deleted_at TEXT)",
        )
        .expect("tabel de referință");
    }
    let repo = SqliteNomenclatureRepo::with_registry(&db, REGISTRY);
    let created = repo
        .create(&NewNomenclature {
            kind: "guest_type".into(),
            code: "custom".into(),
            label: "Personalizat".into(),
            color: None,
            sort_order: None,
        })
        .expect("creare");

    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "INSERT INTO test_guest_refs (nomenclature_id) VALUES (?1)",
            [created.id],
        )
        .expect("referință inserată");
    }

    assert_eq!(repo.usage_count(created.id).expect("număr utilizări"), 1);
    match repo.soft_delete(created.id) {
        Err(AppError::InUse { count, .. }) => assert_eq!(count, 1),
        other => panic!("ștergerea trebuia blocată, rezultat: {other:?}"),
    }

    {
        let conn = db.conn().expect("conexiune");
        conn.execute("DELETE FROM test_guest_refs", [])
            .expect("referințe șterse");
    }
    repo.soft_delete(created.id).expect("ștergere permisă");
}

/// Creează o valoare simplă de nomenclator și întoarce identificatorul.
fn make_nom(
    repo: &SqliteNomenclatureRepo<'_>,
    kind: &str,
    code: &str,
    sort_order: Option<i64>,
) -> i64 {
    repo.create(&NewNomenclature {
        kind: kind.into(),
        code: code.into(),
        label: code.into(),
        color: None,
        sort_order,
    })
    .expect("creare nomenclator")
    .id
}

/// Golește un tip de nomenclator, ca testul să pornească de la o listă goală.
fn clear_kind(db: &Db, kind: &str) {
    let conn = db.conn().expect("conexiune");
    conn.execute("DELETE FROM nomenclature WHERE kind = ?1", [kind])
        .expect("golire tip");
}

/// Identificatorii valorilor active ale unui tip, în ordinea afișării.
fn live_ids(repo: &SqliteNomenclatureRepo<'_>, kind: &str) -> Vec<i64> {
    repo.list(Some(kind))
        .expect("listă tip")
        .into_iter()
        .map(|row| row.id)
        .collect()
}

/// Ordinele de afișare ale valorilor active ale unui tip.
fn live_orders(repo: &SqliteNomenclatureRepo<'_>, kind: &str) -> Vec<i64> {
    repo.list(Some(kind))
        .expect("listă tip")
        .into_iter()
        .map(|row| row.sort_order)
        .collect()
}

#[test]
fn list_usage_count_counts_only_live_references() {
    static REGISTRY: &[(&str, &str)] = &[("test_guest_refs", "nomenclature_id")];
    let db = test_db();
    {
        let conn = db.conn().expect("conexiune");
        conn.execute_batch(
            "CREATE TABLE test_guest_refs (nomenclature_id INTEGER NOT NULL, deleted_at TEXT)",
        )
        .expect("tabel de referință");
    }
    let repo = SqliteNomenclatureRepo::with_registry(&db, REGISTRY);
    let created = make_nom(&repo, "guest_type", "cu_usage", None);
    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "INSERT INTO test_guest_refs (nomenclature_id, deleted_at) \
             VALUES (?1, NULL), (?1, datetime('now'))",
            [created],
        )
        .expect("referințe");
    }

    let listed = repo
        .list(Some("guest_type"))
        .expect("listă")
        .into_iter()
        .find(|row| row.id == created)
        .expect("rând listat");
    assert_eq!(listed.usage_count, 1, "doar rândurile active se numără");
    assert_eq!(repo.usage_count(created).expect("utilizări"), 1);
}

#[test]
fn list_orders_by_kind_and_sort_order() {
    let db = test_db();
    clear_kind(&db, "task_category");
    clear_kind(&db, "drink_type");
    let repo = SqliteNomenclatureRepo::new(&db);
    let a = make_nom(&repo, "task_category", "a", None);
    let b = make_nom(&repo, "task_category", "b", None);
    let c = make_nom(&repo, "task_category", "c", None);
    let other = make_nom(&repo, "drink_type", "alt", None);

    assert_eq!(live_ids(&repo, "task_category"), vec![a, b, c]);

    repo.update(
        b,
        &NomenclaturePatch {
            sort_order: Some(5),
            ..Default::default()
        },
    )
    .expect("reordonare");
    assert_eq!(live_ids(&repo, "task_category"), vec![a, c, b]);
    assert_eq!(live_orders(&repo, "task_category"), vec![1, 2, 3]);

    let rows = repo.list(None).expect("listă completă");
    let keys: Vec<(String, i64)> = rows
        .iter()
        .filter(|row| !row.is_system)
        .map(|row| (row.kind.clone(), row.sort_order))
        .collect();
    let mut sorted = keys.clone();
    sorted.sort();
    assert_eq!(keys, sorted, "listarea respectă tipul și ordinea");
    assert!(keys.contains(&("drink_type".to_string(), 1)));
    assert!(rows.iter().any(|row| row.id == other));
}

#[test]
fn create_with_conflicting_sort_order_stays_gap_free() {
    let db = test_db();
    clear_kind(&db, "task_category");
    let repo = SqliteNomenclatureRepo::new(&db);
    let first = make_nom(&repo, "task_category", "unul", Some(1));
    let second = make_nom(&repo, "task_category", "doi", Some(1));
    let third = make_nom(&repo, "task_category", "trei", Some(1));

    assert_eq!(live_orders(&repo, "task_category"), vec![1, 2, 3]);
    let mut ids = live_ids(&repo, "task_category");
    ids.sort();
    let mut expected = vec![first, second, third];
    expected.sort();
    assert_eq!(ids, expected);
}

#[test]
fn move_swaps_rows_and_no_ops_at_edges() {
    let db = test_db();
    clear_kind(&db, "task_category");
    let repo = SqliteNomenclatureRepo::new(&db);
    let a = make_nom(&repo, "task_category", "a", None);
    let b = make_nom(&repo, "task_category", "b", None);
    let c = make_nom(&repo, "task_category", "c", None);

    repo.move_value(b, "up").expect("mutare sus");
    assert_eq!(live_ids(&repo, "task_category"), vec![b, a, c]);
    assert_eq!(live_orders(&repo, "task_category"), vec![1, 2, 3]);

    repo.move_value(b, "up").expect("mutare sus la margine");
    assert_eq!(live_ids(&repo, "task_category"), vec![b, a, c]);

    repo.move_value(a, "down").expect("mutare jos");
    assert_eq!(live_ids(&repo, "task_category"), vec![b, c, a]);

    repo.move_value(a, "down").expect("mutare jos la margine");
    assert_eq!(live_ids(&repo, "task_category"), vec![b, c, a]);

    repo.move_value(c, "up").expect("mutare sus din nou");
    assert_eq!(live_ids(&repo, "task_category"), vec![c, b, a]);
    assert_eq!(live_orders(&repo, "task_category"), vec![1, 2, 3]);

    assert!(matches!(
        repo.move_value(a, "left"),
        Err(AppError::Validation { .. })
    ));
    let system_row = repo
        .list(Some("side"))
        .expect("listă laturi")
        .into_iter()
        .next()
        .expect("rând de sistem");
    assert!(matches!(
        repo.move_value(system_row.id, "up"),
        Err(AppError::SystemRow { .. })
    ));
}

#[test]
fn delete_closes_gap_in_kind() {
    let db = test_db();
    clear_kind(&db, "task_category");
    let repo = SqliteNomenclatureRepo::new(&db);
    let a = make_nom(&repo, "task_category", "a", None);
    let b = make_nom(&repo, "task_category", "b", None);
    let c = make_nom(&repo, "task_category", "c", None);

    repo.soft_delete(b).expect("ștergere");
    assert_eq!(live_ids(&repo, "task_category"), vec![a, c]);
    assert_eq!(live_orders(&repo, "task_category"), vec![1, 2]);
}

#[test]
fn reassign_delete_repoints_live_and_trash_rows() {
    static REGISTRY: &[(&str, &str)] = &[("test_guest_refs", "nomenclature_id")];
    let db = test_db();
    {
        let conn = db.conn().expect("conexiune");
        conn.execute_batch(
            "CREATE TABLE test_guest_refs (nomenclature_id INTEGER NOT NULL, deleted_at TEXT)",
        )
        .expect("tabel de referință");
    }
    let repo = SqliteNomenclatureRepo::with_registry(&db, REGISTRY);
    clear_kind(&db, "task_category");
    let first = make_nom(&repo, "task_category", "primul", None);
    let source = make_nom(&repo, "task_category", "sursa", None);
    let target = make_nom(&repo, "task_category", "ținta", None);
    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "INSERT INTO test_guest_refs (nomenclature_id, deleted_at) \
             VALUES (?1, NULL), (?1, datetime('now'))",
            [source],
        )
        .expect("referințe");
    }

    repo.reassign_delete(source, target)
        .expect("reasignare și ștergere");

    assert_eq!(live_ids(&repo, "task_category"), vec![first, target]);
    assert_eq!(live_orders(&repo, "task_category"), vec![1, 2]);
    {
        let conn = db.conn().expect("conexiune");
        let target_refs: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM test_guest_refs WHERE nomenclature_id = ?1",
                [target],
                |row| row.get(0),
            )
            .expect("referințe țintă");
        let source_refs: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM test_guest_refs WHERE nomenclature_id = ?1",
                [source],
                |row| row.get(0),
            )
            .expect("referințe sursă");
        let deleted_at: Option<String> = conn
            .query_row(
                "SELECT deleted_at FROM nomenclature WHERE id = ?1",
                [source],
                |row| row.get(0),
            )
            .expect("rând sursă");
        assert_eq!(target_refs, 2, "și rândul din coș este mutat");
        assert_eq!(source_refs, 0);
        assert!(deleted_at.is_some(), "sursa este ștearsă logic");
    }
}

#[test]
fn reassign_delete_rejects_invalid_requests_without_changes() {
    static REGISTRY: &[(&str, &str)] = &[("test_guest_refs", "nomenclature_id")];
    let db = test_db();
    {
        let conn = db.conn().expect("conexiune");
        conn.execute_batch(
            "CREATE TABLE test_guest_refs (nomenclature_id INTEGER NOT NULL, deleted_at TEXT)",
        )
        .expect("tabel de referință");
    }
    let repo = SqliteNomenclatureRepo::with_registry(&db, REGISTRY);
    clear_kind(&db, "task_category");
    let source = make_nom(&repo, "task_category", "sursa", None);
    let same_kind = make_nom(&repo, "task_category", "aceeasi", None);
    let other_kind = make_nom(&repo, "vendor_type", "alt_tip", None);
    let deleted_target = make_nom(&repo, "task_category", "stersa", None);
    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "INSERT INTO test_guest_refs (nomenclature_id, deleted_at) VALUES (?1, NULL)",
            [source],
        )
        .expect("referință");
    }
    repo.soft_delete(deleted_target).expect("ștergere țintă");

    assert!(matches!(
        repo.reassign_delete(source, other_kind),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        repo.reassign_delete(source, source),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        repo.reassign_delete(source, deleted_target),
        Err(AppError::NotFound { .. })
    ));
    let system_row = repo
        .list(Some("side"))
        .expect("listă laturi")
        .into_iter()
        .next()
        .expect("rând de sistem");
    assert!(matches!(
        repo.reassign_delete(system_row.id, same_kind),
        Err(AppError::SystemRow { .. })
    ));

    // Dovada rollback-ului: sursa rămâne activă și referința nu s-a mutat.
    assert!(live_ids(&repo, "task_category").contains(&source));
    let conn = db.conn().expect("conexiune");
    let source_refs: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM test_guest_refs WHERE nomenclature_id = ?1",
            [source],
            |row| row.get(0),
        )
        .expect("referințe sursă");
    assert_eq!(source_refs, 1);
}

#[test]
fn reassign_delete_rejects_missing_target() {
    let db = test_db();
    clear_kind(&db, "task_category");
    let repo = SqliteNomenclatureRepo::new(&db);
    let source = make_nom(&repo, "task_category", "sursa", None);
    let missing = source + 9999;

    assert!(matches!(
        repo.reassign_delete(source, missing),
        Err(AppError::NotFound { .. })
    ));
    assert!(live_ids(&repo, "task_category").contains(&source));
}

#[test]
fn plain_delete_counts_trash_references() {
    static REGISTRY: &[(&str, &str)] = &[("test_guest_refs", "nomenclature_id")];
    let db = test_db();
    {
        let conn = db.conn().expect("conexiune");
        conn.execute_batch(
            "CREATE TABLE test_guest_refs (nomenclature_id INTEGER NOT NULL, deleted_at TEXT)",
        )
        .expect("tabel de referință");
    }
    let repo = SqliteNomenclatureRepo::with_registry(&db, REGISTRY);
    clear_kind(&db, "task_category");
    let only_trash = make_nom(&repo, "task_category", "doar_coș", None);
    let used = make_nom(&repo, "task_category", "folosita", None);
    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "INSERT INTO test_guest_refs (nomenclature_id, deleted_at) VALUES (?1, datetime('now'))",
            [only_trash],
        )
        .expect("referință din coș");
        conn.execute(
            "INSERT INTO test_guest_refs (nomenclature_id, deleted_at) \
             VALUES (?1, NULL), (?1, datetime('now'))",
            [used],
        )
        .expect("referințe amestecate");
    }

    // Referințele din coș contează și ele la blocarea ștergerii.
    match repo.soft_delete(only_trash) {
        Err(AppError::InUse { count, .. }) => assert_eq!(count, 1, "referința din coș contează"),
        other => panic!("ștergerea trebuia blocată, rezultat: {other:?}"),
    }
    match repo.soft_delete(used) {
        Err(AppError::InUse { count, .. }) => assert_eq!(count, 2, "coșul și activul contează"),
        other => panic!("ștergerea trebuia blocată, rezultat: {other:?}"),
    }
}

#[test]
fn nomenclature_delete_blocked_with_usage_count() {
    let db = test_db();
    seed_events(&db);
    let guests = SqliteGuestRepo::new(&db);
    let inv = SqliteInvitationRepo::new(&db);
    let repo = SqliteNomenclatureRepo::new(&db);

    // Valori ne-sistem pentru fiecare coloană referențiată.
    let custom_type = repo
        .create(&NewNomenclature {
            kind: "guest_type".into(),
            code: "custom_type".into(),
            label: "Tip custom".into(),
            color: None,
            sort_order: None,
        })
        .expect("tip custom");
    let custom_side = repo
        .create(&NewNomenclature {
            kind: "side".into(),
            code: "custom_side".into(),
            label: "Parte custom".into(),
            color: None,
            sort_order: None,
        })
        .expect("parte custom");
    let custom_status = repo
        .create(&NewNomenclature {
            kind: "invitation_status".into(),
            code: "custom_status".into(),
            label: "Status custom".into(),
            color: None,
            sort_order: None,
        })
        .expect("status custom");
    let custom_channel = repo
        .create(&NewNomenclature {
            kind: "invitation_channel".into(),
            code: "custom_channel".into(),
            label: "Canal custom".into(),
            color: None,
            sort_order: None,
        })
        .expect("canal custom");

    let guest = guests
        .create(&NewGuest {
            name: Some("Cu referințe".into()),
            guest_type_id: Some(custom_type.id),
            side_id: Some(custom_side.id),
            event_ids: vec![event_id(&db, "Nuntă")],
            ..Default::default()
        })
        .expect("invitat");
    let invitation = inv.list_for_guest(guest.id).expect("invitații").remove(0);
    inv.update(
        invitation.id,
        &InvitationPatch {
            status_id: Some(custom_status.id),
            channel_id: Some(Some(custom_channel.id)),
            ..Default::default()
        },
    )
    .expect("set status+channel");

    // Fiecare coloană referențiată raportează o utilizare și blochează ștergerea.
    for id in [custom_type.id, custom_side.id, custom_status.id, custom_channel.id] {
        assert_eq!(repo.usage_count(id).expect("utilizări"), 1);
        match repo.soft_delete(id) {
            Err(AppError::InUse { count, .. }) => assert_eq!(count, 1),
            other => panic!("trebuia blocat pentru id {id}, rezultat: {other:?}"),
        }
    }
}

#[test]
fn nomenclature_delete_and_create_roll_back_on_early_return() {
    static REGISTRY: &[(&str, &str)] = &[("test_guest_refs", "nomenclature_id")];
    let db = test_db();
    {
        let conn = db.conn().expect("conexiune");
        conn.execute_batch(
            "CREATE TABLE test_guest_refs (nomenclature_id INTEGER NOT NULL, deleted_at TEXT)",
        )
        .expect("tabel de referință");
    }
    let repo = SqliteNomenclatureRepo::with_registry(&db, REGISTRY);
    let created = repo
        .create(&NewNomenclature {
            kind: "guest_type".into(),
            code: "rollback".into(),
            label: "Rollback".into(),
            color: None,
            sort_order: None,
        })
        .expect("creare");
    {
        let conn = db.conn().expect("conexiune");
        conn.execute(
            "INSERT INTO test_guest_refs (nomenclature_id) VALUES (?1)",
            [created.id],
        )
        .expect("referință inserată");
    }

    // Calea InUse iese din tranzacție fără commit: rândul rămâne activ.
    assert!(matches!(
        repo.soft_delete(created.id),
        Err(AppError::InUse { count: 1, .. })
    ));
    let active = repo
        .list(Some("guest_type"))
        .expect("listă")
        .into_iter()
        .any(|value| value.id == created.id);
    assert!(active, "rândul nu trebuie șters după rollback");

    // Calea de duplicat iese din tranzacție fără commit: nu apare un rând nou.
    let before = repo.list(Some("guest_type")).expect("listă").len();
    assert!(matches!(
        repo.create(&NewNomenclature {
            kind: "guest_type".into(),
            code: "rollback".into(),
            label: "Duplicat".into(),
            color: None,
            sort_order: None,
        }),
        Err(AppError::Validation { .. })
    ));
    assert_eq!(repo.list(Some("guest_type")).expect("listă").len(), before);
}

#[test]
fn nomenclature_kind_code_label_and_color_rules() {
    let db = test_db();
    let repo = SqliteNomenclatureRepo::new(&db);

    assert!(matches!(
        repo.create(&NewNomenclature {
            kind: "test_kind".into(),
            code: "cod".into(),
            label: "Etichetă".into(),
            color: None,
            sort_order: None,
        }),
        Err(AppError::Validation { .. })
    ));

    let label_at_limit = repo
        .create(&NewNomenclature {
            kind: "guest_type".into(),
            code: "eticheta_lunga".into(),
            label: "e".repeat(80),
            color: None,
            sort_order: None,
        })
        .expect("etichetă la limită");
    assert_eq!(label_at_limit.label.chars().count(), 80);
    assert!(matches!(
        repo.create(&NewNomenclature {
            kind: "guest_type".into(),
            code: "eticheta_prea_lunga".into(),
            label: "e".repeat(81),
            color: None,
            sort_order: None,
        }),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        repo.update(
            label_at_limit.id,
            &NomenclaturePatch {
                label: Some(Some("e".repeat(81))),
                ..Default::default()
            },
        ),
        Err(AppError::Validation { .. })
    ));

    assert!(repo
        .create(&NewNomenclature {
            kind: "guest_type".into(),
            code: "c".repeat(80),
            label: "Cod la limită".into(),
            color: None,
            sort_order: None,
        })
        .is_ok());
    assert!(matches!(
        repo.create(&NewNomenclature {
            kind: "guest_type".into(),
            code: "c".repeat(81),
            label: "Cod prea lung".into(),
            color: None,
            sort_order: None,
        }),
        Err(AppError::Validation { .. })
    ));

    let colored = repo
        .create(&NewNomenclature {
            kind: "guest_type".into(),
            code: "culoare_buna".into(),
            label: "Culoare".into(),
            color: Some("#AbCdEf".into()),
            sort_order: None,
        })
        .expect("culoare validă");
    assert_eq!(colored.color.as_deref(), Some("#abcdef"));
    for color in ["#fff", "#abcdefaa", "abcdef"] {
        assert!(
            matches!(
                repo.create(&NewNomenclature {
                    kind: "guest_type".into(),
                    code: "culoare_rea".into(),
                    label: "Culoare rea".into(),
                    color: Some(color.into()),
                    sort_order: None,
                }),
                Err(AppError::Validation { .. })
            ),
            "culoarea {color:?} trebuia respinsă"
        );
    }
}

#[test]
fn nomenclature_reorder_rewrites_order_and_leaves_other_kinds_alone() {
    let db = test_db();
    let repo = SqliteNomenclatureRepo::new(&db);
    clear_kind(&db, "guest_type");
    clear_kind(&db, "side");
    let first = make_nom(&repo, "guest_type", "first", None);
    let second = make_nom(&repo, "guest_type", "second", None);
    let third = make_nom(&repo, "guest_type", "third", None);
    let other = make_nom(&repo, "side", "other", None);

    let reordered = repo
        .reorder("guest_type", &[third, first, second])
        .expect("reordonare");
    assert_eq!(
        reordered.iter().map(|row| row.id).collect::<Vec<i64>>(),
        vec![third, first, second]
    );
    assert_eq!(live_ids(&repo, "guest_type"), vec![third, first, second]);
    assert_eq!(live_orders(&repo, "guest_type"), vec![0, 1, 2]);
    assert_eq!(live_ids(&repo, "side"), vec![other]);
}

#[test]
fn nomenclature_reorder_rejects_bad_lists_without_changes() {
    let db = test_db();
    let repo = SqliteNomenclatureRepo::new(&db);
    clear_kind(&db, "guest_type");
    clear_kind(&db, "side");
    let first = make_nom(&repo, "guest_type", "first", None);
    let second = make_nom(&repo, "guest_type", "second", None);
    let foreign = make_nom(&repo, "side", "foreign", None);
    let trashed = make_nom(&repo, "guest_type", "trashed", None);
    repo.soft_delete(trashed).expect("ștergere");

    // Listă incompletă, identificator străin, duplicat și rând șters sunt respinse.
    let bad_lists = [
        vec![first],
        vec![second, foreign],
        vec![first, first],
        vec![first, trashed],
    ];
    for bad in bad_lists {
        assert!(
            matches!(
                repo.reorder("guest_type", &bad),
                Err(AppError::Validation { .. })
            ),
            "lista {bad:?} trebuie respinsă"
        );
    }

    // Ordinea a rămas neatinsă după respingeri.
    assert_eq!(live_ids(&repo, "guest_type"), vec![first, second]);
    assert_eq!(live_ids(&repo, "side"), vec![foreign]);
}

#[test]
fn nomenclature_reorder_empty_list_on_empty_kind_is_ok() {
    let db = test_db();
    let repo = SqliteNomenclatureRepo::new(&db);
    clear_kind(&db, "guest_type");

    let reordered = repo.reorder("guest_type", &[]).expect("reordonare goală");
    assert!(reordered.is_empty());
    assert!(live_ids(&repo, "guest_type").is_empty());
}

#[test]
fn validate_kind_accepts_group_and_rejects_unknown() {
    assert_eq!(validate_kind("group").expect("tip acceptat"), "group");
    assert!(matches!(
        validate_kind("unknown_kind"),
        Err(AppError::Validation { .. })
    ));
}
