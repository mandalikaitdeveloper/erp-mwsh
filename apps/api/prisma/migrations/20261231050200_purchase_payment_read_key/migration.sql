-- purchase-payment D4: roles that pay a PO term now also get the Purchase Payment page key.
-- Permission keys live in "roles"."permissions" (see 20261016120000_rbac_org_structure).
-- Data only: no schema change. It adds one key and removes none. Safe to run twice.
UPDATE "roles"
SET "permissions" = array_append("permissions", 'purchase:payment:read')
WHERE (
    'purchase:po:fragrance:pay' = ANY("permissions")
    OR 'purchase:po:import:pay' = ANY("permissions")
    OR 'purchase:po:local:pay' = ANY("permissions")
  )
  AND NOT ('purchase:payment:read' = ANY("permissions"));
