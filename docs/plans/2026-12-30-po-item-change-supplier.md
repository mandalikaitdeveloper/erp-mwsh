# Plan: Ganti Supplier per PO item

Date: 2026-12-30 · Branch: `feature/po-item-ganti-supplier` (flow §2.0) · Tier: Fast · Job: feature
Modules: [purchase/draft-flexibility](../modules/purchase/draft-flexibility/README.md)

## Brief

- Goal: Purchase staff cannot find "Ganti Supplier" from the item, and the page gives no way forward when the RM has no other supplier.
- Expected result: each item row of a `DRAFT` has "Ganti Supplier". It opens the existing page with that item checked. The page says that a part of the items moves to another draft. An empty supplier list links to the item master.
- Non-goals: no change for a PO that is not `DRAFT` (user 2026-12-30: an open PO must not change freely). No supplier dropdown in the row. No API, contract, or permission change. No button in "Ubah Draf", in the expanded table "Lihat Rincian", or in the PO list.

## Design

- One PO has one supplier, so an item change moves the line to another Draft PO (BR2). A one-line draft changes as a whole (BR1).
- N1: the row action navigates to `/purchase/po/$slug/supplier?lines=<line slug>`. The route already reads `lines` (`supplier-change-search.ts`). It shows only with `status === "DRAFT"` and `canEdit`, else the column "Aksi" is absent (DS-B02, DS-G04). The header menu entry stays for the whole draft.
- N2: the server stays the authority. It refuses `PENDING_APPROVAL` with `IN_APPROVAL` and every other status with "Hanya draft yang dapat diganti" (`supplier-change.service.test.ts:252`, `:267`).
- N3: with some lines checked, the section "Tujuan" shows "Item yang dipilih akan pindah ke draft PO lain. Item lainnya tetap di PO ini."
- N4: with no supplier option, each checked item gets a link to `/item/rm` or `/item/fg` with `search=<SKU>`, in a new tab, so the page keeps its input. "Muat Ulang" reads the options again, because the app does not refetch on focus (`lib/query.ts:7`). The link needs the item write key; without it the text is "Hubungi pengelola master item untuk menambahkan supplier."
- Tier reason: a new entry point to an existing action and existing routes. No Standard trigger applies.

Coverage: BR1, BR2, BR3, BR5 (existing rules, no change).

## Discovery

The user asked for a best-practice check at the Plan stop (2026-12-30). The rules exist already: PU2 BR1–BR6 and its Practice list. No rule changes.

- Practice: when one item needs another vendor, the buyer uses another document of that vendor and chooses per product row. (Odoo 18, Call for tenders, <https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/purchase/manage_deals/calls_for_tenders.html>; read through a page summary.) → N1, N3.
- Practice: an approved order changes only through "Request change". (Microsoft Learn, Dynamics 365, <https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/purchase-order-approval-confirmation>; the page does not name the vendor field.) → N1, N2.
- Practice: an action that affects one row sits in the row, in the last column, with one action per row. (SAP Fiori, Action Placement, <https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/action-placement>; read as a search excerpt, the page answers 403.) It matches DS-G04. → N1.
- Practice: an empty state links directly to the steps that fill it. (NN/g, <https://www.nngroup.com/articles/empty-state-interface-design/>) → N4.
- Codebase: a revision of an ordered PO also refuses a supplier (`packages/shared/src/purchase/po/amend/amend.schema.test.ts:34`).
- Not found: a primary source that describes a vendor change on a saved order line.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/purchase/po/components/po-detail-items.tsx`, `apps/web/src/features/purchase/po/components/po-detail.tsx`, `apps/web/src/test/purchase/po/components/po-detail-items.test.tsx`, `docs/modules/purchase/draft-flexibility/ui.md` (U3) | `frontend-design`, `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/po` (new cases fail first: link per line with its slug; absent for `PENDING_APPROVAL`, `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`, and without `canEdit`); visual: PO detail, desktop and mobile | – |
| T2 | fe | FE | ui | `apps/web/src/features/purchase/po/supplier-change/components/`, `apps/web/src/test/purchase/po/supplier-change/supplier-change-page.test.tsx`, `docs/modules/purchase/draft-flexibility/ui.md` (Ganti Supplier: Tujuan, states) | `frontend-design`, `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/po/supplier-change` (new cases fail first: move text only for a part of the lines; link per item with its SKU; no link without the write key; "Muat Ulang" reads again); visual: Ganti Supplier, empty supplier list | T1 |

## Execution Context

- Plan approved: PENDING
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:claude-opus-5-6, this session (user, 2026-12-30)
- Code reviewer: none (Fast feature, flow §2.0); the Fast security check still runs
- Review cap: n/a
- Finish: stop before push
- Team mode: team, from `docs/team.md`
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — Fast tier

Lessons: PENDING
