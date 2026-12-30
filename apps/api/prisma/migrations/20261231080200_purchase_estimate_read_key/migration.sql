-- purchase-estimate BR10: roles that submit or approve a recommendation now also get the Purchase Estimate page key.
-- Permission keys live in "roles"."permissions" (see 20261016120000_rbac_org_structure).
-- Data only: no schema change. It adds one key and removes none. Safe to run twice.
UPDATE "roles"
SET "permissions" = array_append("permissions", 'forecast:rm:purchase-estimate:read')
WHERE (
    'forecast:rm:submit' = ANY("permissions")
    OR 'forecast:rm:approve' = ANY("permissions")
  )
  AND NOT ('forecast:rm:purchase-estimate:read' = ANY("permissions"));
