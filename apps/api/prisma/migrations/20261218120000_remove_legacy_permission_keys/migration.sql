-- S12b (ADR 0031 Key map, BR15): remove the legacy permission keys from "roles"."permissions".
-- Permission keys live in "roles"."permissions" (see 20261016120000_rbac_org_structure).
-- Data only: no schema change, no table or column drop. This migration adds no key.
-- It runs after the copy migrations (20261127120000_item_module, 20261128100000_item_issuance,
-- 20261130072720_production_recipe, 20261130215634_item_stock_s7a), so each role already holds the item key.
-- Kept on purpose: inventory:issuance-channel:manage (the issuance channel code moves with this key unchanged).
-- Removed without a copy (least privilege, README AB4): inventory:stock-condition:read, inventory:fg-forecast:*,
-- inventory:rm-forecast:*. A role that only held those keys gets nothing in return.
-- Exact match on each key. array_remove keeps the order of the other keys. Safe to run twice.

-- Pre-check: list the roles that lose a mapped legacy key without holding its item key. It never fails.
DO $$
DECLARE
  lost RECORD;
BEGIN
  FOR lost IN
    SELECT r."slug" AS role_slug, array_agg(m.legacy ORDER BY m.legacy) AS legacy_keys
    FROM "roles" r
    JOIN (VALUES
      ('inventory:fg:read', 'item:fg:read'),
      ('inventory:fg:write', 'item:fg:write'),
      ('inventory:fg:delete', 'item:fg:delete'),
      ('inventory:rm:read', 'item:rm:read'),
      ('inventory:rm:write', 'item:rm:write'),
      ('inventory:rm:delete', 'item:rm:delete'),
      ('inventory:fg-stock:read', 'warehouse:item-stock:fg:read'),
      ('inventory:fg-stock:write', 'warehouse:item-stock:fg:write'),
      ('inventory:fg-stock:reject', 'warehouse:item-stock:fg:reject'),
      ('inventory:fg-stock:reverse-reject', 'warehouse:item-stock:fg:reverse-reject'),
      ('inventory:rm-stock:read', 'warehouse:item-stock:rm:read'),
      ('inventory:rm-stock:write', 'warehouse:item-stock:rm:write'),
      ('inventory:fg-issuance:read', 'item:fg-issuance:read'),
      ('inventory:fg-issuance:write', 'item:fg-issuance:write'),
      ('inventory:fg-issuance:lock', 'item:fg-issuance:lock'),
      ('inventory:fg-issuance:export', 'item:fg-issuance:export'),
      ('inventory:fg-issuance:import', 'item:fg-issuance:import'),
      ('inventory:rm-issuance:read', 'item:rm-issuance:read'),
      ('inventory:rm-issuance:write', 'item:rm-issuance:write'),
      ('inventory:rm-issuance:lock', 'item:rm-issuance:lock'),
      ('inventory:rm-issuance:export', 'item:rm-issuance:export'),
      ('inventory:rm-issuance:import', 'item:rm-issuance:import'),
      ('forecast:recipe:read', 'production:recipe:read'),
      ('forecast:recipe:write', 'production:recipe:write')
    ) AS m(legacy, item_key)
      ON m.legacy = ANY (r."permissions") AND NOT (m.item_key = ANY (r."permissions"))
    GROUP BY r."slug"
    ORDER BY r."slug"
  LOOP
    RAISE NOTICE 'role % loses % without its item key', lost.role_slug, lost.legacy_keys;
  END LOOP;
END $$;

-- Removal: one array_remove per legacy key.
DO $$
DECLARE
  legacy_key text;
BEGIN
  FOREACH legacy_key IN ARRAY ARRAY[
    'inventory:fg:read',
    'inventory:fg:write',
    'inventory:fg:delete',
    'inventory:rm:read',
    'inventory:rm:write',
    'inventory:rm:delete',
    'inventory:fg-stock:read',
    'inventory:fg-stock:write',
    'inventory:fg-stock:reject',
    'inventory:fg-stock:reverse-reject',
    'inventory:rm-stock:read',
    'inventory:rm-stock:write',
    'inventory:fg-issuance:read',
    'inventory:fg-issuance:write',
    'inventory:fg-issuance:lock',
    'inventory:fg-issuance:export',
    'inventory:fg-issuance:import',
    'inventory:rm-issuance:read',
    'inventory:rm-issuance:write',
    'inventory:rm-issuance:lock',
    'inventory:rm-issuance:export',
    'inventory:rm-issuance:import',
    'forecast:recipe:read',
    'forecast:recipe:write',
    'inventory:stock-condition:read',
    'inventory:fg-forecast:read',
    'inventory:fg-forecast:write',
    'inventory:rm-forecast:read',
    'inventory:rm-forecast:write'
  ]
  LOOP
    UPDATE "roles"
    SET "permissions" = array_remove("permissions", legacy_key)
    WHERE legacy_key = ANY ("permissions");
  END LOOP;
END $$;
