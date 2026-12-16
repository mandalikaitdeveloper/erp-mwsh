-- The old outlet stock (GET /outlet/stock) is removed from the code, so the key outlet:stock:read leaves the registry.
-- The role save refuses a key that is not in the registry, so a role that still holds it would fail its next save.
-- Permission keys live in "roles"."permissions" (see 20261016120000_rbac_org_structure).
-- Data only: no schema change, no table or column drop. The old fg_stocks rows stay.
-- Exact match on the key. Keeps the order of the other keys. Safe to run twice.
UPDATE "roles"
SET "permissions" = ARRAY(
  SELECT t.p FROM unnest("permissions") WITH ORDINALITY AS t(p, n)
  WHERE t.p <> 'outlet:stock:read'
  ORDER BY t.n
)
WHERE 'outlet:stock:read' = ANY("permissions");
