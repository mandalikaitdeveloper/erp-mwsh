-- Roles that already adjust the RM forecast keep managing the RM forecast buffers.
-- Permission keys live in "roles"."permissions" (see 20261016120000_rbac_org_structure).
-- Data only: no schema change. Safe to run twice.
UPDATE "roles"
SET "permissions" = array_append("permissions", 'forecast:rm:buffer')
WHERE 'forecast:rm:adjust' = ANY("permissions")
  AND NOT ('forecast:rm:buffer' = ANY("permissions"));
