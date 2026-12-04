-- Migrarea 0017: grupul invitatului vine din nomenclatorul „group”.
-- Coloana legacy households rămâne pentru istoric, dar nu mai este citită sau scrisă.

ALTER TABLE guests ADD COLUMN group_id INTEGER REFERENCES nomenclature(id);

-- Fiecare nume din tabela legacy folosit de invitați devine o valoare „group” la finalul listei.
INSERT INTO nomenclature (kind, code, label, sort_order, is_system)
SELECT 'group', 'legacy_' || h.id, h.name,
       (SELECT COALESCE(MAX(sort_order), 0) FROM nomenclature WHERE kind = 'group' AND deleted_at IS NULL)
         + ROW_NUMBER() OVER (ORDER BY h.name COLLATE NOCASE),
       0
FROM households h
WHERE h.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM guests g WHERE g.household_id = h.id AND g.deleted_at IS NULL)
  AND NOT EXISTS (
    SELECT 1 FROM nomenclature n
    WHERE n.kind = 'group' AND n.deleted_at IS NULL AND n.label = h.name
  );

UPDATE guests
SET group_id = (
  SELECT n.id FROM nomenclature n
  WHERE n.kind = 'group' AND n.deleted_at IS NULL AND n.label = (
    SELECT h.name FROM households h WHERE h.id = guests.household_id
  )
  ORDER BY n.id LIMIT 1
)
WHERE household_id IS NOT NULL AND deleted_at IS NULL;
