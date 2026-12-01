# Item issuance — Flows

Requirements: [README.md](README.md). API: [api.md](api.md). Data: [data.md](data.md).

## Record lifecycle

```mermaid
stateDiagram-v2
  [*] --> Open: save or import (first write of the key)
  Open --> Open: save or import (new qty)
  Open --> Locked: lock
  Locked --> Open: unlock
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| none → Open | `item:{type}-issuance:write` (save) or `:import` (import job) | period closed (BR4); item live, of the path type, eligible (BR2, BR3); channel exists and is active (BR6); `qty` valid (BR5) | insert; activity log | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| Open → Open | same | same; record not locked | `qty`, `updated_by`, `updated_at` change; activity log | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| Open → Locked | `item:{type}-issuance:lock` | period closed; item live and of the path type | `locked_at` = now, `locked_by` = actor; activity log | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| Locked → Open | `item:{type}-issuance:lock` | same | `locked_at`, `locked_by` = null; activity log | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |

There is no delete transition (data.md → Delete strategy).

## Save

```mermaid
sequenceDiagram
  participant U as Staff
  participant W as Web
  participant A as API
  participant D as Postgres
  U->>W: Simpan (Catat page)
  W->>A: PUT /api/app/item/issuance/{type}
  A->>A: requirePerm item:{type}-issuance:write, validate shared schema, period closed
  A->>D: transaction
  D-->>A: SELECT item FOR SHARE (live, type; RM: mode gate first, issuance-mode flow.md)
  A->>D: read channels by code (exist, active)
  A->>D: INSERT … ON CONFLICT (item_id, channel_id, year, month) DO UPDATE … WHERE locked_at IS NULL
  D-->>A: row count
  A-->>W: count < sent channels → 409 ISSUANCE_LOCKED (rollback)
  A-->>W: 200 entry
  A->>A: logActivity
```

- The item row lock `FOR SHARE` makes a parallel Trash, Others change, or permanent delete wait until the save commits (D14). A save that starts after a Trash reads the trashed row and answers 404.
- The upsert is one statement. `ON CONFLICT … DO UPDATE … WHERE locked_at IS NULL` locks each conflicting row, and PostgreSQL re-checks the `WHERE` on the current row, so a parallel lock and save never both win: the save either writes before the lock or counts a skipped row and answers 409 (BR7).
- Two parallel saves of the same key: the unique key serializes them; the last commit wins, and both answers describe a valid state (AB4). A unique violation or a serialization failure maps to 409 `CONFLICT`, as `throwIssuanceWriteError` today.
- The composite FK `(item_id, item_type)` is the last guard for BR2.

## Lock

`POST …/lock` runs one `updateMany` with `item_id`, `item_type`, `year`, `month`, and the optional channel, after the item check (live, of the path type). Lock sets `locked_at` and `locked_by`; unlock clears them. It answers `{ affected }`; 0 is a valid answer ("Tidak ada data issuance untuk pilihan ini."). No lock writes a new record.

## Import

1. **Preview.** `bodyLimit` 10 MiB before parsing (S06). The service parses the CSV, decides the mode from the header (api.md → CSV and import format), checks the header, period, and channel, and counts duplicate SKUs. It loads the items of all SKUs in one query and the existing records of the period in one query (no N+1, D09). Each entry gets a result: `write`, `unchanged`, `locked`, or `error`. The preview, with `year`, `month`, and the channel, is stored in Redis per owner for 1 hour (as `ImportCacheService` today).
2. **Execute.** One job with `jobId` = `import_id` (J03). A repeat execute, while the job runs or after it finished, answers 202 with the same job (AB5). The worker takes a Redis `SET NX` lock `item-issuance-import:<import_id>` and releases it in `finally`.
3. **Worker.** Entries go in batches of 500. Each batch is one transaction (D14) with a fixed number of queries, none per entry (D09):
   1. Lock the items of the batch `FOR SHARE` in id order and drop the entries whose item is no longer live, of the path type, or eligible (row error).
   2. Read the existing records of the batch keys `FOR UPDATE` in key order.
   3. Classify again: a locked record → `skipped_locked` with a warning; an equal value or a 0 over no record → `unchanged`.
   4. One `INSERT … SELECT FROM unnest(…) ON CONFLICT (item_id, channel_id, year, month) DO UPDATE … WHERE item_issuances.locked_at IS NULL` for the `write` entries.
   FG: a failed batch rolls back as a whole; its entries become `failed` and the next batch continues. RM (since 2026-11-30): one transaction for every batch, all or nothing ([issuance-mode flow.md](../issuance-mode/flow.md) → RM import worker). The counts go to the job status.
4. **Status.** `GET …/import/status/:import_id` reads the job progress and result.

## Item delete paths (BR13)

| Path | Change | Guard |
|---|---|---|
| Permanent delete (`DELETE /api/app/item/{type}/:id/permanent`) | The delete stays one statement. The Restrict FK refuses it when the item has issuance; the service maps the FK error (P2003) to 409 `ITEM_HAS_ISSUANCE`. No count before the delete (no check-then-act) | DB FK |
| Clean Trash (`DELETE /api/app/item/{type}/trash`, today one `DELETE … RETURNING sku` in `item/shared/item-trash.shared.ts:63-67`) | One transaction (D14): `SELECT id, sku, EXISTS (SELECT 1 FROM item_issuances WHERE item_id = items.id) AS has_issuance FROM items WHERE type = $1 AND deleted_at IS NOT NULL ORDER BY id FOR UPDATE` locks the Trash rows. `skipped` = locked rows with issuance. One `DELETE … WHERE id = ANY(<locked ids without issuance>) RETURNING sku` gives `count` and the SKUs for the log. A parallel restore of a locked row waits for the commit, then finds the row gone (404) or, for a skipped row, restores it after the answer; the answer describes the locked snapshot (review r1 F2). A new record for a trashed item is impossible (BR3); the FK refuses a row that slipped through, mapped to 409 `CONFLICT`. The plan adds a held-lock race test (Clean Trash against restore) | row locks + DB FK |
| Retention (`item-retention` job) | The archive batch selects only candidates `AND NOT EXISTS (SELECT 1 FROM item_issuances WHERE item_id = items.id)` (D11 "unreferenced rows"). An item with issuance stays in `items` and in Trash | `NOT EXISTS` + DB FK |

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| `item-issuance-import` | `ITEM_ISSUANCE_IMPORT` (new; the type is in the payload, as `ITEM_IMPORT`) | import execute | `jobId` = `import_id`; Redis `SET NX` `item-issuance-import:<import_id>` | 3 times, exponential backoff | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| `item-retention` (existing) | `ITEM_RETENTION` | daily | unchanged | unchanged | implemented ([plan](../../../plans/2026-11-27-item-issuance.md), changed query) |

Cross-module reads and writes:

| From | To | Kind | Why |
|---|---|---|---|
| `item/issuance` service | `issuance_channels` table (owned by `inventory/issuance/channel`) | Prisma read, no service import | BR6: one channel master |
| `inventory/issuance/channel` delete | `item_issuances` (new FK) | DB FK Restrict; the current mapping of P2003 to 409 `CHANNEL_HAS_ISSUANCES` (`channel.service.ts:105-110`) covers it without a code change | BR6 |
| `inventory/issuance/channel` route | new read keys | `requireAnyPerm` list gains `item:fg-issuance:read`, `item:rm-issuance:read` | ui.md → Permission matrix |
| Sidebar (`apps/web/src/components/layout/sidebar.config.ts`) | group "Issuance" | two new entries; current entries relabeled "(Lama)" | BR16 |

No forecast, Prodev, sales analytics, or Integration code reads `item_issuances` in this slice (BR18).
