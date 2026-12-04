-- Migrarea 0015: spațiul minim între scaunele unei mese.

ALTER TABLE seating_tables ADD COLUMN seat_gap INTEGER NOT NULL DEFAULT 3;
