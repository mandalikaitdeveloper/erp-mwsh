# Outlet on items (S10) — Data

No table, column, index, or constraint changes. One data-only migration. Rules: [README](README.md#business-rules).

## Sources the outlet screens read

| Data | Store | Key | Change in S10 |
|---|---|---|---|
| Sales and BARDAT month files | JSON files under `OUTLET_JSON_STORAGE_DIR` (`lib/outlet-json-storage.ts`, `lib/atomic-json-file.ts`) | `outlet_code`, `product_code`, `date` | none: no data move, no format change (weak point 1). ADR 0029 does not apply: no row holds an `fg_id` |
| Outlet master | `outlets` | `code` | none |
| Product master | was `finish_goods` by `code`; now `items` by `sku` with `type = 'FG'` | `items.sku` (unique over FG and RM, `schema.prisma` `Item.sku @unique`) | lookup moves (BR1–BR4) |
| Product category | was `finish_good_categories.slug`; now `item_categories.slug` (unique) through `items.category_id` | slug | BR6 |
| Others flag | was `finish_goods.is_others`; now `items.is_others` | – | BR7 |
| Product status | was `finish_goods.status` (`FGStatus`); now `items.status` (`ItemStatus`) | – | BR5 |

### Lookup rules

| Reader | Filter on `items` | Source |
|---|---|---|
| Upload preview and execute | `type = 'FG'`, `sku IN (codes)`, `deleted_at IS NULL`; any status | BR1, BR2 |
| Grid names | `type = 'FG'`, `sku IN (codes)`; Trash included | BR3 |
| Safety Stock | `type = 'FG'`, `sku IN (codes)`, `deleted_at IS NULL`; selects `name`, `status`, `category.slug`, `is_others` | BR4–BR7 |

Each reader keeps its existing batch of at most 1000 codes per query
(`apps/api/src/modules/application/outlet/safety-stock/safety-stock.service.ts:16,24-35`,
`apps/api/src/modules/application/outlet/view/view.service.ts:19-27`; D09, no N+1). The upload now batches its lookup by 1000 codes too
(`apps/api/src/modules/application/outlet/upload/upload.service.ts`, S10 T7; it read all codes in one query before). `items.sku` has a unique index, so `sku IN (...)` uses it.

## Old outlet stock rows

`fg_stocks` rows with an outlet `location_id` stay. S10 removes their only ERP reader (BR9). The integration stock
documents still write them until S11. S12 decides their end with the FG and RM tables. Nothing deletes them.

## Role key migration (BR12)

- Table `roles`, column `permissions text[]` (`20261016120000_rbac_org_structure`). No CHECK constraint on the column.
- One data-only migration removes the value `outlet:stock:read` from every role that holds it. It keeps the order of the
  other values (`unnest … WITH ORDINALITY`, `ORDER BY` the ordinal), changes only matching rows (`WHERE 'outlet:stock:read' = ANY(permissions)`),
  and is safe to run twice. Pattern: `20261214120000_remove_handover_role_permissions/migration.sql`.
- Before it: the S7f migration already gave every holder `outlet:item-stock:read`
  (`20261205170727_item_stock_s7f_outlet_columns/migration.sql:53`). The new migration does not grant anything.
- Development data: 1 role (`dev`) holds the key in the `flamboyan` database. Production count: read on the release
  clone (S12 runbook); the migration has no count limit.
- Rollback: a code rollback leaves the roles without the key. The key guards no route after S10, so no access is lost.
  To restore the key on a role, an administrator adds it in the role screen after the code rollback.
- Rehearsal: run the migration on a production clone with the release gate (Decision 2026-12-07 item 4).

## Delete strategy

No new entity. No delete path changes.

## Browser storage

Safety Stock preferences: key `outlet.sales-safety-stock.prefs.v1` → `outlet.sales-safety-stock.prefs.v2` (BR8). The v1
value stays in the browser and is not read. Its content is the user's own filter choice, not personal data.
