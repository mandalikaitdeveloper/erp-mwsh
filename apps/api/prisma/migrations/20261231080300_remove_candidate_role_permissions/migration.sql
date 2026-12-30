-- purchase-estimate BR15: the six PO candidate keys leave every role. The role save refuses a key that is not in the registry.
-- Permission keys live in "roles"."permissions" (see 20261016120000_rbac_org_structure).
-- Data only: no schema change, no table or column drop. Keeps the order of the other keys. Safe to run twice.
UPDATE "roles"
SET "permissions" = ARRAY(
  SELECT t.p FROM unnest("permissions") WITH ORDINALITY AS t(p, n)
  WHERE t.p NOT IN (
    'purchase:po:fragrance:candidate-approve', 'purchase:po:fragrance:candidate-correction',
    'purchase:po:import:candidate-approve', 'purchase:po:import:candidate-correction',
    'purchase:po:local:candidate-approve', 'purchase:po:local:candidate-correction'
  )
  ORDER BY t.n
)
WHERE EXISTS (
  SELECT 1 FROM unnest("permissions") AS p
  WHERE p IN (
    'purchase:po:fragrance:candidate-approve', 'purchase:po:fragrance:candidate-correction',
    'purchase:po:import:candidate-approve', 'purchase:po:import:candidate-correction',
    'purchase:po:local:candidate-approve', 'purchase:po:local:candidate-correction'
  )
);
