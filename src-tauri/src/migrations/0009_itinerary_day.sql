-- Migrarea 0009: ziua calendaristică a punctelor din program (opțională, ISO AAAA-LL-ZZ).

ALTER TABLE itinerary_items ADD COLUMN day_date TEXT;
