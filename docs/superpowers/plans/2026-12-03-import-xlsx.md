# Import xlsx în wedding-tracker — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Importă datele din `Template_planificare_nunta.xlsx` (invitați, buget, task-uri, checklist, itinerariu) în baza SQLite a aplicației, printr-un script SQL transferabil.

**Architecture:** Un generator Python stdlib citește xlsx-ul și emite `import/import_nunta.sql`. Un runner Python găsește baza de date per OS și aplică SQL-ul tranzacțional, o singură dată (marker în `app_settings`). Zero dependențe externe, zero modificări în codul Rust/Angular.

**Tech Stack:** Python 3 stdlib (`zipfile`, `xml.etree.ElementTree`, `sqlite3`, `unicodedata`, `re`, `pathlib`), SQLite.

**Spec:** design aprobat în conversație (2026-12-03), secțiunile „Ce livrez" / „Ce intră".

## Global Constraints

- UTF-8 fără BOM; diacriticele românești (`ș ț ă î â`) se păstrează neschimbate în label-uri.
- Toate sumele bănești se scriu în DB ×100 (subunități): 20 000 RON → 2000000.
- Un singur marker de import: `app_settings['import_nunta_v1']`. Scriptul e împachetat în `BEGIN IMMEDIATE; ... COMMIT;`. Al doilea run nu modifică nimic și raportează „deja importat".
- Doar stdlib Python. Fără `pip install`, fără `bun add`.
- Nu se modifică `src-tauri/` sau `src/app/`; nu se face bump de versiune.
- Nicio comandă `git commit` fără autorizare explicită.
- Evenimentul țintă: `SELECT id FROM events WHERE name='Nuntă' AND deleted_at IS NULL`; dacă lipsește, se creează cu `date`/`location` NULL.
- Destinații: `guests` (+`plus_one_of`), `nomenclature` kind `group` (is_system=0), `expenses`+`expense_payments`, `tasks`, `itinerary_items`.
- Se ignoră foile Vendors, Tables, Dashboard.

## Review Focus

- Nume cu apostrof (ex. O'Brien) — escaping corect, SQL-ul trebuie să ruleze fără eroare de sintaxă.
- Partener `Tibi ?` / `Agaricius?` — `?` și spațiile se curăță; nu se creează invitat cu nume gol.
- Celule goale și spații finale (ex. `Hendrea Irina `) — `strip()`; celula goală nu devine string `"None"`.
- Diacritice în grupuri/label-uri — UTF-8 corect în tot lanțul xlsx → SQL → DB.
- Rulare dublă — al doilea run nu dublează rânduri și nu aruncă eroare.

---

### Task 1: Generatorul xlsx → SQL

**Files:**
- Create: `import/xlsx_to_sql.py`
- Test: `import/test_xlsx_to_sql.py`

**Interfaces:**
- Consumes: fișierul `Template_planificare_nunta.xlsx` din rădăcina repo-ului.
- Produces: `build_sql(xlsx_path: Path) -> str` — returnează scriptul SQL complet (fără a-l scrie pe disc); `main(argv: list[str]) -> int` — scrie SQL-ul în `import/import_nunta.sql` sau în argumentul dat.

- [ ] **Step 1: Scrie testele care eșuează**

```python
# import/test_xlsx_to_sql.py
import unittest
from pathlib import Path
from xlsx_to_sql import build_sql

XLSX = Path(__file__).resolve().parent.parent / "Template_planificare_nunta.xlsx"

class XlsxToSqlTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sql = build_sql(XLSX)

    def test_counts(self):
        self.assertEqual(self.sql.count("INSERT INTO guests"), N + 22)  # N titulari + 22 parteneri
        self.assertEqual(self.sql.count("INSERT INTO expenses"), 16)
        self.assertEqual(self.sql.count("INSERT INTO tasks"), 36)  # 14 tasks + 22 checklist
        self.assertEqual(self.sql.count("INSERT INTO itinerary_items"), 19)
        self.assertEqual(self.sql.count("INSERT INTO nomenclature"), 19)  # grupuri noi

    def test_money_in_subunits(self):
        self.assertIn("4360000", self.sql)  # total buget 43 600 RON ×100
        self.assertNotIn("estimated_amount = 20000", self.sql)

    def test_sides(self):
        self.assertEqual(self.sql.count("'mire'"), 39)
        self.assertEqual(self.sql.count("'mireasa'"), 69)
        self.assertEqual(self.sql.count("'comun'"), 12)

    def test_escaping(self):
        self.assertNotIn("O'Brien", self.sql)
        self.assertIn("Tibi", self.sql)
        self.assertNotIn("<class 'NoneType'>", self.sql)
```

Exact 22 parteneri e valoarea măsurată din xlsx (verifică cu `python3 -c` la primul run; dacă parserul dă alt număr, corectează așteptarea O SINGURĂ dată și notează-l).

- [ ] **Step 2: Rulează testele și verifică eșecul**

Run: `python3 -m unittest discover -s import -p 'test_*.py' -v` din rădăcina repo-ului
Expected: FAIL, `ModuleNotFoundError: xlsx_to_sql`.

- [ ] **Step 3: Implementează `xlsx_to_sql.py`**

Parsare fără dependențe: `zipfile` + `ElementTree` pe `xl/sharedStrings.xml` și `xl/worksheets/sheet*.xml`, cu maparea `xl/workbook.xml` → `xl/_rels/workbook.xml.rels` pentru numele foilor. Emiterea SQL:
- string SQL escaped prin `s.replace("'", "''")`; celule goale → `NULL`; `strip()` pe tot textul.
- `INSERT INTO events (name) SELECT 'Nuntă' WHERE NOT EXISTS (...)`.
- Grupuri: `slug = re.sub(r'[^a-z0-9]+', '_', strip_diacritics(label).lower()).strip('_')`, code unic; `INSERT INTO nomenclature (kind, code, label, is_system) VALUES ('group', ..., ..., 0)` — în afara marker-ului nu contează, pentru că tot scriptul e gardat.
- Invitați: nume → `INSERT INTO guests (name, side_id, group_id, notes) SELECT ... (SELECT id FROM nomenclature WHERE kind='side' AND code=...) ...`; partenerii imediat după gazdă cu `plus_one_of = (SELECT id FROM guests WHERE name=... ORDER BY id DESC LIMIT 1)` (rândul tocmai inserat, în aceeași tranzacție).
- Cheltuieli: titlu `f"{Categorie} — {Serviciu}"`, categorie mapată pe `expense_category.code`; `estimated_amount = round(Buget*100)`; dacă Plătit>0 → `expense_payments` cu `amount = round(Plătit*100)`, `due_on` = Scadență sau NULL, `paid_on` = NULL.
- Task-uri: `title`, `notes` = Observații; checklist → `notes = 'Checklist: ' + Observații`.
- Itinerariu: `title`, `start_time` = Ora, `location`, `responsible`, `notes`, `sort_order` = index.
- `main` scrie fișierul cu `encoding='utf-8'`, fără BOM.

- [ ] **Step 4: Rulează testele și verifică succesul**

Run: `python3 -m unittest discover -s import -p 'test_*.py' -v`
Expected: PASS (4 teste).

---

### Task 2: Runner-ul care aplică SQL-ul

**Files:**
- Create: `import/run_import.py`
- Test: `import/test_run_import.py`

**Interfaces:**
- Consumes: `import/import_nunta.sql` produs de Task 1; `src-tauri/src/migrations/*.sql` (pentru testul pe DB temporar).
- Produces: `find_db_path() -> Path`; `apply(db_path: Path, sql_path: Path) -> str` returnează `"imported"`, `"already"` sau aruncă `RuntimeError`; `main(argv: list[str]) -> int`.

- [ ] **Step 1: Scrie testele care eșuează**

```python
# import/test_run_import.py
import sqlite3, tempfile, unittest
from pathlib import Path
from xlsx_to_sql import build_sql
from run_import import apply

ROOT = Path(__file__).resolve().parent.parent

class ApplyTest(unittest.TestCase):
    def test_apply_twice_is_idempotent(self):
        with tempfile.TemporaryDirectory() as td:
            db = Path(td) / "t.db"
            conn = sqlite3.connect(db)
            conn.execute("PRAGMA foreign_keys=ON")
            for mig in sorted((ROOT / "src-tauri/src/migrations").glob("*.sql")):
                conn.executescript(mig.read_text(encoding="utf-8"))
            conn.close()
            sql = Path(td) / "i.sql"
            sql.write_text(build_sql(ROOT / "Template_planificare_nunta.xlsx"), encoding="utf-8")
            self.assertEqual(apply(db, sql), "imported")
            self.assertEqual(apply(db, sql), "already")
            conn = sqlite3.connect(db)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM guests WHERE plus_one_of IS NULL").fetchone()[0], N)
            self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])
```

- [ ] **Step 2: Rulează testul și verifică eșecul**

Run: `python3 -m unittest import.test_run_import -v`
Expected: FAIL, `ModuleNotFoundError: run_import`.

- [ ] **Step 3: Implementează `run_import.py`**

`find_db_path` ramifică pe `sys.platform`:
- `darwin`: `~/Library/Application Support/com.weddingtracker.app/wedding-tracker.db`
- `win32`: `%APPDATA%/com.weddingtracker.app/wedding-tracker.db`
- altfel: `~/.local/share/com.weddingtracker.app/wedding-tracker.db`
Dacă fișierul nu există, tipărește path-ul și instrucțiunea „deschide aplicația o dată pentru a crea baza de date" și returnează cod 2.

`apply` deschide conexiunea, face `PRAGMA foreign_keys=ON`, verifică `app_settings` pentru `import_nunta_v1` (dacă lipsește tabelul → `RuntimeError`), apoi `executescript` cu SQL-ul și `commit`. Orice excepție → `rollback` + re-raise. Returnează `"already"` fără a executa nimic dacă markerul există.

`main` tipărește rezultatul în română și întoarce 0 pentru ambele cazuri.

- [ ] **Step 4: Rulează testele și verifică succesul**

Run: `python3 -m unittest discover -s import -p 'test_*.py' -v`
Expected: PASS (5 teste), inclusiv `foreign_key_check` gol.

---

### Task 3: Artefactul SQL + README

**Files:**
- Create: `import/import_nunta.sql` (generat)
- Create: `import/README.md`
- Modify: niciun fișier de aplicație.

- [ ] **Step 1: Generează SQL-ul**

Run: `python3 import/xlsx_to_sql.py`
Expected: `import/import_nunta.sql` creat; `grep -c 'INSERT INTO' import/import_nunta.sql` ≥ 211 (N+22+16+36+19+19 = N).

- [ ] **Step 2: Scrie README-ul**

Conținut: cum se regenerează SQL-ul, comanda unică `python3 import/run_import.py` pentru Windows/macOS, avertismentul să închizi aplicația înainte (WAL), ce se importă și ce nu, faptul că al doilea run e no-op.

- [ ] **Step 3: Verificare finală**

Run: `python3 -m unittest discover -s import -p 'test_*.py' -v`
Expected: PASS (5 teste).
Run: `grep -nE 'Γ|╚|─|├' import/import_nunta.sql import/README.md`
Expected: fără output.

## Deviations

- Parteneri: N, nu 22. Sunt 93 de celule Partener ne-goale; 36 conțin doar `?` și se ignoră, restul de N au nume real după curățarea lui `?`.
- Grupuri: 18, nu 19. Rândul 3 este antet, iar `Grup` din acel rând a fost numărat greșit ca valoare distinctă; toate cele N de rânduri de date au grup.
- Timeline: sărit complet. Coloana `Activitate` este goală pe toate cele 19 rânduri, deci nu se emit puncte de program și nu se inventează titluri.
- Guests: datele reale sunt pe rândurile Excel 4–123 (rândul 1 banner, rândul 2 gol, rândul 3 antet), nu de la rândul 3.
- Legătura plus-one și plata folosesc `last_insert_rowid()` imediat după INSERT-ul părinte, în loc de căutare după nume/titlu cu `ORDER BY id DESC`.
