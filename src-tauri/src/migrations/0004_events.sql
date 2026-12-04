-- Migrarea 0004: ștergere logică pentru evenimente, cu nume unic între rândurile active.

ALTER TABLE events ADD COLUMN deleted_at TEXT;

-- Numele este unic doar între evenimentele active, ca să permită refolosirea lui după ștergerea logică.
CREATE UNIQUE INDEX idx_events_name_live ON events (name) WHERE deleted_at IS NULL;
