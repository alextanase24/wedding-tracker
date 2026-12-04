-- Migrarea 0007: sarcini (tasks) cu scadențe și stare de finalizare.

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  notes TEXT,
  category_id INTEGER REFERENCES nomenclature(id),
  -- Fără event_id sarcina este generală, nu ține de un anumit eveniment.
  event_id INTEGER REFERENCES events(id),
  -- Scadența opțională, dată calendaristică ISO.
  due_on TEXT,
  -- Finalizarea este derivată: done_on not null înseamnă „gata”.
  done_on TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_tasks_event ON tasks (event_id);

CREATE INDEX idx_tasks_category ON tasks (category_id);

CREATE INDEX idx_tasks_due ON tasks (due_on);