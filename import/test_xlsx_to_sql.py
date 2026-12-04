import tempfile
import unittest
from pathlib import Path

from xlsx_fixture import write_fixture
from xlsx_to_sql import EVENT_SQL, build_sql, sql_text


class XlsxToSqlTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.sql = build_sql(write_fixture(Path(cls.tmp.name) / "fixture.xlsx"))

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_counts(self):
        self.assertEqual(self.sql.count("INSERT INTO guests"), 5 + 2)  # 5 titulari + 2 parteneri cu nume
        self.assertEqual(self.sql.count("INSERT INTO invitations"), 5)  # doar titularii primesc invitație
        self.assertEqual(self.sql.count("INSERT INTO expenses"), 3)
        self.assertEqual(self.sql.count("INSERT INTO tasks"), 3)  # Tasks + Checklist deduplicat pe titlu
        self.assertEqual(self.sql.count("INSERT INTO itinerary_items"), 2)
        self.assertEqual(self.sql.count("INSERT INTO nomenclature"), 3)  # grupuri distincte în rândurile de date

    def test_money_in_subunits(self):
        self.assertIn("-- Buget estimat total: 780000 subunități", self.sql)  # 7 800 RON ×100

    def test_sides(self):
        self.assertEqual(self.sql.count("'mire'"), 2)
        self.assertEqual(self.sql.count("'mireasa'"), 1)
        self.assertEqual(self.sql.count("'comun'"), 1)

    def test_event_guard_is_name_agnostic(self):
        self.assertIn(EVENT_SQL, self.sql)
        self.assertIn(
            "INSERT INTO events (name) SELECT 'Nuntă' WHERE NOT EXISTS "
            "(SELECT 1 FROM events WHERE deleted_at IS NULL);",
            self.sql,
        )

    def test_escaping(self):
        self.assertEqual(sql_text("O'Brien"), "'O''Brien'")
        self.assertEqual(sql_text(r"50% C:\dosare"), r"'50% C:\dosare'")
        self.assertEqual(sql_text("  "), "NULL")
        self.assertIn("Popescu Ana", self.sql)
        self.assertNotIn("<class 'NoneType'>", self.sql)


if __name__ == "__main__":
    unittest.main()
