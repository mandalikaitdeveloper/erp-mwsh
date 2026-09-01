-- Replace retired Purchase Order keys with category-scoped equivalents so
-- non-system positions retain their previous lifecycle access.
UPDATE "positions" AS position
SET "permissions" = COALESCE(
  (
    SELECT array_agg(mapped.key ORDER BY mapped.ordinality, mapped.category_order)
    FROM (
      SELECT DISTINCT ON (replacement.key)
        replacement.key,
        permission.ordinality,
        replacement.category_order
      FROM unnest(position."permissions") WITH ORDINALITY AS permission(key, ordinality)
      CROSS JOIN LATERAL unnest(CASE permission.key
        WHEN 'purchase:po:read' THEN ARRAY['purchase:po:fragrance:read', 'purchase:po:import:read', 'purchase:po:local:read']
        WHEN 'purchase:po:create' THEN ARRAY['purchase:po:fragrance:write', 'purchase:po:import:write', 'purchase:po:local:write']
        WHEN 'purchase:po:delete' THEN ARRAY['purchase:po:fragrance:delete', 'purchase:po:import:delete', 'purchase:po:local:delete']
        WHEN 'purchase:po:order' THEN ARRAY['purchase:po:fragrance:order', 'purchase:po:import:order', 'purchase:po:local:order']
        WHEN 'purchase:receipt:create' THEN ARRAY['purchase:po:fragrance:receive', 'purchase:po:import:receive', 'purchase:po:local:receive']
        WHEN 'purchase:receipt:reverse' THEN ARRAY['purchase:po:fragrance:reverse', 'purchase:po:import:reverse', 'purchase:po:local:reverse']
        WHEN 'purchase:candidates:general:read' THEN ARRAY['purchase:po:import:read', 'purchase:po:local:read']
        WHEN 'purchase:candidates:fragrance:read' THEN ARRAY['purchase:po:fragrance:read']
        WHEN 'purchase:candidates:fragrance:create' THEN ARRAY['purchase:po:fragrance:write']
        ELSE ARRAY[permission.key]
      END) WITH ORDINALITY AS replacement(key, category_order)
      ORDER BY replacement.key, permission.ordinality, replacement.category_order
    ) AS mapped
  ),
  ARRAY[]::TEXT[]
)
WHERE position."permissions" && ARRAY[
  'purchase:po:read',
  'purchase:po:create',
  'purchase:po:delete',
  'purchase:po:order',
  'purchase:receipt:create',
  'purchase:receipt:reverse',
  'purchase:candidates:general:read',
  'purchase:candidates:fragrance:read',
  'purchase:candidates:fragrance:create'
]::TEXT[];
