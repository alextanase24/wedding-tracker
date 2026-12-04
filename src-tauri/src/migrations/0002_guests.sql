-- Migrarea 0002: gospodării, invitați și invitații (cu ștergere logică).

CREATE TABLE households (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE guests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  phone TEXT,
  email TEXT,
  guest_type_id INTEGER REFERENCES nomenclature(id),
  side_id INTEGER REFERENCES nomenclature(id),
  household_id INTEGER REFERENCES households(id),
  plus_one_of INTEGER REFERENCES guests(id),
  age_category TEXT NOT NULL DEFAULT 'adult' CHECK (age_category IN ('adult', 'child')),
  dietary_notes TEXT,
  notes TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  -- Numele este obligatoriu doar pentru invitații obișnuite; însoțitorii pot rămâne fără nume.
  CHECK (name IS NOT NULL OR plus_one_of IS NOT NULL)
);

-- Cel mult un însoțitor activ per invitat.
CREATE UNIQUE INDEX idx_guests_plus_one_live ON guests (plus_one_of)
  WHERE deleted_at IS NULL AND plus_one_of IS NOT NULL;

CREATE INDEX idx_guests_household ON guests (household_id);

CREATE TABLE invitations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guest_id INTEGER NOT NULL REFERENCES guests(id),
  event_id INTEGER NOT NULL REFERENCES events(id),
  status_id INTEGER NOT NULL REFERENCES nomenclature(id),
  channel_id INTEGER REFERENCES nomenclature(id),
  sent_on TEXT,
  responded_on TEXT,
  remind_on TEXT,
  notes TEXT,
  deleted_at TEXT
);

-- Un singur rând activ (invitat, eveniment).
CREATE UNIQUE INDEX idx_invitations_guest_event_live ON invitations (guest_id, event_id)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_invitations_event ON invitations (event_id);

-- Nomenclator nou: canalele prin care se trimit invitațiile.
INSERT INTO nomenclature (kind, code, label, sort_order, is_system) VALUES
  ('invitation_channel', 'printed', 'Tipărită', 1, 1),
  ('invitation_channel', 'whatsapp', 'WhatsApp', 2, 1),
  ('invitation_channel', 'email', 'Email', 3, 1),
  ('invitation_channel', 'sms', 'SMS', 4, 1),
  ('invitation_channel', 'personal', 'Personal', 5, 1);