-- Migrarea 0005: nume unic între gospodăriile active, cu deduplicarea celor existente.

ALTER TABLE households ADD COLUMN created_at TEXT;

UPDATE households SET created_at = datetime('now') WHERE created_at IS NULL;

-- Duplicatele active existente sunt redenumite; se păstrează numele rândului cel mai vechi
-- (created_at, apoi id), iar sufixele deja luate se sară.
CREATE TEMP TABLE dedupe_map (id INTEGER PRIMARY KEY, new_name TEXT NOT NULL);

WITH RECURSIVE
nums(n) AS (SELECT 2 UNION ALL SELECT n + 1 FROM nums WHERE n < 10000),
ranked AS (
  SELECT id, name,
         ROW_NUMBER() OVER (PARTITION BY name ORDER BY created_at, id) AS rn
  FROM households
  WHERE deleted_at IS NULL
),
walk(base, rn, k) AS (
  SELECT g.base, 2,
         (SELECT MIN(n.n) FROM nums n
          WHERE NOT EXISTS (SELECT 1 FROM households h WHERE h.name = g.base || ' (' || n.n || ')'))
  FROM (SELECT DISTINCT name AS base FROM ranked WHERE rn > 1) g
  UNION ALL
  SELECT w.base, w.rn + 1,
         (SELECT MIN(n.n) FROM nums n
          WHERE n.n > w.k
            AND NOT EXISTS (SELECT 1 FROM households h WHERE h.name = w.base || ' (' || n.n || ')'))
  FROM walk w
  JOIN ranked r ON r.name = w.base AND r.rn = w.rn + 1
)
INSERT INTO dedupe_map (id, new_name)
SELECT r.id, w.base || ' (' || w.k || ')'
FROM walk w
JOIN ranked r ON r.name = w.base AND r.rn = w.rn;

UPDATE households
SET name = (SELECT m.new_name FROM dedupe_map m WHERE m.id = households.id)
WHERE id IN (SELECT id FROM dedupe_map);

DROP TABLE dedupe_map;

-- Numele este unic doar între gospodăriile active, ca să permită refolosirea lui după ștergerea logică.
CREATE UNIQUE INDEX idx_households_name_live ON households (name) WHERE deleted_at IS NULL;