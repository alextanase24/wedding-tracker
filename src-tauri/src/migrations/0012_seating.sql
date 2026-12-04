-- Migrarea 0012: mesele evenimentului și așezările invitaților.

CREATE TABLE seating_tables (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id),
  name TEXT NOT NULL,
  shape TEXT NOT NULL CHECK (shape IN ('round', 'oval', 'square', 'rectangle', 'head')),
  seats INTEGER NOT NULL DEFAULT 10 CHECK (seats >= 2 AND seats <= 20),
  sort_order INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_seating_tables_event ON seating_tables (event_id, sort_order);

CREATE TABLE seat_assignments (
  table_id INTEGER NOT NULL REFERENCES seating_tables(id) ON DELETE CASCADE,
  seat_index INTEGER NOT NULL CHECK (seat_index >= 0),
  event_id INTEGER NOT NULL REFERENCES events(id),
  guest_id INTEGER NOT NULL REFERENCES guests(id),
  PRIMARY KEY (table_id, seat_index),
  UNIQUE (event_id, guest_id)
);

CREATE INDEX idx_seat_assignments_event ON seat_assignments (event_id);
CREATE INDEX idx_seat_assignments_guest ON seat_assignments (guest_id);