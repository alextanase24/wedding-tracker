"""Fixture .xlsx minimal și fictiv pentru testele importului (doar stdlib)."""

import zipfile
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"

HEADERS = {
    "Guests": ["Nume", "Partener", "", "Grup", "", "", "", "", "", "", "Parte", "Note"],
    "Budget": ["Categorie", "Serviciu", "", "Estimat", "Avans", "", "Scadență"],
    "Tasks": ["Titlu", "", "", "", "", "", "", "Note"],
    "Checklist": ["Titlu", "", "", "", "Note"],
    "Timeline": ["Ora", "Activitate", "Loc", "Responsabil", "Note"],
}


def _guest(name: str, partner: str | None, group: str | None, side: str | None,
           notes: str | None = None) -> list[Any]:
    row: list[Any] = [None] * 12
    row[1] = name
    row[2] = partner
    row[4] = group
    row[10] = side
    row[11] = notes
    return row


def _expense(category: str, service: str, estimate: int,
             paid: int | None = None, due: str | None = None) -> list[Any]:
    row: list[Any] = [None] * 7
    row[0] = category
    row[1] = service
    row[3] = estimate
    row[4] = paid
    row[6] = due
    return row


def _task(title: str, notes: str | None = None) -> list[Any]:
    row: list[Any] = [None] * 8
    row[0] = title
    row[7] = notes
    return row


def _checklist(title: str, notes: str | None = None) -> list[Any]:
    row: list[Any] = [None] * 5
    row[0] = title
    row[4] = notes
    return row


def _timeline(time: str, activity: str, location: str | None,
              responsible: str | None = None, notes: str | None = None) -> list[Any]:
    return [time, activity, location, responsible, notes]


def fixture_sheets() -> dict[str, list[list[Any]]]:
    return {
        "Guests": [
            [],
            [],
            HEADERS["Guests"],
            _guest("Popescu Ana", "Popescu Ion", "Familia Popescu", "mire"),
            _guest("Ionescu Mihai", None, "Prieteni", "mireasa", "vegetarian"),
            _guest("Marin Elena", "Marin Dan", "Prieteni", "comun"),
            _guest("Stan Vlad", None, "Colegi", "mire"),
            _guest("Dumitru Corina", None, None, None),
        ],
        "Budget": [
            [],
            [],
            HEADERS["Budget"],
            _expense("Locație", "Sala Exemplu", 5000, 1000, "2026-06-01"),
            _expense("Foto", "Studio Exemplu", 2000),
            _expense("Tort", "", 800),
        ],
        "Tasks": [
            [],
            [],
            HEADERS["Tasks"],
            _task("Alege sala", "Termen martie"),
            _task("Trimite invitațiile"),
        ],
        "Checklist": [
            [],
            [],
            HEADERS["Checklist"],
            _checklist("Alege sala", "duplicat"),
            _checklist("Cumpără verighetele", "Buget 3000"),
        ],
        "Timeline": [
            [],
            [],
            HEADERS["Timeline"],
            _timeline("14:00", "Cununie civilă", "Primărie", "Nași"),
            _timeline("18:00", "Petrecere", "Sala Exemplu"),
        ],
    }


def _column(index: int) -> str:
    letters = ""
    value = index + 1
    while value:
        value, rest = divmod(value - 1, 26)
        letters = chr(65 + rest) + letters
    return letters


def _cell_xml(column: int, row: int, value: Any) -> str:
    if value is None or value == "":
        return ""
    ref = f"{_column(column)}{row}"
    if isinstance(value, (int, float)):
        return f'<c r="{ref}"><v>{value}</v></c>'
    return f'<c r="{ref}" t="inlineStr"><is><t>{escape(str(value))}</t></is></c>'


def _sheet_xml(rows: list[list[Any]]) -> str:
    body = []
    for offset, row in enumerate(rows):
        number = offset + 1
        cells = "".join(_cell_xml(i, number, value) for i, value in enumerate(row))
        body.append(f'<row r="{number}">{cells}</row>')
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<worksheet xmlns="{MAIN_NS}"><sheetData>{"".join(body)}</sheetData></worksheet>'
    )


def write_fixture(path: Path) -> Path:
    sheets = fixture_sheets()
    names = list(sheets)
    workbook = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<workbook xmlns="{MAIN_NS}" xmlns:r="{REL_NS}"><sheets>'
        + "".join(
            f'<sheet name="{name}" sheetId="{i}" r:id="rId{i}"/>'
            for i, name in enumerate(names, start=1)
        )
        + "</sheets></workbook>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<Relationships xmlns="{PKG_REL_NS}">'
        + "".join(
            f'<Relationship Id="rId{i}" Type="{REL_NS}/worksheet" '
            f'Target="worksheets/sheet{i}.xml"/>'
            for i in range(1, len(names) + 1)
        )
        + "</Relationships>"
    )
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("xl/workbook.xml", workbook)
        archive.writestr("xl/_rels/workbook.xml.rels", rels)
        archive.writestr("xl/sharedStrings.xml", f'<sst xmlns="{MAIN_NS}"></sst>')
        for i, name in enumerate(names, start=1):
            archive.writestr(f"xl/worksheets/sheet{i}.xml", _sheet_xml(sheets[name]))
    return path
