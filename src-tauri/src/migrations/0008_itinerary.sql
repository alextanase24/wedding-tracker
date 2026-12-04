-- Migrarea 0008: programul evenimentului (puncte cu oră, loc și responsabil).

CREATE TABLE itinerary_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id),
  title TEXT NOT NULL,
  -- Ora de start opțională, în format „HH:mm”, 24h.
  start_time TEXT,
  location TEXT,
  responsible TEXT,
  notes TEXT,
  -- Ordinea de afișare; nu este unică, iar reordonarea rescrie ordinea tuturor rândurilor active.
  sort_order INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_itinerary_event ON itinerary_items (event_id);

CREATE INDEX idx_itinerary_order ON itinerary_items (event_id, sort_order);
