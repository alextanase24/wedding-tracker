-- Migrarea 0016: poziția și rotația mesei pe planul de sală.

ALTER TABLE seating_tables ADD COLUMN pos_x REAL NOT NULL DEFAULT 12;
ALTER TABLE seating_tables ADD COLUMN pos_y REAL NOT NULL DEFAULT 12;
ALTER TABLE seating_tables ADD COLUMN rotation INTEGER NOT NULL DEFAULT 0;
