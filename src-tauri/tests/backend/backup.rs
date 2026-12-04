//! Teste pentru exportul și importul complet al bazei de date.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};

use rusqlite::Connection;

use app_lib::db::Db;
use app_lib::error::AppError;
use app_lib::models::{GuestFilter, NewEvent, NewGuest};
use app_lib::repos::{EventRepo, GuestRepo, SqliteEventRepo, SqliteGuestRepo};

/// Director temporar, șters la sfârșitul testului.
struct TempDir {
    path: PathBuf,
}

impl TempDir {
    fn new(tag: &str) -> Self {
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let unique = COUNTER.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "wt-import-{tag}-{}-{unique}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(&path).expect("director temporar");
        Self { path }
    }

    fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

/// Deschide o bază de date pe fișier în directorul temporar.
fn file_db(dir: &TempDir) -> Db {
    Db::open(&dir.path().join("app.db")).expect("baza de date pe fișier")
}

/// Inserează un eveniment și un invitat, întorcând identificatorii lor.
fn seed(db: &Db) -> (i64, i64) {
    let event = SqliteEventRepo::new(db)
        .create(&NewEvent {
            name: "Cununie".into(),
            date: Some("2027-09-24".into()),
            ..Default::default()
        })
        .expect("eveniment");
    let guest = SqliteGuestRepo::new(db)
        .create(&NewGuest {
            name: Some("Ana".into()),
            event_ids: vec![event.id],
            ..Default::default()
        })
        .expect("invitat");
    (event.id, guest.id)
}

/// Numele fișierelor de copie de siguranță din directorul dat.
fn backup_names(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .expect("director copii de siguranță")
        .flatten()
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .collect();
    names.sort();
    names
}

#[test]
fn export_then_import_restores_snapshot() {
    let dir = TempDir::new("roundtrip");
    let db = file_db(&dir);
    let (event_id, guest_id) = seed(&db);

    let export = dir.path().join("export.db");
    db.export_to(&export).expect("export");

    let event_repo = SqliteEventRepo::new(&db);
    event_repo
        .create(&NewEvent {
            name: "Nuntă".into(),
            ..Default::default()
        })
        .expect("al doilea eveniment");
    assert_eq!(event_repo.list().expect("listă înainte de import").len(), 2);

    let report = db.replace_from(&export).expect("import");

    let events = event_repo.list().expect("listă după import");
    assert_eq!(events.len(), 1, "revine la instantaneul exportat");
    assert_eq!(events[0].id, event_id);
    let guests = SqliteGuestRepo::new(&db)
        .list(&GuestFilter::default())
        .expect("invitați după import");
    assert_eq!(guests.len(), 1);
    assert_eq!(guests[0].id, guest_id);

    let version: i64 = db
        .conn()
        .expect("conexiune")
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .expect("versiune schemă");
    assert_eq!(report.schema_version, version);
    assert_eq!(report.backups_kept, 1);
    assert_eq!(backup_names(&dir.path().join("backups")).len(), 1);

    event_repo
        .create(&NewEvent {
            name: "Botez".into(),
            ..Default::default()
        })
        .expect("scriere după import");
}

#[test]
fn import_rejects_invalid_files_and_keeps_db_working() {
    let dir = TempDir::new("reject");
    let db = file_db(&dir);
    seed(&db);
    let event_repo = SqliteEventRepo::new(&db);

    let text = dir.path().join("not-a-database.db");
    fs::write(&text, "acesta nu este un fișier SQLite").expect("fișier text");
    assert!(
        matches!(db.replace_from(&text), Err(AppError::Validation { .. })),
        "un fișier text trebuie respins"
    );
    assert_eq!(event_repo.list().expect("listă după respingere").len(), 1);

    let newer = dir.path().join("newer.db");
    {
        let other = Db::open(&newer).expect("bază de date nouă");
        let connection = other.conn().expect("conexiune");
        connection
            .execute_batch(
                "PRAGMA user_version = 999; \
                 PRAGMA wal_checkpoint(TRUNCATE); \
                 PRAGMA journal_mode = DELETE;",
            )
            .expect("versiune mai nouă");
    }
    assert!(
        matches!(db.replace_from(&newer), Err(AppError::Validation { .. })),
        "o versiune de schemă mai nouă trebuie respinsă"
    );

    let missing = dir.path().join("missing-tables.db");
    {
        let connection = Connection::open(&missing).expect("bază de date goală");
        connection
            .execute_batch("CREATE TABLE doar_o_tabela (id INTEGER);")
            .expect("tabelă");
    }
    assert!(
        matches!(db.replace_from(&missing), Err(AppError::Validation { .. })),
        "un fișier fără tabelele aplicației trebuie respins"
    );

    assert_eq!(event_repo.list().expect("listă finală").len(), 1);
    event_repo
        .create(&NewEvent {
            name: "Nuntă".into(),
            ..Default::default()
        })
        .expect("baza de date rămâne utilizabilă");
    assert_eq!(event_repo.list().expect("listă după scriere").len(), 2);
}

#[test]
fn backups_are_created_and_pruned_to_five() {
    let dir = TempDir::new("prune");
    let db = file_db(&dir);
    seed(&db);

    let export = dir.path().join("export.db");
    db.export_to(&export).expect("export");

    let mut last_report = None;
    for _ in 0..7 {
        last_report = Some(db.replace_from(&export).expect("import repetat"));
    }

    let backups = backup_names(&dir.path().join("backups"));
    assert_eq!(backups.len(), 5, "se păstrează doar cele mai noi 5 copii");
    assert_eq!(last_report.expect("raport").backups_kept, 5);

    let _ = Db::open(&dir.path().join("app.db")).expect("baza de date rămâne validă");
}
