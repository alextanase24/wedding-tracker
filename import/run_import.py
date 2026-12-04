"""Aplică o singură dată import/import_nunta.sql în baza SQLite a aplicației."""

import os
import sqlite3
import sys
from pathlib import Path

APP_DIR = "com.weddingtracker.app"
DB_NAME = "wedding-tracker.db"
MARKER = "import_nunta_v1"
DEFAULT_SQL = Path(__file__).resolve().parent / "import_nunta.sql"


def find_db_path() -> Path:
    if sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    elif sys.platform == "win32":
        appdata = os.environ.get("APPDATA")
        if not appdata:
            raise RuntimeError(
                "Variabila de mediu APPDATA lipsește; rulează scriptul dintr-o sesiune Windows normală."
            )
        base = Path(appdata)
    else:
        base = Path.home() / ".local" / "share"
    return base / APP_DIR / DB_NAME


def apply(db_path: Path, sql_path: Path) -> str:
    script = Path(sql_path).read_text(encoding="utf-8")
    conn = sqlite3.connect(db_path)
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        settings = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='app_settings'"
        ).fetchone()
        if not settings:
            raise RuntimeError("Tabela app_settings lipsește; baza de date nu este inițializată.")
        marker = conn.execute("SELECT 1 FROM app_settings WHERE key=?", (MARKER,)).fetchone()
        if marker:
            return "already"
        try:
            conn.executescript(script)
            conn.commit()
            marker = conn.execute("SELECT 1 FROM app_settings WHERE key=?", (MARKER,)).fetchone()
            if not marker:
                raise RuntimeError(f"Markerul {MARKER} lipsește după import.")
        except Exception:
            conn.rollback()
            raise
        return "imported"
    finally:
        conn.close()


def main(argv: list[str]) -> int:
    try:
        db_path = Path(argv[0]) if argv else find_db_path()
    except RuntimeError as error:
        print(error)
        return 2
    sql_path = Path(argv[1]) if len(argv) > 1 else DEFAULT_SQL
    if not db_path.exists():
        print(f"Baza de date nu există: {db_path}")
        print("Deschide aplicația o dată pentru a crea baza de date, apoi rulează din nou.")
        return 2
    try:
        result = apply(db_path, sql_path)
    except sqlite3.Error as error:
        print(f"Importul a eșuat: {error}")
        return 3
    if result == "imported":
        print("Import aplicat.")
    else:
        print("Deja importat; nu s-a modificat nimic.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
