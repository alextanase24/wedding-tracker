-- Migrarea 0011: meniul unui eveniment, restricții alimentare și legăturile lor.

CREATE TABLE menu_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id),
  section TEXT NOT NULL CHECK (section IN ('food', 'drink')),
  type_id INTEGER NOT NULL REFERENCES nomenclature(id),
  name TEXT NOT NULL,
  description TEXT,
  applies_to TEXT NOT NULL DEFAULT 'all' CHECK (applies_to IN ('all', 'adults', 'children')),
  qty_per_person_x100 INTEGER,
  unit TEXT,
  price_per_person INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_menu_items_event_section ON menu_items (event_id, section, sort_order);

CREATE INDEX idx_menu_items_type ON menu_items (type_id);

CREATE TABLE guest_dietary_tags (
  guest_id INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES nomenclature(id),
  PRIMARY KEY (guest_id, tag_id)
);

CREATE INDEX idx_guest_dietary_tags_tag ON guest_dietary_tags (tag_id);

CREATE TABLE menu_item_tags (
  item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES nomenclature(id),
  PRIMARY KEY (item_id, tag_id)
);

CREATE INDEX idx_menu_item_tags_tag ON menu_item_tags (tag_id);

INSERT INTO nomenclature (kind, code, label, sort_order, is_system) VALUES
  ('dietary_tag', 'vegetarian', 'Vegetarian', 1, 1),
  ('dietary_tag', 'vegan', 'Vegan', 2, 1),
  ('dietary_tag', 'gluten_free', 'Fără gluten', 3, 1),
  ('dietary_tag', 'lactose_free', 'Fără lactoză', 4, 1),
  ('dietary_tag', 'nut_free', 'Fără alune', 5, 1);
