-- The QC handover (Penyerahan RM) is removed from the code. The role save refuses a key that is not in the registry,
-- so a role that still holds a qc:handover:* key would fail its next save.
-- Permission keys live in "roles"."permissions" (see 20261016120000_rbac_org_structure).
-- Data only: no schema change, no table or column drop. Keeps the order of the other keys. Safe to run twice.
UPDATE "roles"
SET "permissions" = ARRAY(
  SELECT t.p FROM unnest("permissions") WITH ORDINALITY AS t(p, n)
  WHERE t.p NOT LIKE 'qc:handover:%'
  ORDER BY t.n
)
WHERE EXISTS (SELECT 1 FROM unnest("permissions") AS p WHERE p LIKE 'qc:handover:%');
