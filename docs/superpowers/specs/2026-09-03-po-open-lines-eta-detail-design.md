# Purchase → Open PO List: Estimasi Tiba + Hari Tersisa + Tombol Detail

**Date:** 2026-09-03
**Branch:** `feature/po-open-by-rm-list` (follow-up on the same branch as
`2026-09-03-po-open-by-rm-list-design.md`)
**Status:** Approved design
**Scope:** Backend (small delta to `open-lines` service/contract) + Frontend
(Open PO list page only). Adds a per-line estimated-arrival column with a
days-remaining countdown and an explicit Detail button to the flat Open PO
list (`/purchase/po/{fragrance,import,local}`). Draft pages and all other
endpoints are untouched.

## 1. Decision Summary

The flat Open PO list (one row = one open RM+PO line) currently shows Kode PO ·
RM · Supplier · Status · Tanggal PO · Order/Terima/Open. Buyers review this list
to decide which open lines will arrive when. Two affordances are missing:

1. **Estimasi Tiba** — the per-line estimated arrival date, plus "how many days
   are left" until it arrives.
2. **Detail** — an explicit row action linking to the PO detail page.

User decisions (brainstorm):

- **Scope:** only the Open PO pages (`mode === "open"`). Draft pages already
  have a Detail button and are unchanged.
- **Date source:** the per-RM/line estimate used by the PO detail page —
  `estimated_arrival_date = po_date + lead_time` where `lead_time` comes from
  the PO supplier's `supplier_materials` row for that RM. `null` when the lead
  time is not registered, mirroring detail behavior.
- **Countdown semantics:** computed client-side against the real current date —
  `0` → "Hari ini", `1` → "Besok", `>1` → "N hari lagi", past → "Terlambat N
  hari" (destructive color), `null` → "—".

Why per-line lead-time (not the PO header's `expected_delivery_date`): the list
is RM-line oriented and "Estimasi Tiba" is the term the detail page already uses
per item; the header delivery date is a PO-level commitment that is often unset
for candidate-generated POs.

## 2. Backend Delta

### 2.1 Shared contract

`packages/shared/src/purchase/po/open-lines.schema.ts` — add one field to the
response row:

```ts
estimated_arrival_date: zDate.nullable(),
```

No query-schema change. The wire contract otherwise stays identical to
`2026-09-03-po-open-by-rm-list-design.md` §3.

### 2.2 Service (`open-lines.service.ts`)

In the `eligible_lines` CTE, join the lead time of the PO supplier for the row's
RM and add the computed date:

```sql
LEFT JOIN supplier_materials sm
       ON sm.supplier_id = po.supplier_id
      AND sm.raw_material_id = si.rm_id
...
(po.po_date + sm.lead_time) AS estimated_arrival_date,
```

Postgres `date + integer` adds calendar days and yields `NULL` automatically
when `sm.lead_time IS NULL`. `supplier_materials` is 1:1 per
`(supplier_id, raw_material_id)` (its `@@unique`), so no row fan-out.

`OpenLineRow` gains `estimated_arrival_date: Date | null`; `mapRow` passes it
through. `cancelled_qty` remains internal-only.

## 3. Frontend

Scope: only `PurchaseOrderOpenLineList` renderers — `po-open-lines-table.tsx`
(desktop) and `po-open-lines-card.tsx` (mobile). Query/hook/transport unchanged
(the shared schema parse in `po.service.ts::listOpenLines` already validates the
new field automatically once the backend emits it).

### 3.1 Days-remaining helper

New small module `apps/web/src/features/purchase/po/components/po-open-lines-eta.ts`
exporting:

```ts
export function getOpenLineEtaDays(date: Date, today: Date): number
// whole calendar days difference, date-only (UTC), sign preserved
export function formatOpenLineEta(date: Date | null, today?: Date): string
// "Hari ini" | "Besok" | "N hari lagi" | "Terlambat N hari" | "—"
export function isOpenLineEtaOverdue(date: Date | null, today?: Date): boolean
```

`today` defaults to `new Date()` but is injectable for deterministic tests.
Both renderers consume the helper — no duplicated arithmetic.

### 3.2 Desktop table column "Estimasi Tiba"

New column after "Tanggal PO": stacked date + countdown label; countdown uses
semantic tokens only (default `text-muted-foreground`, overdue
`text-destructive`).

### 3.3 Detail button

- **Desktop:** new right-most action column (pattern of `po-list-table.tsx`):
  outline icon button `Eye` + "Detail", wrapped in `Link` to
  `/purchase/po/$slug` with `params={{ slug: line.po_slug }}`.
- **Mobile card:** "Detail" button at the bottom of the card (pattern of
  `po-list-card.tsx`). The existing Kode PO links stay as-is.

## 4. Error Handling

No new error surface: no new endpoint, no new permission, same 400/403/200
behavior. A missing lead time is a legitimate value (`null`), not an error.

## 5. Tests

- **Shared** (`open-lines.schema.test.ts`): response row with a wire date parses
  to `Date`; row with `null` passes; omitting the key fails (field is required,
  nullable).
- **Backend service** (`open-lines.service.test.ts`): seed a `supplier_material`
  row (`lead_time` e.g. 14) for the LOCAL supplier + RM-OPEN-A; assert
  `PO-LOCAL-B`'s line returns `estimated_arrival_date` = its `po_date` + 14 days;
  assert a line without a registered lead time returns `null`. Existing
  eligibility/search/pagination assertions are untouched.
- **Frontend renderer** (`po-open-lines.test.tsx`): fixture gains
  `estimated_arrival_date`; table renders the "Estimasi Tiba" heading + date;
  Detail link points at `/purchase/po/{po_slug}`; mobile card shows the Detail
  button. `po-open-lines-eta` unit tests (exact with fixed `today`):
  today/next-day/future/past/null cases.
- **Page test** (`components/index.test.tsx`): Open fixture gains the field so
  the page still renders; Detail button presence on the desktop row is asserted
  once (mobile/desktop both render in jsdom, use `getAllByRole`).

## 6. Non-goals

- No change to Draft pages, `po.service.ts::list()`, `open-by-rm/`, the query
  contract, or the endpoint path.
- No server-computed "days left" (client clock owns the countdown so the value
  is always current on re-render/refetch).
- No new permission key; no new pagination/sort field.
- No visual redesign of existing columns; `Tanggal PO` and `Estimasi Tiba`
  remain separate columns.

## 7. Monorepo Development Flow

Small delta on the existing feature branch; both tracks are already open.
Sequence: shared contract → backend service → frontend helper/table/card →
tests → docs. Backend and frontend edits are disjoint after the shared contract
lands, so they can proceed in parallel.

## 8. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | The new field is added to the shared `open-lines.schema.ts`; the backend re-export file is unchanged. |
| Schema pairs + Iron Law (R005) | N/A | Same read-only Query+Response endpoint; one nullable field added to the existing Response schema. |
| Mutation handler logActivity (R002) | N/A | Read-only GET; no mutation. |
| ≥2 mutations → $transaction (R003) / single-mutation try-catch (R007) | N/A | No mutations. |
| ApiResponse not c.json (R004) | N/A | No controller change. |
| Route default export (R006) | N/A | No route change. |
| DB-isolation — only service touches prisma (D1) | yes | Only `open-lines.service.ts` changes; still the only file importing `config/prisma`. |
| Raw SQL safety (backend-service §B) | yes | The `LEFT JOIN supplier_materials` and `po.po_date + sm.lead_time` expression are static, parameter-free additions to the existing typed `Prisma.sql` CTE; `OpenLineRow` stays explicitly typed; no `any`, no interpolation. |
| Index design (backend-database) | yes | `supplier_materials` is joined on its `@@unique([supplier_id, raw_material_id])`; no new column/index/migration. |
| Type safety — no any (R001) | yes | Field typed `Date \| null` in row + DTO; no casts. |
| No z.coerce.* (R009) | yes | Response date uses the shared `zDate` boundary helper, consistent with the rest of the schema. |
| Testing — unit + integration (backend-testing) | yes | §5 — service test asserts estimated-arrival mapping incl. the null case. |

## 9. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any (F001) | yes | New helper and columns are typed against `ResponsePurchaseOrderOpenLineDTO`; no `any`. |
| Return type `unknown` → specific DTO (F006) | N/A | No new exported data function beyond pure typed helpers returning `number`/`string`/`boolean`. |
| Mutation-hook naming (F002) / useMutation generic (F004) | N/A | No mutation added. |
| Component ≤400 lines (F003, advisory) | yes | Table/card grow by one column + one action; both stay far below the ceiling. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | No FE-local schema; the new DTO field flows through the existing shared import in `po.service.ts`. |
| No z.coerce.* (F007, BLOCKING) | N/A | No new FE coercion; dates arrive as `Date` via `zDate` parsing in the service. |
| No cross-feature .service import (FS1) | yes | New helper lives inside `features/purchase/po/components/`. |
| Layer direction (FL1-FL3) | yes | DTO → renderer columns/helper → card/table; no upward imports. |
| Leaf-prefix naming (FN1) | yes | `po-open-lines-eta.ts` beside the existing `po-open-lines-*` files. |
| Palette rules (frontend-ui-design) | yes | Countdown colors use semantic tokens (`text-muted-foreground`, `text-destructive`); no raw hex/named palettes. |

(End of file)
