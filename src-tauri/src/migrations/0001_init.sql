-- Migrarea 0001: schema de bază + nomenclatoarele inițiale.

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  date TEXT,
  location TEXT,
  is_estimated INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE nomenclature (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  color TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_system INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT
);

-- Unicitatea codului se aplică doar rândurilor active, ca să permită refolosirea codului după ștergerea logică.
CREATE UNIQUE INDEX idx_nomenclature_kind_code_live ON nomenclature (kind, code) WHERE deleted_at IS NULL;

CREATE INDEX idx_nomenclature_kind_sort ON nomenclature (kind, sort_order);

INSERT INTO nomenclature (kind, code, label, sort_order, is_system) VALUES
  ('invitation_status', 'draft', 'Ciornă', 1, 1),
  ('invitation_status', 'sent', 'Trimisă', 2, 1),
  ('invitation_status', 'confirmed', 'Confirmată', 3, 1),
  ('invitation_status', 'declined', 'Refuzată', 4, 1),
  ('invitation_status', 'unconfirmed', 'Neconfirmată', 5, 1),

  ('guest_type', 'family', 'Familie', 1, 1),
  ('guest_type', 'friends', 'Prieteni', 2, 1),
  ('guest_type', 'colleagues', 'Colegi', 3, 1),

  ('side', 'mire', 'Mire', 1, 1),
  ('side', 'mireasa', 'Mireasă', 2, 1),
  ('side', 'comun', 'Comun', 3, 1),

  ('food_type', 'appetizer', 'Aperitiv', 1, 1),
  ('food_type', 'main_course', 'Fel principal', 2, 1),
  ('food_type', 'dessert', 'Desert', 3, 1),
  ('food_type', 'cake', 'Tort', 4, 1),

  ('drink_type', 'water', 'Apă', 1, 1),
  ('drink_type', 'wine', 'Vin', 2, 1),
  ('drink_type', 'beer', 'Bere', 3, 1),
  ('drink_type', 'spirits', 'Băuturi spirtoase', 4, 1),
  ('drink_type', 'soft_drinks', 'Răcoritoare', 5, 1),

  ('expense_category', 'venue', 'Locație', 1, 1),
  ('expense_category', 'catering', 'Catering', 2, 1),
  ('expense_category', 'photo', 'Foto', 3, 1),
  ('expense_category', 'video', 'Video', 4, 1),
  ('expense_category', 'music', 'Muzică', 5, 1),
  ('expense_category', 'attire', 'Ținute', 6, 1),
  ('expense_category', 'decor_flowers', 'Decor și flori', 7, 1),
  ('expense_category', 'invitations', 'Invitații', 8, 1),
  ('expense_category', 'transport', 'Transport', 9, 1),
  ('expense_category', 'other', 'Altele', 10, 1),

  ('vendor_type', 'venue', 'Locație', 1, 1),
  ('vendor_type', 'catering', 'Catering', 2, 1),
  ('vendor_type', 'photo_video', 'Foto/Video', 3, 1),
  ('vendor_type', 'music', 'Muzică', 4, 1),
  ('vendor_type', 'florist', 'Florărie', 5, 1),
  ('vendor_type', 'attire', 'Ținute', 6, 1),
  ('vendor_type', 'other', 'Altele', 7, 1),

  ('task_category', 'documents', 'Documente', 1, 1),
  ('task_category', 'venue', 'Locație', 2, 1),
  ('task_category', 'vendors', 'Furnizori', 3, 1),
  ('task_category', 'guests', 'Invitați', 4, 1),
  ('task_category', 'attire', 'Ținute', 5, 1),
  ('task_category', 'other', 'Altele', 6, 1),

  ('payment_status', 'unpaid', 'Neplătit', 1, 1),
  ('payment_status', 'deposit_paid', 'Avans plătit', 2, 1),
  ('payment_status', 'paid_full', 'Plătit integral', 3, 1);
