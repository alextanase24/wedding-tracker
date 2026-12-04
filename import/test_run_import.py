import re
import sqlite3
import tempfile
import unittest
from pathlib import Path

from run_import import apply
from xlsx_fixture import write_fixture
from xlsx_to_sql import build_sql

ROOT = Path(__file__).resolve().parent.parent


def fixture_sql() -> str:
    with tempfile.TemporaryDirectory() as td:
        return build_sql(write_fixture(Path(td) / "fixture.xlsx"))


SQL_SCRIPT = fixture_sql()


def normalized(title: str) -> str:
    return re.sub(r"\s+", " ", title).strip().casefold()


def make_db(directory: Path, event_name: str | None = None) -> Path:
    db = directory / "t.db"
    conn = sqlite3.connect(db)
    conn.execute("PRAGMA foreign_keys=ON")
    for mig in sorted((ROOT / "src-tauri/src/migrations").glob("*.sql")):
        conn.executescript(mig.read_text(encoding="utf-8"))
    if event_name:
        cursor = conn.execute("INSERT INTO events (name) VALUES (?)", (event_name,))
        conn.execute(
            "INSERT INTO app_settings (key, value) VALUES ('last_event_id', ?)",
            (str(cursor.lastrowid),),
        )
    conn.commit()
    conn.close()
    return db


def table_counts(conn: sqlite3.Connection) -> dict[str, int]:
    tables = (
        "guests",
        "invitations",
        "tasks",
        "expenses",
        "expense_payments",
        "nomenclature",
        "events",
        "app_settings",
        "itinerary_items",
    )
    return {table: conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] for table in tables}


class ApplyTest(unittest.TestCase):
    def test_import_reflects_current_reality(self):
        with tempfile.TemporaryDirectory() as td:
            db = make_db(Path(td))
            sql = Path(td) / "i.sql"
            sql.write_text(SQL_SCRIPT, encoding="utf-8")
            self.assertEqual(apply(db, sql), "imported")
            self.assertEqual(apply(db, sql), "already")
            conn = sqlite3.connect(db)
            event_id = conn.execute(
                "SELECT id FROM events WHERE deleted_at IS NULL ORDER BY id LIMIT 1"
            ).fetchone()[0]
            self.assertEqual(
                conn.execute("SELECT COUNT(*) FROM guests WHERE plus_one_of IS NULL").fetchone()[0],
                5,
            )
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM guests").fetchone()[0], 7)
            self.assertEqual(
                conn.execute("SELECT COUNT(*) FROM guests WHERE plus_one_of IS NOT NULL").fetchone()[0],
                2,
            )
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM invitations").fetchone()[0], 5)
            self.assertEqual(
                conn.execute(
                    "SELECT COUNT(*) FROM invitations WHERE event_id != ? OR deleted_at IS NOT NULL",
                    (event_id,),
                ).fetchone()[0],
                0,
            )
            self.assertEqual(
                conn.execute(
                    "SELECT COUNT(*) FROM invitations i JOIN guests g ON g.id = i.guest_id "
                    "WHERE g.plus_one_of IS NOT NULL"
                ).fetchone()[0],
                0,
            )
            self.assertEqual(
                conn.execute(
                    "SELECT COUNT(*) FROM guests g WHERE g.plus_one_of IS NULL AND NOT EXISTS "
                    "(SELECT 1 FROM invitations i WHERE i.guest_id = g.id AND i.deleted_at IS NULL)"
                ).fetchone()[0],
                0,
            )
            titles = [
                row[0]
                for row in conn.execute(
                    "SELECT title FROM tasks WHERE deleted_at IS NULL AND event_id IS NULL"
                )
            ]
            self.assertEqual(titles, [])
            titles = [
                row[0]
                for row in conn.execute("SELECT title FROM tasks WHERE deleted_at IS NULL")
            ]
            self.assertEqual(len(titles), 3)
            self.assertEqual(len({normalized(title) for title in titles}), 3)
            self.assertEqual(
                conn.execute("SELECT COUNT(*) FROM expenses").fetchone()[0], 3
            )
            self.assertEqual(
                conn.execute(
                    "SELECT COUNT(*) FROM expenses WHERE event_id IS NULL OR event_id != ?",
                    (event_id,),
                ).fetchone()[0],
                0,
            )
            self.assertEqual(
                conn.execute("SELECT SUM(estimated_amount) FROM expenses").fetchone()[0], 780000
            )
            self.assertEqual(
                conn.execute(
                    "SELECT COUNT(*) FROM expenses WHERE typeof(estimated_amount) != 'integer'"
                ).fetchone()[0],
                0,
            )
            self.assertEqual(
                conn.execute("SELECT COUNT(*) FROM tasks WHERE event_id != ?", (event_id,)).fetchone()[0],
                0,
            )
            self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])
            self.assertEqual(
                conn.execute("SELECT COUNT(*) FROM guests WHERE name LIKE '%?%'").fetchone()[0], 0
            )
            for host, partner in (
                ("Popescu Ana", "Popescu Ion"),
                ("Marin Elena", "Marin Dan"),
            ):
                linked = conn.execute(
                    "SELECT COUNT(*) FROM guests p JOIN guests h ON p.plus_one_of = h.id "
                    "WHERE h.name=? AND p.name=?",
                    (host, partner),
                ).fetchone()[0]
                self.assertEqual(linked, 1, f"{host} -> {partner}")
            conn.close()

    def test_no_fallback_event_when_live_event_exists(self):
        with tempfile.TemporaryDirectory() as td:
            db = make_db(Path(td), event_name="Cununie")
            sql = Path(td) / "i.sql"
            sql.write_text(SQL_SCRIPT, encoding="utf-8")
            self.assertEqual(apply(db, sql), "imported")
            conn = sqlite3.connect(db)
            names = [row[0] for row in conn.execute("SELECT name FROM events")]
            conn.close()
            self.assertEqual(names, ["Cununie"])

    def test_fallback_event_created_on_empty_db(self):
        with tempfile.TemporaryDirectory() as td:
            db = make_db(Path(td))
            sql = Path(td) / "i.sql"
            sql.write_text(SQL_SCRIPT, encoding="utf-8")
            self.assertEqual(apply(db, sql), "imported")
            conn = sqlite3.connect(db)
            names = [row[0] for row in conn.execute("SELECT name FROM events")]
            conn.close()
            self.assertEqual(names, ["Nuntă"])

    def test_binds_preexisting_named_event(self):
        with tempfile.TemporaryDirectory() as td:
            db = make_db(Path(td), event_name="Nunta Mire si Mireasa")
            sql = Path(td) / "i.sql"
            sql.write_text(SQL_SCRIPT, encoding="utf-8")
            self.assertEqual(apply(db, sql), "imported")
            conn = sqlite3.connect(db)
            event_id = conn.execute(
                "SELECT CAST(value AS INTEGER) FROM app_settings WHERE key='last_event_id'"
            ).fetchone()[0]
            for table in ("expenses", "tasks", "invitations"):
                self.assertEqual(
                    conn.execute(
                        f"SELECT COUNT(*) FROM {table} WHERE event_id IS NULL OR event_id != ?",
                        (event_id,),
                    ).fetchone()[0],
                    0,
                    table,
                )
            conn.close()

    def test_raw_sql_is_idempotent(self):
        with tempfile.TemporaryDirectory() as td:
            db = make_db(Path(td))
            conn = sqlite3.connect(db)
            conn.executescript(SQL_SCRIPT)
            first = table_counts(conn)
            conn.executescript(SQL_SCRIPT)
            second = table_counts(conn)
            conn.close()
            self.assertEqual(first, second)
            self.assertEqual(second["guests"], 7)
            self.assertEqual(second["invitations"], 5)
            self.assertEqual(second["tasks"], 3)
            self.assertEqual(second["expenses"], 3)


if __name__ == "__main__":
    unittest.main()
