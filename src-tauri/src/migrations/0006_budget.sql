-- Migrarea 0006: furnizori, cheltuieli și plăți, plus nomenclatorul „payer”.

CREATE TABLE vendors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  vendor_type_id INTEGER REFERENCES nomenclature(id),
  phone TEXT,
  email TEXT,
  notes TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Numele este unic doar între furnizorii activi, fără sensul crasei.
CREATE UNIQUE INDEX idx_vendors_name_live ON vendors (name COLLATE NOCASE) WHERE deleted_at IS NULL;

CREATE TABLE expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category_id INTEGER NOT NULL REFERENCES nomenclature(id),
  vendor_id INTEGER REFERENCES vendors(id),
  event_id INTEGER REFERENCES events(id),
  payer_id INTEGER REFERENCES nomenclature(id),
  -- Sumele sunt numere întregi în subunități (zecimi de leu), niciodată zecimale.
  estimated_amount INTEGER NOT NULL,
  actual_amount INTEGER,
  notes TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE expense_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  expense_id INTEGER NOT NULL REFERENCES expenses(id),
  amount INTEGER NOT NULL,
  due_on TEXT,
  -- Fără paid_on rândul este o plată planificată; cu paid_on este o plată efectivă.
  paid_on TEXT,
  note TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_expenses_event ON expenses (event_id);

CREATE INDEX idx_expenses_category ON expenses (category_id);

CREATE INDEX idx_expenses_vendor ON expenses (vendor_id);

CREATE INDEX idx_expenses_payer ON expenses (payer_id);

CREATE INDEX idx_expense_payments_expense ON expense_payments (expense_id);

INSERT INTO nomenclature (kind, code, label, sort_order, is_system) VALUES
  ('payer', 'mire', 'Mire', 1, 1),
  ('payer', 'mireasa', 'Mireasă', 2, 1),
  ('payer', 'mire_parents', 'Părinții mirelui', 3, 1),
  ('payer', 'mireasa_parents', 'Părinții miresei', 4, 1),
  ('payer', 'common', 'Comun', 5, 1);