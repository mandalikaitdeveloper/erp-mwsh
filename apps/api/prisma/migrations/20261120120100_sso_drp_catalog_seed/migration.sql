-- DRP catalog seed (BR30, L072): the 8 drp:* keys of the static registry become catalog rows of the
-- client that holds sso:drp:access. Values copied from packages/shared/src/rbac/permissions.ts,
-- permission-levels.ts, and permission-dependencies.ts at the contract commit.
-- No roles row changes: Jabatan keep their strings. No client with sso:drp:access = no row.
INSERT INTO "integration_sso_permissions" ("id", "client_id", "key", "description", "group_label", "level", "depends_on", "updated_at")
SELECT gen_random_uuid()::text, c."id", v."key", v."description", 'DRP', v."level", v."depends_on", now()
FROM "integration_clients" c
CROSS JOIN (VALUES
  ('drp:activity-log:read',   'Lihat log aktivitas DRP',                 'view', ARRAY[]::TEXT[]),
  ('drp:activity-log:clean',  'Bersihkan log aktivitas DRP',             'full', ARRAY['drp:activity-log:read']),
  ('drp:integration:read',    'Lihat client & API key integrasi DRP',    'view', ARRAY[]::TEXT[]),
  ('drp:integration:manage',  'Kelola client & API key integrasi DRP',   'full', ARRAY['drp:integration:read']),
  ('drp:finished-goods:read', 'Lihat katalog produk jadi di DRP',        'view', ARRAY[]::TEXT[]),
  ('drp:warehouse:read',      'Lihat gudang di DRP',                     'view', ARRAY[]::TEXT[]),
  ('drp:outlet:read',         'Lihat outlet di DRP',                     'view', ARRAY[]::TEXT[]),
  ('drp:fg-grouping:read',    'Lihat FG Grouping di DRP',                'view', ARRAY[]::TEXT[])
) AS v("key", "description", "level", "depends_on")
WHERE c."sso_access_permission" = 'sso:drp:access'
ON CONFLICT ("key") DO NOTHING;
