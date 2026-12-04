use app_lib::db::Db;
use app_lib::models::{NewEvent, NewItineraryItem};
use app_lib::repos::{EventRepo, SqliteEventRepo, SqliteItineraryRepo};

/// Deschide o bază de date în memorie cu migrările aplicate.
pub(super) fn test_db() -> Db {
    Db::in_memory().expect("baza de date în memorie trebuie să se deschidă")
}

/// Creează cele două evenimente folosite de teste (fosta seed-are demo).
pub(super) fn seed_events(db: &Db) {
    let repo = SqliteEventRepo::new(db);
    repo.create(&NewEvent {
        name: "Cununie".into(),
        date: Some("2027-09-24".into()),
        is_estimated: true,
        ..Default::default()
    })
    .expect("eveniment Cununie");
    repo.create(&NewEvent {
        name: "Nuntă".into(),
        date: Some("2028-09-23".into()),
        is_estimated: true,
        ..Default::default()
    })
    .expect("eveniment Nuntă");
}

/// Identificatorul unei valori de nomenclator după tip și cod.
pub(super) fn nom_id(db: &Db, kind: &str, code: &str) -> i64 {
    let conn = db.conn().expect("conexiune");
    conn.query_row(
        "SELECT id FROM nomenclature WHERE kind = ?1 AND code = ?2",
        [kind, code],
        |row| row.get(0),
    )
    .expect("id nomenclator")
}

/// Identificatorul unui eveniment după nume.
pub(super) fn event_id(db: &Db, name: &str) -> i64 {
    let conn = db.conn().expect("conexiune");
    conn.query_row("SELECT id FROM events WHERE name = ?1", [name], |row| {
        row.get(0)
    })
    .expect("id eveniment")
}

/// Repository-ul de program peste baza de date dată.
pub(super) fn itinerary_repo(db: &Db) -> SqliteItineraryRepo<'_> {
    SqliteItineraryRepo::new(db)
}

/// Punct de program minimal, atașat evenimentului dat.
pub(super) fn new_item(event_id: i64, title: &str, start_time: Option<&str>) -> NewItineraryItem {
    NewItineraryItem {
        event_id,
        title: title.into(),
        start_time: start_time.map(str::to_string),
        ..Default::default()
    }
}

/// Punct de program minimal, cu ziua și ora date.
pub(super) fn dated_item(
    event_id: i64,
    title: &str,
    day: Option<&str>,
    start_time: Option<&str>,
) -> NewItineraryItem {
    NewItineraryItem {
        event_id,
        title: title.into(),
        day_date: day.map(str::to_string),
        start_time: start_time.map(str::to_string),
        ..Default::default()
    }
}

/// Identificatorii punctelor, în ordinea primită.
pub(super) fn item_ids(items: &[app_lib::models::ItineraryItem]) -> Vec<i64> {
    items.iter().map(|item| item.id).collect()
}
