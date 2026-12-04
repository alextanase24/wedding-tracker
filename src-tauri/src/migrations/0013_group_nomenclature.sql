-- Migrarea 0013: nomenclatorul „group” (grupuri de invitați, date de utilizator).

INSERT INTO nomenclature (kind, code, label, sort_order, is_system) VALUES
  ('group', 'family', 'Familie', 1, 0),
  ('group', 'friends', 'Prieteni', 2, 0),
  ('group', 'colleagues', 'Colegi', 3, 0);