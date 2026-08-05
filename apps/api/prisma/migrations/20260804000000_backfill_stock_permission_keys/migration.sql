-- Backfill the dedicated stock permission keys onto positions that already
-- hold the corresponding parent inventory keys. The stock route re-key to
-- inventory:{fg,rm}-stock:{read,write} must not lock out existing non-system
-- users whose grants were stored before the new keys existed. Idempotent.
UPDATE "positions"
SET "permissions" = array_append("permissions", 'inventory:fg-stock:read')
WHERE 'inventory:fg:read' = ANY("permissions")
  AND NOT 'inventory:fg-stock:read' = ANY("permissions");

UPDATE "positions"
SET "permissions" = array_append("permissions", 'inventory:fg-stock:write')
WHERE 'inventory:fg:write' = ANY("permissions")
  AND NOT 'inventory:fg-stock:write' = ANY("permissions");

UPDATE "positions"
SET "permissions" = array_append("permissions", 'inventory:rm-stock:read')
WHERE 'inventory:rm:read' = ANY("permissions")
  AND NOT 'inventory:rm-stock:read' = ANY("permissions");

UPDATE "positions"
SET "permissions" = array_append("permissions", 'inventory:rm-stock:write')
WHERE 'inventory:rm:write' = ANY("permissions")
  AND NOT 'inventory:rm-stock:write' = ANY("permissions");
