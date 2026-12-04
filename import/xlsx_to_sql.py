"""Generator xlsx -> SQL pentru importul nunții (doar stdlib)."""

import re
import sys
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL_NS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PKG_REL_NS = "{http://schemas.openxmlformats.org/package/2006/relationships}"

HERE = Path(__file__).resolve().parent
DEFAULT_XLSX = HERE.parent / "Template_planificare_nunta.xlsx"
DEFAULT_OUTPUT = HERE / "import_nunta.sql"
HEADER_ROW = 3

SIDE_CODES = {"mire": "mire", "mireasa": "mireasa", "comun": "comun"}

# Evenimentul curent: cel persistat de interfață în app_settings last_event_id,
# altfel primul eveniment activ. Coloana evenimentului trebuie să existe.
EVENT_SQL = (
    "COALESCE("
    "(SELECT id FROM events WHERE deleted_at IS NULL AND id = "
    "(SELECT CAST(value AS INTEGER) FROM app_settings WHERE key='last_event_id')), "
    "(SELECT id FROM events WHERE deleted_at IS NULL ORDER BY id LIMIT 1))"
)

DRAFT_STATUS_SQL = (
    "(SELECT id FROM nomenclature WHERE kind='invitation_status' AND code='draft')"
)

EXPENSE_CATEGORIES = {
    "Locație": "venue",
    "Meniu": "catering",
    "Tort": "catering",
    "Foto": "photo",
    "Video": "video",
    "DJ / Formație": "music",
    "Flori / Decor": "decor_flowers",
    "Rochie": "attire",
    "Costum": "attire",
    "Verighete": "attire",
    "Make-up": "attire",
    "Păr": "attire",
    "Invitații": "invitations",
    "Transport": "transport",
}

Rows = list[tuple[int, dict[int, Any]]]


def _col_index(ref: str) -> int:
    letters = re.match(r"([A-Z]+)", ref)
    index = 0
    for char in letters.group(1) if letters else "A":
        index = index * 26 + (ord(char) - 64)
    return index - 1


def _shared_strings(archive: zipfile.ZipFile) -> list[str]:
    root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
    return ["".join(t.text or "" for t in si.iter(NS + "t")) for si in root.findall(NS + "si")]


def _sheet_path(target: str) -> str:
    target = target.lstrip("/")
    return target if target.startswith("xl/") else "xl/" + target


def _read_rows(archive: zipfile.ZipFile, target: str, shared: list[str]) -> Rows:
    root = ET.fromstring(archive.read(_sheet_path(target)))
    rows: Rows = []
    for row in root.iter(NS + "row"):
        cells: dict[int, Any] = {}
        for cell in row.findall(NS + "c"):
            kind = cell.get("t")
            value = cell.find(NS + "v")
            inline = cell.find(NS + "is")
            if kind == "s" and value is not None:
                content = shared[int(value.text)]
            elif kind == "inlineStr" and inline is not None:
                content = "".join(t.text or "" for t in inline.iter(NS + "t"))
            elif value is not None:
                content = value.text
            else:
                content = None
            cells[_col_index(cell.get("r", "A1"))] = content
        rows.append((int(row.get("r", "0")), cells))
    return rows


def _read_sheets(xlsx_path: Path) -> dict[str, Rows]:
    with zipfile.ZipFile(xlsx_path) as archive:
        shared = _shared_strings(archive)
        workbook = ET.fromstring(archive.read("xl/workbook.xml"))
        rels = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        targets = {
            rel.get("Id"): rel.get("Target", "")
            for rel in rels.findall(PKG_REL_NS + "Relationship")
        }
        sheets: dict[str, Rows] = {}
        for sheet in workbook.find(NS + "sheets"):
            name = sheet.get("name") or ""
            sheets[name] = _read_rows(archive, targets[sheet.get(REL_NS + "id")], shared)
    return sheets


def _data_rows(rows: Rows) -> list[list[Any]]:
    table: list[list[Any]] = []
    for row_number, cells in rows:
        if row_number <= HEADER_ROW:
            continue
        width = max(cells) + 1 if cells else 0
        table.append([cells.get(i) for i in range(width)])
    while table and not any(_text(cell) for cell in table[-1]):
        table.pop()
    return table


def _text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def _clean_name(value: Any) -> str:
    return re.sub(r"\s+", " ", _text(value).replace("?", " ")).strip()


def sql_text(value: Any) -> str:
    text = _text(value)
    if not text:
        return "NULL"
    return "'" + text.replace("'", "''") + "'"


def _money(value: Any) -> int | None:
    text = _text(value)
    if not text:
        return None
    return int(round(float(text) * 100))


def _slug(label: str) -> str:
    plain = unicodedata.normalize("NFKD", label).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]+", "_", plain.lower()).strip("_")


def _side_sql(value: Any) -> str:
    code = SIDE_CODES.get(_text(value).casefold())
    if not code:
        return "NULL"
    return f"(SELECT id FROM nomenclature WHERE kind='side' AND code='{code}')"


def _group_sql(code: str) -> str:
    return f"(SELECT id FROM nomenclature WHERE kind='group' AND code='{code}')"


def _cell(row: list[Any], index: int) -> Any:
    return row[index] if index < len(row) else None


def _guests_sql(rows: list[list[Any]]) -> tuple[list[str], list[str], list[str]]:
    invitations: list[str] = []
    statements: list[str] = []
    slugs: dict[str, str] = {}
    used: set[str] = set()
    for row in rows:
        label = _text(_cell(row, 4))
        if not label or label in slugs:
            continue
        code = _slug(label)
        suffix = 2
        while code in used:
            code = f"{_slug(label)}_{suffix}"
            suffix += 1
        used.add(code)
        slugs[label] = code
    group_statements = [
        "INSERT INTO nomenclature (kind, code, label, is_system) "
        f"SELECT 'group', '{code}', {sql_text(label)}, 0 "
        "WHERE NOT EXISTS (SELECT 1 FROM nomenclature n "
        f"WHERE n.kind='group' AND n.code='{code}' AND n.deleted_at IS NULL);"
        for label, code in slugs.items()
    ]
    for row in rows:
        name = _clean_name(_cell(row, 1))
        if not name:
            continue
        group_code = slugs.get(_text(_cell(row, 4)))
        group = _group_sql(group_code) if group_code else "NULL"
        statements.append(
            "INSERT INTO guests (name, side_id, group_id, notes) "
            "SELECT v.name, v.side_id, v.group_id, v.notes FROM (SELECT "
            f"{sql_text(name)} AS name, {_side_sql(_cell(row, 10))} AS side_id, "
            f"{group} AS group_id, {sql_text(_cell(row, 11))} AS notes) v "
            "WHERE NOT EXISTS (SELECT 1 FROM guests g WHERE g.deleted_at IS NULL "
            "AND g.name = v.name AND g.side_id IS v.side_id);"
        )
        invitations.append(
            "INSERT INTO invitations (guest_id, event_id, status_id) "
            f"SELECT g.id, {EVENT_SQL}, {DRAFT_STATUS_SQL} FROM guests g "
            "WHERE g.deleted_at IS NULL AND g.plus_one_of IS NULL "
            f"AND g.name = {sql_text(name)} "
            "AND NOT EXISTS (SELECT 1 FROM invitations i WHERE i.guest_id = g.id "
            f"AND i.event_id = {EVENT_SQL} AND i.deleted_at IS NULL) "
            "ORDER BY g.id LIMIT 1;"
        )
        partner = _clean_name(_cell(row, 2))
        if partner:
            statements.append(
                "INSERT INTO guests (name, plus_one_of) "
                f"SELECT {sql_text(partner)}, g.id FROM guests g "
                "WHERE g.deleted_at IS NULL AND g.plus_one_of IS NULL "
                f"AND g.name = {sql_text(name)} "
                "AND NOT EXISTS (SELECT 1 FROM guests p WHERE p.deleted_at IS NULL "
                f"AND p.name = {sql_text(partner)} AND p.plus_one_of = g.id) "
                "ORDER BY g.id LIMIT 1;"
            )
    return group_statements, statements, invitations


def _expenses_sql(rows: list[list[Any]]) -> list[str]:
    statements: list[str] = []
    for row in rows:
        category = _text(_cell(row, 0))
        if not category:
            continue
        service = _text(_cell(row, 1))
        title = f"{category} — {service}" if service else category
        code = EXPENSE_CATEGORIES.get(category, "other")
        estimate = _money(_cell(row, 3)) or 0
        statements.append(
            "INSERT INTO expenses (title, category_id, event_id, estimated_amount) "
            f"SELECT {sql_text(title)}, "
            f"(SELECT id FROM nomenclature WHERE kind='expense_category' AND code='{code}'), "
            f"{EVENT_SQL}, {estimate} "
            "WHERE NOT EXISTS (SELECT 1 FROM expenses e "
            f"WHERE e.deleted_at IS NULL AND e.title = {sql_text(title)});"
        )
        paid = _money(_cell(row, 4))
        if paid:
            statements.append(
                "INSERT INTO expense_payments (expense_id, amount, due_on, paid_on) "
                f"SELECT e.id, {paid}, {sql_text(_cell(row, 6))}, NULL FROM expenses e "
                f"WHERE e.deleted_at IS NULL AND e.title = {sql_text(title)} "
                "AND NOT EXISTS (SELECT 1 FROM expense_payments p WHERE p.expense_id = e.id "
                f"AND p.amount = {paid} AND p.deleted_at IS NULL) "
                "ORDER BY e.id LIMIT 1;"
            )
    return statements


def _normalized_title(value: Any) -> str:
    return re.sub(r"\s+", " ", _text(value)).strip()


def _merged_tasks(
    tasks_rows: list[list[Any]], checklist_rows: list[list[Any]]
) -> list[tuple[str, Any]]:
    merged: list[tuple[str, Any]] = []
    seen: set[str] = set()
    for rows, notes_index in ((tasks_rows, 7), (checklist_rows, 4)):
        for row in rows:
            title = _normalized_title(_cell(row, 0))
            if not title:
                continue
            key = title.casefold()
            if key in seen:
                continue
            seen.add(key)
            merged.append((title, _cell(row, notes_index)))
    return merged


def _tasks_sql(rows: list[tuple[str, Any]]) -> list[str]:
    statements: list[str] = []
    for title, notes in rows:
        statements.append(
            "INSERT INTO tasks (title, notes, event_id) "
            f"SELECT {sql_text(title)}, {sql_text(notes)}, {EVENT_SQL} "
            "WHERE NOT EXISTS (SELECT 1 FROM tasks t WHERE t.deleted_at IS NULL "
            "AND lower(trim(replace(replace(t.title, '  ', ' '), '  ', ' '))) "
            f"= lower({sql_text(title)}));"
        )
    return statements


def _itinerary_sql(rows: list[list[Any]]) -> list[str]:
    statements: list[str] = []
    for row in rows:
        activity = _text(_cell(row, 1))
        if not activity:
            continue
        statements.append(
            "INSERT INTO itinerary_items (event_id, title, start_time, location, responsible, notes, sort_order) "
            f"SELECT {EVENT_SQL}, "
            f"{sql_text(activity)}, {sql_text(_cell(row, 0))}, {sql_text(_cell(row, 2))}, "
            f"{sql_text(_cell(row, 3))}, {sql_text(_cell(row, 4))}, {len(statements)} "
            "WHERE NOT EXISTS (SELECT 1 FROM itinerary_items i "
            f"WHERE i.deleted_at IS NULL AND i.title = {sql_text(activity)});"
        )
    return statements


def build_sql(xlsx_path: Path) -> str:
    sheets = _read_sheets(xlsx_path)

    groups_sql, guests_sql, invitations_sql = _guests_sql(_data_rows(sheets["Guests"]))
    budget_rows = _data_rows(sheets["Budget"])
    expenses_sql = _expenses_sql(budget_rows)
    total = sum(_money(_cell(row, 3)) or 0 for row in budget_rows if _text(_cell(row, 0)))
    tasks_sql = _tasks_sql(
        _merged_tasks(_data_rows(sheets["Tasks"]), _data_rows(sheets["Checklist"]))
    )

    statements = [
        "BEGIN IMMEDIATE;",
        "-- Import nuntă generat din Template_planificare_nunta.xlsx.",
        f"-- Buget estimat total: {total} subunități (RON × 100).",
        "INSERT INTO events (name) "
        "SELECT 'Nuntă' WHERE NOT EXISTS "
        "(SELECT 1 FROM events WHERE deleted_at IS NULL);",
        *groups_sql,
        *guests_sql,
        *invitations_sql,
        *expenses_sql,
        *tasks_sql,
        *_itinerary_sql(_data_rows(sheets["Timeline"])),
        "INSERT INTO app_settings (key, value) SELECT 'import_nunta_v1', '1' "
        "WHERE NOT EXISTS (SELECT 1 FROM app_settings WHERE key='import_nunta_v1');",
        "COMMIT;",
    ]
    return "\n".join(statements) + "\n"


def main(argv: list[str]) -> int:
    xlsx_path = Path(argv[0]) if len(argv) > 0 else DEFAULT_XLSX
    output_path = Path(argv[1]) if len(argv) > 1 else DEFAULT_OUTPUT
    output_path.write_text(build_sql(xlsx_path), encoding="utf-8", newline="\n")
    print(f"Scris {output_path}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
