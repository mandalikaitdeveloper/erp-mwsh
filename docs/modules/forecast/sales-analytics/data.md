# Sales Analytics — Data

Sales Analytics owns no Prisma model. It reads tables that `inventory` and `master` own. One
migration adds two search indexes on `finish_goods` (review F5). Schema source: `apps/api/prisma/schema.prisma`. Rules: [README.md](README.md).

## Read model

```mermaid
erDiagram
  finish_goods ||--o{ fg_issuances : "fg_id"
  issuance_channels ||--o{ fg_issuances : "channel_id"
  finish_good_categories ||--o{ finish_goods : "category_id"
  finish_good_sizes ||--o{ finish_goods : "size_id"
  units ||--o{ finish_goods : "unit_id"
```

| Table (model) | Fields read | Used for | Owner |
|---|---|---|---|
| `fg_issuances` (`FGIssuance`, `schema.prisma:1866`) | `fg_id`, `channel_id`, `year`, `month`, `qty` | month quantity (BR1), totals (BR8) | `inventory/issuance` |
| `issuance_channels` (`IssuanceChannel`, `schema.prisma:1850`) | `id`, `code`, `name`, `is_active` | channel filter and options (BR6) | `inventory/issuance` |
| `finish_goods` (`FinishGood`) | `id`, `slug`, `code`, `name`, `status`, `is_others`, `deleted_at`, `category_id`, `size_id`, `unit_id` | tab scope (BR2, BR3), row label, search, sort | `inventory/fg` |
| `finish_good_categories` (`FinishGoodCategory`) | `slug`, `name` | Hampers scope `slug LIKE 'hampers-%'` (BR3), row label | `master` |
| `finish_good_sizes` (`FinishGoodSize`) | `size` | row label | `master` |
| `units` (`Unit`) | `name` | row label | `master` |

## Decisions

| Decision | Reason |
|---|---|
| No new table or column | The window reads at most 25 months (24 + the month before) of `fg_issuances`. The indexes `[year, month]` and `[fg_id, year, month]` (`schema.prisma:1884-1885`) cover the range filter and the per-FG group. `finish_goods` has `[deleted_at]` and `[is_others, deleted_at]` |
| GIN trigram indexes `finish_goods_name_trgm_idx` on `name` and `finish_goods_code_trgm_idx` on `code` (`gin_trgm_ops`) | D02, S22: the search uses case-insensitive `contains`. `pg_trgm` exists (`apps/api/prisma/migrations/20260708062748_outlet_crud/migration.sql:74`). Additive; the FG master search gains too. Model `units` uses the same form (`schema.prisma:364`). User decision 2026-11-16 |
| Aggregate in SQL, page in SQL | One grouped query per request: Σ `qty` per FG and month, then sort and `LIMIT/OFFSET` on the FG total. No `await` per row (N+1, D-rules) |
| `qty` is `Int`; totals are integers | Σ of `Int` stays exact; only `percentage` is a rounded decimal (BR7) |
| Delete strategy | N/A: read-only. A soft-deleted FG (`deleted_at` set) leaves the tabs (BR2, BR3); its issuance rows stay as `inventory` keeps them |
