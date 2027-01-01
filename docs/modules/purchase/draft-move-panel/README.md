# Purchase — Draft PO move panel

Status: Implemented on `feature/po-change-supplier-sheet` ([plan](../../../plans/2026-12-31-draft-move-panel.md)), QA pending. Tier: Full. Files: [ui.md](ui.md), [api.md](api.md), [flow.md](flow.md). No `data.md`: no model changes ([flow.md](flow.md#data-effects)).
Owner modules: backend `apps/api/src/modules/application/purchase/po/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po`
Source: user request 2026-12-31 with a screenshot of the page "Ganti Supplier".
Depends on: [Draft PO flexibility (PU2)](../draft-flexibility/README.md), implemented on `staging`. "PU2 BRn" names a rule of that README.

## Purpose

Purchase staff regroup Draft POs before submit. Today a supplier change and a split are two pages with two forms.
This change combines them in one dialog, "Ubah Supplier". It also opens "Ubah Supplier" and "Gabung Draft" from the PO table.

## Problem and impact

- Problem: one action cannot divide a quantity and change the supplier. The buyer splits the draft, opens the new draft, and changes its supplier.
- Problem: the page "Ganti Supplier" is a dead end when the item has no other linked supplier. The buyer cannot separate the item there.
- Problem: the PO table offers only the detail link. Each regroup starts with an extra page.
- Who: Purchase staff with `purchase:po:<category>:write`. The PO approver reads the result.
- Outcome: the buyer picks items, quantities, a supplier (kept or new), and a destination in one panel, with one save.
- Success signal: from the table, a buyer moves 3,000 of 7,000 Pcs of "Box UK S" to another supplier in one save. The WO totals do not change.
- Non-goals: a change after `DRAFT` (PU3). More than one destination per save. A new permission key. A database migration.
- Non-goals: a change of the page "Pisah Priority". A change of `item_suppliers`. A block on the MOQ.
- Affected modules: `purchase/po` (supplier change, split, merge, list, detail). `item` supplier links are read only.

## Codebase findings

CodeGraph: this worktree has no index; text search was used. Development data: not read. Base: `origin/staging` at `a18225ca5`.
Service paths are under `apps/api/src/modules/application/purchase/po/`. Web paths are under `apps/web/src/features/purchase/po/`.

- Exists: the supplier change moves whole lines only (`line_slugs`), and refuses the current supplier with "Pilih supplier lain" (`supplier-change/supplier-change.service.ts`).
- Exists: the supplier change offers a new draft or an existing draft of the new supplier (`target`, `packages/shared/src/purchase/po/supplier-change/supplier-change.schema.ts`).
- Exists: the split divides quantities, keeps the supplier, and always creates new drafts (`split/split.service.ts`, `createDrafts`).
- Exists: `supplierOptions` leaves out the current supplier (`supplier-change/supplier-change.service.ts`).
- Exists: the PO table has a detail arrow as its only row action (`components/po-list-table.tsx`, column `actions`).
- Exists: `item_suppliers.min_buy` holds the MOQ. The Recommendation approve shows it as information only (`recommendation-approval/recommendation-approval.plan.shared.ts:79`).
- Exists: PU2 BR19 applies per item, not per supplier (`po.service.ts:2050`). An item of an old Work Order line stays in one active PO per month. A Recommendation line is outside the rule.
- Reuse: `planDivide` and `planJoin` divide and join a line with its WO allocations and manual quantity (`draft-action/draft-action.lines.shared.ts`).
- Reuse: the action transaction, locks, idempotency key, history, and WO sum guard in `draft-action/`.
- Reuse: `usePanelGuard` (`apps/web/src/hooks/use-panel-guard.ts`) and the menu "Pilih aksi" pattern (`apps/web/src/features/warehouse/components/table/row-actions.tsx`).
- Constraint: a PO holds one line per item and unit (`apps/api/prisma/schema.prisma:2502`). A divided part cannot sit beside its twin.
- Affected: the link "Ganti Supplier" of the blocker strip, the item row button, the detail menu, and the toolbar action "Gabungkan (n)".
- Affected: `feature/po-draft-wa-item-list` (another open branch) also changes `components/po-list-table.tsx`. A merge conflict is possible.
- Not found: an action that divides a quantity and changes the supplier in one request.
- Practice: a buyer splits a line of 50 into 30 units from one supplier and 20 from another. (Oracle, Split a Requisition Line, <https://docs.oracle.com/en/cloud/saas/procurement/25c/oaprc/split-a-requisition-line.html>). The page does not show a supplier field in the split window.
- Practice: the split of a requisition line opens in a drawer. (Oracle Procurement 25C, <https://docs.oracle.com/en/cloud/saas/readiness/scm/25c/proc25c/25C-procurement-wn-f38413.htm>)
- Recommendation: one move action takes a quantity per line, a supplier, and a destination. No migration is needed.

## Challenge (weak points of the request)

1. A side panel with line items deviates from DS-F04. The user chose the panel (2026-12-31). The design records the deviation, as for "Ubah PO". Since 2027-01-01 the container is a dialog (user); DS-F04 also keeps forms out of a dialog, so the deviation stays.
2. The merge form has comparison tables. A side panel is narrower than the page. The user chose the panel (2026-12-31). The dialog of 2027-01-01 is wider (896 px).
3. One destination per save replaces the split into 10 parts. Three drafts need two saves. The user accepted this (2026-12-31).
4. A divided quantity can fall under the MOQ. → BR9.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchase staff | Ubah Supplier, Gabung Draft | `purchase:po:<category>:write`; a supplier of another category needs its `:write` too (PU2 BR6) | PO category | implemented |
| Purchase staff | Detail | `purchase:po:<category>:read` | PO category | implemented |

## Scope

In scope:
- The panel "Ubah Supplier": it replaces the pages "Ganti Supplier" and "Pisah Draft".
- The panel "Gabung Draft": it replaces the page "Gabung Draft".
- The row menu "Pilih aksi" in the PO table and the PO cards.

Out of scope:
- "Pisah Priority": its page and its menu entry stay.
- A split into two or more new drafts in one save.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The row menu "Pilih aksi" of a `DRAFT` PO holds "Detail", "Ubah Supplier", and "Gabung Draft", in this order. | user 2026-12-31 | UI | implemented |
| BR2 | A row menu shows only the actions the user can run on that PO. When only "Detail" remains, the row keeps the direct detail link. | DS-G04; S05 | UI | implemented |
| BR3 | "Ubah Supplier" and "Gabung Draft" open a centered dialog over the current screen, from the table and from the PO detail. | user 2026-12-31 (over the screen); user 2027-01-01 (dialog, was a side panel) | UI | implemented |
| BR4 | One save of "Ubah Supplier" moves one or more lines to one destination draft. Each line has a move quantity above 0 and at most its ordered quantity. The rest stays in the origin draft. | user 2026-12-31 | service + UI | implemented |
| BR5 | The supplier of the moved lines is the current supplier or another supplier that PU2 BR3 allows. | user 2026-12-31 | service + UI | implemented |
| BR6 | The destination is a new draft or an existing compatible draft of the chosen supplier (PU2 BR2, BR7, BR22). This also holds for the current supplier. | user 2026-12-31 | service + UI | implemented |
| BR7 | With the current supplier, a quantity must stay in the origin draft. A move of every full line is refused. | user 2026-12-31 (start bundle); a merge does the rest (PU2 BR7) | service + UI | implemented |
| BR8 | With another supplier, a move of every full line changes the supplier of the whole draft. The draft keeps its slug (PU2 BR1). | PU2 BR1 | service | implemented |
| BR9 | The panel warns when an item on the destination draft is under the MOQ of the chosen supplier. The warning shows the quantity and the MOQ in the item unit. It never refuses the save. | user 2026-12-31; recommendation BR10 | service + UI | implemented |
| BR10 | With the current supplier, a moved line keeps its price. With another supplier, the price follows PU2 BR3. A line that joins a line of the destination takes the price of that line (PU2 BR24). | PU2 BR3, BR10, BR24 | service | implemented |
| BR11 | The change note is required with another supplier (PU2 BR21) and optional with the current supplier (PU2 BR15). | PU2 BR15, BR21 | service + form | implemented |
| BR12 | The total per WO is the same before and after a move (PU2 BR12). A divided line keeps the WO, the sign-off, and the Priority on each part. | PU2 BR12, BR14 | service | implemented |
| BR13 | An item of an old Work Order line without a Recommendation allocation cannot be in two drafts that are not `MANUAL` (PU2 BR19). The refusal names the item. | PU2 BR19 | service | implemented |
| BR14 | "Gabung Draft" from a row or a detail uses that PO as the main draft. "Gabungkan (n)" of the selection toolbar opens the same panel with the selected drafts. The merge rules do not change (PU2 BR7–BR9). | user 2026-12-31 | UI | implemented |
| BR15 | The PO detail menu holds "Ubah Supplier" in place of "Ganti Supplier" and "Pisah Draft". | user 2026-12-31 | UI | implemented |

## Acceptance criteria

Base data: DPO-A is `DRAFT`, supplier A, IDR. It holds Box UK S 7,000 Pcs at Rp1,000 and Box UK L 2,000 Pcs at Rp1,500. Its total is Rp10,000,000.
Both lines hold a Recommendation allocation for the full quantity, unless the row says "manual". Supplier B (IDR) links Box UK S at Rp900.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given DPO-A in the tab "Draft" and a buyer with `:read` and `:write`, when the buyer opens "Pilih aksi", then it lists "Detail", "Ubah Supplier", and "Gabung Draft". | `/purchase/po` | UI test |
| AC2 | BR2 | Given a user with only `:read`, or an `ORDERED` PO, when the user looks at the row, then it shows only the direct detail link. | `/purchase/po` | UI test |
| AC3 | BR3 | Given the PO table with an active search, when the buyer opens "Ubah Supplier" and closes the panel, then the table keeps its search and tab. | `/purchase/po` | UI test |
| AC4 | BR4, BR5, BR12 | Given DPO-A, when the buyer moves 3,000 Box UK S to supplier B in a new draft with a note, then DPO-A holds 4,000 Box UK S and 2,000 Box UK L (Rp7,000,000). The new draft of B holds 3,000 at Rp900 (Rp2,700,000). The WO of Box UK S still totals 7,000. | panel "Ubah Supplier" | service test |
| AC5 | BR4 | Given DPO-A, when a request moves 7,500 Box UK S, then it is refused with 422 and nothing changes. | - | route test |
| AC6 | BR4 | Given DPO-A, when a request moves 0 Box UK S, then it is refused with 400 and nothing changes. | - | route test |
| AC7 | BR5, BR10, BR11 | Given DPO-A and an item without another linked supplier, when the buyer keeps supplier A and moves Box UK L 2,000 to a new draft without a note, then the new draft of A holds Box UK L at Rp1,500 (Rp3,000,000). | panel "Ubah Supplier" | service test |
| AC8 | BR6, BR10 | Given DPO-A with manual lines and manual draft DPO-B of supplier A with Box UK L 1,000 at Rp1,600, when the buyer moves 500 Box UK L to DPO-B, then DPO-A holds 1,500 Box UK L and DPO-B holds one line of 1,500 at Rp1,600. | panel "Ubah Supplier" | service test |
| AC9 | BR6 | Given a draft of supplier A with Box UK S of another WO, when the buyer moves Box UK S with supplier A, then that draft shows disabled with its cause (PU2 BR22). | panel "Ubah Supplier" | service test + UI test |
| AC10 | BR7 | Given DPO-A and supplier A kept, when the buyer selects both lines with full quantities, then "Simpan" is disabled with its reason, and a direct request is refused. | panel "Ubah Supplier" | UI test + service test |
| AC11 | BR8 | Given supplier B also links Box UK L at Rp1,400, when the buyer moves both full lines to B with a note, then DPO-A keeps its slug, its supplier is B, and its total is Rp9,100,000. | panel "Ubah Supplier" | service test |
| AC12 | BR9 | Given the MOQ of B for Box UK S is 5,000 Pcs, when the buyer moves 3,000 to B in a new draft, then the panel warns with 3,000 and 5,000, and the save works. | panel "Ubah Supplier" | service test + UI test |
| AC13 | BR9 | Given B has no MOQ for Box UK S, or its MOQ is 3,000, when the buyer moves 3,000, then no MOQ warning shows. | panel "Ubah Supplier" | service test |
| AC14 | BR11 | Given DPO-A and supplier B, when the buyer saves without a note, then the note field shows its error and nothing changes. | panel "Ubah Supplier" | route test + UI test |
| AC15 | BR13 | Given Box UK S holds an old Work Order allocation, when the buyer moves 3,000 of 7,000 to B, then the move is refused, the refusal names Box UK S, and nothing changes. | panel "Ubah Supplier" | service test |
| AC16 | BR14 | Given DPO-A and another draft of supplier A, when the buyer opens "Gabung Draft" from the row of DPO-A, then the panel shows DPO-A as the main draft and lets the buyer add the other draft. | panel "Gabung Draft" | UI test |
| AC17 | BR14 | Given two selected drafts of supplier A, when the buyer clicks "Gabungkan (2)", then the panel "Gabung Draft" opens with both drafts. | `/purchase/po` | UI test |
| AC18 | BR15 | Given DPO-A, when the buyer opens "Lainnya" on the detail, then it holds "Ubah Supplier" and "Gabung Draft", and no "Ganti Supplier" or "Pisah Draft". | `/purchase/po/$slug` | UI test |
| AC19 | BR3 | Given a changed quantity in the panel, when the buyer closes it, then the panel asks "Buang perubahan?" first. | panel "Ubah Supplier" | UI test |

QA scope: report needed: black box AC1–AC19, white box BR1–BR15.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Raise a WO total | A request moves more than the line quantity | 422; nothing changes; the WO total stays | BR4, BR12, S10 | service test | implemented |
| AB2 | Forged values | The client sends a price, a total, a sign-off id, or a Priority | 400 by the strict schema; the server computes the values | BR10, BR12, S10 | route test | implemented |
| AB3 | Cross-category move | A buyer with LOCAL keys moves a quantity to an IMPORT supplier | 403; nothing changes | PU2 BR6, S05 | route test | implemented |
| AB4 | Cross-scope destination | A request names a destination draft of a category without the key | 404; nothing changes | BR6, S05, S09 | route test | implemented |
| AB5 | Double submit | The same save twice, or in parallel | One move; the replay returns the first result | PU2 BR18, S11 | race test | implemented |
| AB6 | Parallel moves | Two buyers each move 5,000 of one 7,000 line at the same time | One success; the other gets 409 for the stale version | PU2 BR17, D12, D14 | race test | implemented |
| AB7 | Hidden supplier change | A request changes the supplier without a note | 400; with a note, the approver sees "Supplier diubah" for a divided line too | BR11, PU2 BR21 | service test | implemented |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-31; Codebase findings |
| C2 | Actors, permissions, scope | Clear | existing keys (PU2 BR6); no new key |
| C3 | Scope and non-goals | Clear | user 2026-12-31 |
| C4 | Rules and examples | Clear | BR1–BR15, AC1–AC19 |
| C5 | Data, lifecycle, delete strategy | Clear | PU2 BR8, BR12; no new entity |
| C6 | States and transitions | Clear | `DRAFT` only (PU2 BR5); the stale version answers 409 (PU2 BR17) |
| C7 | UX flow and list mode | Clear | user 2026-12-31; ASSUMPTION-1 to ASSUMPTION-4; the list mode does not change |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB7 |
| C9 | Integrations and background work | N/A | No integration or job is touched |
| C10 | Non-functional, privacy, compliance | Clear | at most 100 lines per draft (PU2 BR7); history and activity log (PU2 BR15) |
| C11 | Impact on modules and the contract | Clear | supplier change contract; Codebase findings, "Affected" |
| C12 | Terminology | Clear | "Ubah Supplier" (user 2026-12-31); ASSUMPTION-1 |
| C13 | Completion signal | Clear | AC1–AC19 |

## Clarifications

### Session 2026-12-31

- Q: What happens to the old menus and pages? → A: the panel replaces "Ganti Supplier" and "Pisah Draft" (user). Applied: BR15, Scope.
- Q: What does "Gabung Draft" open from the table? → A: a side panel too (user). Applied: BR3, BR14.
- Q: Can a part of a quantity move to another supplier? → A: first "use feature-discovery to check this", then yes, in one save (user). Applied: BR4, BR5.
- Q: Where can a line go when the supplier stays? → A: a new draft or an existing draft of the same supplier (user). Applied: BR6.
- Q: What happens under the MOQ? → A: a warning; the save still works (user). Applied: BR9.
- ASSUMPTION-1: "Ubah Supplier" replaces "Ganti Supplier" on every button, menu, and link. The history text "Supplier diganti" stays.
- ASSUMPTION-2: after a save, the panel closes and the user stays on the same screen. A toast names the destination draft, and the data reloads.
- ASSUMPTION-3: the button on an item row of the PO detail stays. It opens the panel with that item selected.
- ASSUMPTION-4: an old address of a removed page opens the PO detail or the PO list, not an error page.

### Session 2027-01-01

- Q: Which container do both forms use? → A: a centered popup form, not the panel from the right (user). Applied: BR3. In these docs, "panel" means this dialog.

## SOP decisions

| Rule | Decision |
|---|---|
| H06 | Additive request. The supplier change route takes `lines[]`; the PU2 request stays valid. No new endpoint |
| H06 | The split keeps `kind = LINES` for this release without a screen. The removal is a follow-up |
| S01, S05 | Existing keys. `:write` of the PO category and of the supplier category; a destination outside the scope answers 404 |
| S10 | The client sends slugs, quantities, and a note. The server computes prices, totals, and allocations |
| S11 | The PU2 scope `supplier-change` and its key row. A replay returns the first result |
| D12, D14 | `expected_version` per draft and the PU2 lock order. No check runs outside the locks in a write |
| D11 | No delete strategy changes. A joined whole line is deleted as in PU2 |
| D09 | The moved lines load and write in batches. The divided lines are at most 100 |
| J02 | Direct call, no job. At most 100 lines and 2 drafts |
| FD04 | The panel state is React state, not list state. The list URL does not change |

## Ready

Ready: 2026-12-31, Kujangga

SA hand-off note (2026-12-31). Self-review part A: every BR has an AC, every AC names its screen or `-`, every matrix cell is
filled. Open questions for `ARC`: none. SA executor: claude:claude-opus-5-6 (inline). The same holder holds `ARC`.

## Open questions

None.
