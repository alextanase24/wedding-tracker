-- Migrarea 0014: layout-ul mesei (locuri pe părți + poziții fixe).

ALTER TABLE seating_tables ADD COLUMN layout TEXT NULL;