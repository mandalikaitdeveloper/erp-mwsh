-- Roles that read a PO category and already hold a QC key get the matching QC category key.
-- Permission keys live in "roles"."permissions" (see 20261016120000_rbac_org_structure).
-- Data only: no schema change. It adds keys and removes none. Safe to run twice.
UPDATE "roles"
SET "permissions" = array_append("permissions", 'qc:category:fragrance:read')
WHERE 'purchase:po:fragrance:read' = ANY("permissions")
  AND EXISTS (SELECT 1 FROM unnest("permissions") AS p(key) WHERE p.key LIKE 'qc:%')
  AND NOT ('qc:category:fragrance:read' = ANY("permissions"));

UPDATE "roles"
SET "permissions" = array_append("permissions", 'qc:category:import:read')
WHERE 'purchase:po:import:read' = ANY("permissions")
  AND EXISTS (SELECT 1 FROM unnest("permissions") AS p(key) WHERE p.key LIKE 'qc:%')
  AND NOT ('qc:category:import:read' = ANY("permissions"));

UPDATE "roles"
SET "permissions" = array_append("permissions", 'qc:category:local:read')
WHERE 'purchase:po:local:read' = ANY("permissions")
  AND EXISTS (SELECT 1 FROM unnest("permissions") AS p(key) WHERE p.key LIKE 'qc:%')
  AND NOT ('qc:category:local:read' = ANY("permissions"));
