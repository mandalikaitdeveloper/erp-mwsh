-- Roles that already manage the RM recommendation horizon keep managing anchor groups.
-- Permission keys live in "roles"."permissions" (see 20261016120000_rbac_org_structure).
-- Data only: no schema change. Safe to run twice.
UPDATE "roles"
SET "permissions" = array_append("permissions", 'forecast:rm:anchor-groups')
WHERE 'forecast:rm:horizon-settings' = ANY("permissions")
  AND NOT ('forecast:rm:anchor-groups' = ANY("permissions"));
