use super::support::*;

use app_lib::db::Db;
use app_lib::error::AppError;
use app_lib::models::NewEvent;
use app_lib::repos::{
    EventRepo,
    NomenclatureRepo,
    SettingsRepo,
    SqliteEventRepo,
    SqliteNomenclatureRepo,
    SqliteSettingsRepo,
};
use app_lib::validation::MAX_SETTINGS_VALUE_BYTES;

#[test]
fn migration_applies_all_tables() {
    let db = test_db();
    let conn = db.conn().expect("conexiune validă");
    let mut statement = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .expect("interogare sqlite_master");
    let tables: Vec<String> = statement
        .query_map([], |row| row.get::<_, String>(0))
        .expect("citire tabele")
        .map(|row| row.expect("rând tabel"))
        .collect();

    assert!(tables.contains(&"app_settings".to_string()));
    assert!(tables.contains(&"events".to_string()));
    assert!(tables.contains(&"nomenclature".to_string()));
}

#[test]
fn fresh_db_has_no_events_and_seeded_nomenclature() {
    let db = test_db();
    let events = SqliteEventRepo::new(&db).list().expect("listă evenimente");
    assert!(events.is_empty(), "o instalare nouă pornește fără evenimente");

    let repo = SqliteNomenclatureRepo::new(&db);
    let all = repo.list(None).expect("listă nomenclator");
    let kinds: [(&str, usize); 14] = [
        ("invitation_status", 5),
        ("guest_type", 3),
        ("side", 3),
        ("food_type", 4),
        ("drink_type", 5),
        ("expense_category", 10),
        ("vendor_type", 7),
        ("task_category", 6),
        ("payment_status", 3),
        ("invitation_channel", 5),
        ("payer", 5),
        ("gift_type", 3),
        ("dietary_tag", 5),
        ("group", 3),
    ];
    assert_eq!(all.len(), 67);
    for (kind, expected) in kinds {
        let rows = repo.list(Some(kind)).expect("listă pe tip");
        assert_eq!(rows.len(), expected, "tip {kind}");
        if kind == "group" {
            continue;
        }
        assert!(rows.iter().all(|row| row.is_system));
    }

    let invitation = repo
        .list(Some("invitation_status"))
        .expect("listă status invitație");
    assert_eq!(invitation[0].label, "Ciornă");
    assert_eq!(invitation[0].code, "draft");
    assert_eq!(invitation[4].label, "Neconfirmată");
}

#[test]
fn pragmas_wal_and_foreign_keys() {
    let dir = std::env::temp_dir().join(format!("wedding-tracker-test-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("director temporar");
    let path = dir.join("test.sqlite");
    let _ = std::fs::remove_file(&path);

    let db = Db::open(&path).expect("deschidere bază pe disc");
    let conn = db.conn().expect("conexiune validă");
    let journal: String = conn
        .query_row("PRAGMA journal_mode", [], |row| row.get(0))
        .expect("citire journal_mode");
    let foreign_keys: i64 = conn
        .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
        .expect("citire foreign_keys");
    assert_eq!(journal.to_lowercase(), "wal");
    assert_eq!(foreign_keys, 1);
    drop(conn);

    let memory = test_db();
    let memory_conn = memory.conn().expect("conexiune în memorie");
    let memory_foreign_keys: i64 = memory_conn
        .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
        .expect("citire foreign_keys în memorie");
    assert_eq!(memory_foreign_keys, 1);
    drop(memory_conn);

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn migration_0004_hides_deleted_events() {
    let db = test_db();
    seed_events(&db);
    let conn = db.conn().expect("conexiune");
    let mut statement = conn
        .prepare("PRAGMA table_info(events)")
        .expect("interogare coloane evenimente");
    let columns: Vec<String> = statement
        .query_map([], |row| row.get::<_, String>(1))
        .expect("citire coloane")
        .map(|row| row.expect("coloană"))
        .collect();
    assert!(columns.contains(&"deleted_at".to_string()));
    drop(statement);
    let index: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = 'idx_events_name_live'",
            [],
            |row| row.get(0),
        )
        .expect("index unic pe nume");
    assert_eq!(index, 1);
    drop(conn);

    let repo = SqliteEventRepo::new(&db);
    let created = repo
        .create(&NewEvent {
            name: "Logodnă".into(),
            ..Default::default()
        })
        .expect("creare eveniment");
    repo.soft_delete(created.id).expect("ștergere logică");

    let names: Vec<String> = repo
        .list()
        .expect("listă evenimente")
        .into_iter()
        .map(|event| event.name)
        .collect();
    assert_eq!(names.len(), 2);
    assert!(!names.contains(&"Logodnă".to_string()));
}

#[test]
fn settings_roundtrip() {
    let db = test_db();
    let repo = SqliteSettingsRepo::new(&db);
    assert!(repo.get("theme").expect("citire").is_none());

    repo.set("theme", "50000").expect("scriere");
    assert_eq!(repo.get("theme").expect("citire").as_deref(), Some("50000"));

    repo.set("theme", "60000").expect("suprascriere");
    assert_eq!(repo.get("theme").expect("citire").as_deref(), Some("60000"));

    assert!(matches!(
        repo.set("   ", "x"),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn errors_serialize_with_kind() {
    let json = serde_json::to_string(&AppError::InUse {
        message: "folosit".into(),
        count: 2,
    })
    .expect("serializare");
    assert!(json.contains("\"kind\":\"in_use\""));
    assert!(json.contains("\"count\":2"));
}

#[test]
fn migration_0002_tables_and_channel_seed() {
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
    assert!(tables.contains(&"households".to_string()));
    assert!(tables.contains(&"guests".to_string()));
    assert!(tables.contains(&"invitations".to_string()));
    drop(statement);
    drop(conn);

    let repo = SqliteNomenclatureRepo::new(&db);
    let channels = repo
        .list(Some("invitation_channel"))
        .expect("canale");
    let labels: Vec<&str> = channels.iter().map(|c| c.label.as_str()).collect();
    assert_eq!(labels, vec!["Tipărită", "WhatsApp", "Email", "SMS", "Personal"]);
    assert!(channels.iter().all(|c| c.is_system));
}

#[test]
fn migration_0003_indexes_present() {
    let db = test_db();
    let conn = db.conn().expect("conexiune");
    let mut statement = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' ORDER BY name")
        .expect("sqlite_master");
    let indexes: Vec<String> = statement
        .query_map([], |row| row.get::<_, String>(0))
        .expect("indexuri")
        .map(|row| row.expect("rând"))
        .collect();
    drop(statement);
    drop(conn);
    for expected in [
        "idx_guests_guest_type",
        "idx_guests_side",
        "idx_invitations_status",
        "idx_invitations_channel",
    ] {
        assert!(indexes.contains(&expected.to_string()), "index {expected}");
    }
}

#[test]
fn settings_key_allowlist_and_value_size() {
    let db = test_db();
    let repo = SqliteSettingsRepo::new(&db);

    for key in [
        "theme",
        "scale",
        "i18n",
        "clean_exit",
        "custom_colors_primary",
        "custom_colors_secondary",
        "last_event_id",
    ] {
        repo.set(key, "1").expect("cheie acceptată");
        assert_eq!(repo.get(key).expect("citire").as_deref(), Some("1"));
    }

    for key in ["budget", "", "   ", "other"] {
        assert!(
            matches!(repo.set(key, "1"), Err(AppError::Validation { .. })),
            "cheia {key:?} trebuia respinsă"
        );
    }
    let long_key = "k".repeat(65);
    assert!(matches!(
        repo.set(&long_key, "1"),
        Err(AppError::Validation { .. })
    ));

    repo.set("theme", &"v".repeat(MAX_SETTINGS_VALUE_BYTES))
        .expect("valoare la limită");
    assert!(matches!(
        repo.set("theme", &"v".repeat(MAX_SETTINGS_VALUE_BYTES + 1)),
        Err(AppError::Validation { .. })
    ));
}

#[test]
fn init_sets_busy_timeout() {
    let dir = std::env::temp_dir().join(format!("wedding-tracker-busy-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("director temporar");
    let path = dir.join("busy.sqlite");
    let _ = std::fs::remove_file(&path);
    let db = Db::open(&path).expect("deschidere bază pe disc");
    {
        let conn = db.conn().expect("conexiune validă");
        let timeout: i64 = conn
            .query_row("PRAGMA busy_timeout", [], |row| row.get(0))
            .expect("citire busy_timeout");
        assert_eq!(timeout, 5000);
    }
    let _ = std::fs::remove_dir_all(&dir);

    let memory = test_db();
    let conn = memory.conn().expect("conexiune în memorie");
    let memory_timeout: i64 = conn
        .query_row("PRAGMA busy_timeout", [], |row| row.get(0))
        .expect("citire busy_timeout în memorie");
    assert_eq!(memory_timeout, 5000);
}

#[test]
fn migration_0005_dedupes_existing_active_duplicates() {
    let dir = std::env::temp_dir().join(format!("wedding-tracker-dedupe-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("director temporar");
    let path = dir.join("dedupe.sqlite");
    let _ = std::fs::remove_file(&path);

    // Baza pornește la 0004, apoi o ducem la 0005 cu duplicate active deja prezente.
    {
        let mut conn = rusqlite::Connection::open(&path).expect("conexiune");
        let migrations = rusqlite_migration::Migrations::new(vec![
            rusqlite_migration::M::up(include_str!("../../src/migrations/0001_init.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0002_guests.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0003_indexes.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0004_events.sql")),
        ]);
        migrations.to_latest(&mut conn).expect("migrări până la 0004");
        conn.execute_batch(
            "INSERT INTO households (id, name) VALUES \
             (1, 'Familia Pop'), \
             (2, 'Familia Pop'), \
             (3, 'Familia Pop'), \
             (4, 'Familia Pop (2)');",
        )
        .expect("duplicate active");
    }

    let db = Db::open(&path).expect("deschidere și migrare 0005");
    let conn = db.conn().expect("conexiune");
    let survivors: i64 = conn
        .query_row("SELECT COUNT(*) FROM households", [], |row| row.get(0))
        .expect("rânduri păstrate");
    assert_eq!(survivors, 4, "niciun rând nu se pierde la deduplicare");
    let names: Vec<String> = {
        let mut statement = conn
            .prepare("SELECT name FROM households ORDER BY id")
            .expect("interogare nume");
        let rows = statement
            .query_map([], |row| row.get::<_, String>(0))
            .expect("citire nume")
            .map(|row| row.expect("rând"))
            .collect();
        rows
    };
    assert_eq!(
        names,
        vec![
            "Familia Pop".to_string(),
            "Familia Pop (3)".to_string(),
            "Familia Pop (4)".to_string(),
            "Familia Pop (2)".to_string(),
        ],
        "numele rămân distincte și stabile"
    );
    let index: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = 'idx_households_name_live'",
            [],
            |row| row.get(0),
        )
        .expect("index unic pe nume");
    assert_eq!(index, 1);
    drop(conn);
    drop(db);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn migration_0017_backfills_group_nomenclature() {
    let dir = std::env::temp_dir().join(format!("wedding-tracker-group-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("director temporar");
    let path = dir.join("group.sqlite");
    let _ = std::fs::remove_file(&path);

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
            rusqlite_migration::M::up(include_str!(
                "../../src/migrations/0013_group_nomenclature.sql"
            )),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0014_seating_layout.sql")),
            rusqlite_migration::M::up(include_str!("../../src/migrations/0015_seat_gap.sql")),
            rusqlite_migration::M::up(include_str!(
                "../../src/migrations/0016_table_positions.sql"
            )),
        ]);
        migrations.to_latest(&mut conn).expect("migrări până la 0016");
        conn.execute_batch(
            "INSERT INTO households (id, name) VALUES (1, 'Familia Pop');\
             INSERT INTO guests (id, name, household_id) VALUES (1, 'Ion', 1);",
        )
        .expect("date legacy");
    }

    let db = Db::open(&path).expect("deschidere și migrare 0017");
    let conn = db.conn().expect("conexiune");
    let group_id: i64 = conn
        .query_row(
            "SELECT n.id FROM nomenclature n WHERE n.kind = 'group' AND n.label = 'Familia Pop' \
             AND n.deleted_at IS NULL",
            [],
            |row| row.get(0),
        )
        .expect("grup migrat");
    let is_system: i64 = conn
        .query_row(
            "SELECT is_system FROM nomenclature WHERE id = ?1",
            [group_id],
            |row| row.get(0),
        )
        .expect("rând nomenclator");
    assert_eq!(is_system, 0);
    let guest_group: Option<i64> = conn
        .query_row("SELECT group_id FROM guests WHERE id = 1", [], |row| row.get(0))
        .expect("invitat migrat");
    assert_eq!(guest_group, Some(group_id));
    drop(conn);
    drop(db);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn migration_0008_creates_itinerary_table() {
    let db = test_db();
    let conn = db.conn().expect("conexiune");
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'itinerary_items'",
            [],
            |row| row.get(0),
        )
        .expect("sqlite_master");
    assert_eq!(exists, 1);
}

#[test]
fn migration_0010_creates_gifts_and_seeds_types() {
    let db = test_db();
    let conn = db.conn().expect("conexiune");
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'gifts'",
            [],
            |row| row.get(0),
        )
        .expect("sqlite_master");
    assert_eq!(exists, 1);
    drop(conn);

    let repo = SqliteNomenclatureRepo::new(&db);
    let types = repo.list(Some("gift_type")).expect("tipuri cadou");
    let labels: Vec<&str> = types.iter().map(|row| row.label.as_str()).collect();
    assert_eq!(labels, vec!["Plic cu bani", "Obiect", "Altceva"]);
    assert!(types.iter().all(|row| row.is_system));
}

#[test]
fn migration_0013_seeds_group_rows_as_user_data() {
    let db = test_db();
    let groups = SqliteNomenclatureRepo::new(&db)
        .list(Some("group"))
        .expect("listă grupuri");
    let codes: Vec<&str> = groups.iter().map(|row| row.code.as_str()).collect();
    assert_eq!(codes, vec!["family", "friends", "colleagues"]);
    let labels: Vec<&str> = groups.iter().map(|row| row.label.as_str()).collect();
    assert_eq!(labels, vec!["Familie", "Prieteni", "Colegi"]);
    assert!(groups.iter().all(|row| !row.is_system));
}
