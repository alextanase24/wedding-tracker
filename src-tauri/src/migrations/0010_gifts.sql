-- Migrarea 0010: cadouri, plus nomenclatorul „gift_type”.

CREATE TABLE gifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- Exact unul dintre guest_id și giver_name este obligatoriu (CHECK mai jos).
  guest_id INTEGER REFERENCES guests(id),
  giver_name TEXT,
  -- NULL înseamnă cadou general (toate evenimentele).
  event_id INTEGER REFERENCES events(id),
  gift_type_id INTEGER NOT NULL REFERENCES nomenclature(id),
  -- Suma în subunități, obligatorie doar pentru tipurile monetare.
  amount INTEGER,
  description TEXT,
  received_on TEXT,
  notes TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (guest_id IS NOT NULL OR giver_name IS NOT NULL)
);

CREATE INDEX idx_gifts_guest ON gifts (guest_id);

CREATE INDEX idx_gifts_event ON gifts (event_id);

CREATE INDEX idx_gifts_type ON gifts (gift_type_id);

CREATE INDEX idx_gifts_received ON gifts (received_on);

INSERT INTO nomenclature (kind, code, label, sort_order, is_system) VALUES
  ('gift_type', 'cash', 'Plic cu bani', 1, 1),
  ('gift_type', 'object', 'Obiect', 2, 1),
  ('gift_type', 'other', 'Altceva', 3, 1);