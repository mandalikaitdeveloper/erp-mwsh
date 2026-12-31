# QA: Draft PO move panel

Date: 2026-12-31 · Branch: `feature/po-change-supplier-sheet` · Plan: [2026-12-31-draft-move-panel](../plans/2026-12-31-draft-move-panel.md)
Modules: [purchase/draft-move-panel](../modules/purchase/draft-move-panel/README.md)
Head commit: `9af769c6e` · Team mode: team · QA holder: Kujangga
Result: PASS · Sign-off: pending

## Environment

- API: `localhost:3290` · Web: `localhost:3291` (Vite dev) · Database: `flamboyan_movepanel_dev`, seeded with synthetic data (never the production database)
- Accounts per role: Purchase staff with `:write` → `staff-purchasing`; read and approve only → `kepala-purchasing`; category Lokal only → `qa-local` (local database only)
- Tools: Playwright 1.65.1 with the Chromium headless shell, `fetch`, and SQL reads for the stored result
- Evidence folder: `.design-board/qa/draft-move-panel/` (gitignored). `seed.ts` builds the data, `api.cjs` holds 16 cases, and `ui.cjs` holds 25 cases. One run on the head commit: 41 of 41 PASS.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Open "Pilih aksi" on the row of dpo-001 | "Detail", "Ubah Supplier", "Gabung Draft" in this order | as expected | PASS | `01-row-menu.png` |
| BB2 | AC2 | permission | Open the tab "Draft" as the read-only account | no menu, only the detail link | no menu on a row; 84 detail links | PASS | `02-read-only.png` |
| BB3 | AC2 | negative | Look at the row of an `ORDERED` PO | only the detail link | as expected | PASS | `03-ordered.png` |
| BB4 | AC3 | main | Search dpo-001, open "Ubah Supplier", press "Batal" | search and tab stay; the focus returns to the menu button | as expected | PASS | `ui-results.json` |
| BB5 | AC4 | main | Move 3,000 of 7,000 Box UK S to supplier B in a new draft with a note | origin keeps 4,000 and Rp7,000,000; the new draft holds 3,000 at Rp900 | as expected; toast "1 item dipindah ke Draft ... (draft baru)"; read from the database | PASS | `05-panel-top.png`, `07-after-save.png` |
| BB6 | AC5 | boundary | API: move 7,500 of 7,000. Screen: type 7,500 | 422 and no change; "Maksimal 7.000" | 422 `PO_ACTION_BLOCKED`, version unchanged; field message shows | PASS | `api-results.json`, `12-field-messages.png` |
| BB7 | AC6 | negative | API: move 0 and -1. Screen: type 0 | 400 and no change; "Qty pindah harus lebih dari 0" | 400 twice; field message shows | PASS | `api-results.json`, `12-field-messages.png` |
| BB8 | AC7 | main | Keep the supplier, move Box UK L in full to a new draft without a note | new draft of the same supplier at the same price | as expected | PASS | `08-same-supplier.png` |
| BB9 | AC8 | main | Move 500 Box UK L to dpo-004 | dpo-004 holds one joined line at its own price | as expected | PASS | `09-existing-draft.png` |
| BB10 | AC9 | negative | Open the destination list with a draft that holds the same item of another WO | the draft is disabled with "RM sama dari WO berbeda" | as expected; the list scrolls in the panel | PASS | `04-blocked-destination.png` |
| BB11 | AC10 | negative | Keep the supplier with every line in full; then the same request to the API | "Simpan" disabled with its reason; 422 | as expected | PASS | `10-nothing-left.png`, `api-results.json` |
| BB12 | AC11 | main | Move every line in full to supplier B | the draft keeps its slug and gets supplier B; no "Tujuan" section | as expected | PASS | `11-whole-draft.png` |
| BB13 | AC12 | boundary | Move 3,000 with a MOQ of 5,000 | warning with 3.000 and 5.000 Pcs; the save works | as expected | PASS | `06-panel-bottom.png` |
| BB14 | AC13 | boundary | Move 3,000 with no MOQ, and with a MOQ of 3,000 | no warning | no warning in both cases | PASS | `ui-results.json` |
| BB15 | AC14 | negative | Save with supplier B and no note; API with a blank note | "Catatan wajib diisi"; 400; no change | as expected | PASS | `12-field-messages.png`, `api-results.json` |
| BB16 | AC15 | negative | Move a part of a line with an old Work Order allocation | refused with the item name; no change | 422 in the API; the strip names Box UK S | PASS | `13-old-wo.png`, `api-results.json` |
| BB17 | AC16 | main | Open "Gabung Draft" on the row of dpo-010, add dpo-011 | dpo-010 is the main draft; the result table shows | as expected | PASS | `15-merge-row.png` |
| BB18 | AC17 | main | Select dpo-012 and dpo-013, press "Gabungkan (2)", confirm | the panel holds both; one draft stays | "2 draft digabung ke dpo-013" | PASS | `16-merge-selection.png`, `17-merge-confirm.png` |
| BB19 | AC18 | main | Open "Lainnya" on the detail of dpo-014; press the button of one item row | "Ubah Supplier" and "Gabung Draft", no "Ganti Supplier" or "Pisah Draft"; the row button checks one line | as expected; "Pisah Priority" stays on this Mixed Priority draft | PASS | `19-detail-menu.png`, `20-detail-panel.png` |
| BB20 | AC19 | main | Change a quantity, then close the panel | "Buang perubahan?" shows first | as expected | PASS | `14-discard.png` |
| BB21 | AB1 | abuse | API: more than the line quantity | 422; the WO total stays | as expected | PASS | `api-results.json` |
| BB22 | AB2 | abuse | API: add a line price, a line Priority, a total, and a sign-off id | 400 each; no change | 400 four times | PASS | `api-results.json` |
| BB23 | AB3 | permission | API: the LOCAL buyer names an IMPORT supplier | 403; no change | 403 | PASS | `api-results.json` |
| BB24 | AB4 | permission | API: a destination draft of a category without the key | 404; no change | 404 | PASS | `api-results.json` |
| BB25 | AB5 | abuse | API: the same save 5 times in parallel, then once more, then with another payload | one new draft; the first result each time; 409 for the other payload | 6 answers 200, one new draft, WO total 7,000, then 409 `IDEMPOTENCY_CONFLICT` | PASS | `api-results.json` |
| BB26 | AB6 | abuse | API: two saves of 5,000 of one 7,000 line at the same time | one success, one 409 | 200 and 409 `STALE_PURCHASE_ORDER_VERSION` | PASS | `api-results.json` |
| BB27 | AB7 | abuse | Open the detail as the approver after AC4 | "Perubahan Supplier" names both suppliers, the quantity, and the note | as expected | PASS | `ui-results.json` |
| BB28 | AC4 | permission | API: the read-only account sends a move | 403 | 403 | PASS | `api-results.json` |
| BB29 | AC11 | negative | API: change an `ORDERED` PO | 422 "Hanya draft yang dapat diganti" | as expected | PASS | `api-results.json` |
| BB30 | AC18 | state | Open "Lainnya" on a `PENDING_APPROVAL` PO | "Ubah Supplier" disabled with its reason; no "Gabung Draft" | "PO sedang dalam proses Approval" | PASS | `26-pending.png` |
| BB31 | AC16 | main | Merge from a detail into another main draft | the screen opens the main draft | as expected | PASS | `21-merged-detail.png` |
| BB32 | AC18 | main | Open the old addresses of the supplier page, the split page, and the merge page | redirect to the detail or to the list; `kind=priority` keeps its page | as expected, 5 addresses | PASS | `22-split-priority.png`, `ui-results.json` |
| BB33 | AC4 | state | Slow read, failed read of the draft, failed preview | skeleton; "Coba Lagi" in the panel; "Simpan" disabled | as expected | PASS | `23-loading.png`, `24-preview-error.png`, `25-read-error.png` |
| BB34 | AC4 | state | Drop the answer after the server saved, then press "Kirim Ulang" | the form is read-only; the notice shows beside the buttons; one move only | as expected at 1440 px and 390 px | PASS | `27-lost-answer.png`, `35-m-lost-answer.png` |
| BB35 | AC4 | state | Another session changes the draft before the save | 409 notice with "Muat Ulang" beside the buttons; the note stays | as expected | PASS | `28-stale.png` |
| BB36 | AC1 | layout | List, menu, and both panels at 390 px | no horizontal overflow | no overflow | PASS | `30-m-list.png` to `34-m-merge.png` |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/web/src/features/purchase/po/components/po-row-actions.tsx:46` | draft with the write key → 3 items; draft without lines → no "Ubah Supplier" | `po-row-actions.test.tsx` → "AC1: a draft that the user may write lists Detail, Ubah Supplier, and Gabung Draft in this order"; `po-row-actions.test.tsx` → "BR2: a draft without lines has no Ubah Supplier" | PASS | |
| WB2 | BR2 | `apps/web/src/features/purchase/po/components/po-row-actions.tsx:27` | no write key, or not a draft → link | `po-row-actions.test.tsx` → "AC2: with only the read key the row shows the direct detail link" | PASS | |
| WB3 | BR3 | `apps/web/src/features/purchase/po/components/po-action-panels.tsx:21` | move or merge over the list and the detail; the close returns the focus | `po-row-actions.test.tsx` → "AC3: Ubah Supplier opens the panel of the row; the close keeps the list and gives the focus back"; `po-detail-page-panels.test.tsx` → "AC18: an item row opens the panel with that line only, and the close gives the focus back" | PASS | |
| WB4 | BR4 | `apps/api/src/modules/application/purchase/po/draft-action/draft-action.divide.shared.ts:86`, `apps/web/src/features/purchase/po/supplier-change/supplier-change-form.schema.ts:33` | above the line quantity → refusal; 0 or less → 400; a named line that is gone checks nothing | `supplier-change.lines.test.ts` → "AB1: more than the line quantity answers 422 QUANTITY_MISMATCH; the WO total stays"; `supplier-change.routes.test.ts` → "AC6: 0, a negative, a text, and a third decimal answer 400 on the quantity cell of the preview and the write"; `supplier-change-form.schema.test.ts` → "from an item row only that line is checked; a line that left the draft checks no other line" | PASS | |
| WB5 | BR5 | `apps/api/src/modules/application/purchase/po/supplier-change/supplier-change.plan.shared.ts:311` | current supplier → no link needed; another → PU2 price rules | `supplier-change.plan.test.ts` → "AC7: the moved line keeps its price, without a supplier link and with an inactive supplier"; `move-panel.test.tsx` → "PU2 AC2: a supplier without a link shows its cause and disables Simpan" | PASS | |
| WB6 | BR6 | `apps/api/src/modules/application/purchase/po/supplier-change/supplier-change.plan.shared.ts:139` | new draft; compatible draft; blocked draft | `supplier-change.lines.test.ts` → "AC8: 500 Box UK L joins the line of DPO-B at Rp1,600, with the DRAFT_SPLIT rows of an existing destination"; `supplier-change.plan.test.ts` → "AC9: a draft with the same item of another WO shows its cause"; `supplier-change.routes.test.ts` → "AB4: a destination draft of a category without the key answers 404 on the preview and the write; nothing changes" | PASS | |
| WB7 | BR7 | `apps/api/src/modules/application/purchase/po/supplier-change/supplier-change.plan.shared.ts:240` | every full line refused; one unit less accepted | `supplier-change.plan.test.ts` → "AC10: every line in full is refused with NOTHING_LEFT_IN_ORIGIN; one unit less is not"; `supplier-change.lines.test.ts` → "AC10: every line in full is refused and nothing changes" | PASS | |
| WB8 | BR8 | `apps/api/src/modules/application/purchase/po/supplier-change/supplier-change.plan.shared.ts:242`, `apps/web/src/features/purchase/po/supplier-change/supplier-change-form.schema.ts:91` | every full line to another supplier → same slug; an `EXISTING` target → 400 | `supplier-change.lines.test.ts` → "AC11: both full lines to B keep the draft, its lines, and one SUPPLIER_CHANGED row; the total is Rp9,100,000"; `supplier-change.plan.test.ts` → "AC11: the draft keeps its slug and shows one result; an EXISTING target answers 400" | PASS | |
| WB9 | BR9 | `apps/api/src/modules/application/purchase/po/supplier-change/supplier-change.plan.shared.ts:259` | under, equal, none, zero, and the total on the destination in the item unit | `supplier-change.plan.test.ts` → "AC12: 3,000 under the MOQ 5,000 of B warns with both quantities in the item unit and never refuses"; `supplier-change.plan.test.ts` → "AC13: no MOQ, a zero MOQ, or a MOQ equal to the quantity gives no warning"; `supplier-change.plan.test.ts` → "the MOQ compares the item unit: 100 boxes of 12 are 1,200 KG" | PASS | |
| WB10 | BR10 | `apps/api/src/modules/application/purchase/po/supplier-change/supplier-change.plan.shared.ts:320` | twin price, kept price, or link price | `supplier-change.plan.test.ts` → "AC8: 500 Box UK L into DPO-B joins its line at the price of that line"; `supplier-change.plan.test.ts` → "AC7: the moved line keeps its price, without a supplier link and with an inactive supplier" | PASS | |
| WB11 | BR11 | `apps/api/src/modules/application/purchase/po/supplier-change/supplier-change.service.ts:195` | empty with another supplier → 400; empty with the current supplier → accepted | `supplier-change.lines.test.ts` → "another supplier without a note answers 400 on note, for a part and for the whole draft; nothing changes"; `supplier-change.lines.test.ts` → "AC7: Box UK L 2,000 moves to a new draft of A without a note, a link, or an active supplier" | PASS | |
| WB12 | BR12 | `apps/api/src/modules/application/purchase/po/draft-action/draft-action.locks.shared.ts:81` | sums before and after in the transaction; a race | `supplier-change.lines.test.ts` → "AC4: DPO-A keeps 4,000; the new draft of B holds 3,000 at Rp900; the WO total, sign-off, and Priority stay"; `supplier-change.races.test.ts` → "AB6: two buyers each move 6,000 of one 10,000 line: one success, the other gets 409, and the WO total stays" | PASS | |
| WB13 | BR13 | `apps/api/src/modules/application/purchase/po/draft-action/draft-action.divide.shared.ts:74` | a part → refused by item name; the whole line → accepted | `supplier-change.plan.test.ts` → "AC15: a part of its quantity is refused and names the item; the whole line is not"; `supplier-change.lines.test.ts` → "AC15: a part of an old Work Order line is refused by item name" | PASS | |
| WB14 | BR14 | `apps/web/src/features/purchase/po/merge/components/merge-panel.tsx:63` | from a row; from the toolbar; another main draft | `po-row-actions.test.tsx` → "AC16: Gabung Draft opens the panel with the row as the main draft and offers the other draft"; `po-row-actions.test.tsx` → "AC17: Gabungkan (2) opens the panel with both drafts, and a merge clears the selection"; `merge-panel.test.tsx` → "AC16, AC17: the first draft is the main draft, and another choice previews again and keeps the reason" | PASS | |
| WB15 | BR15 | `apps/web/src/features/purchase/po/components/po-detail-actions.tsx:241` | menu of a draft; a PO in approval; not a draft | `po-actions.test.tsx` → "AC18: a DRAFT lists Ubah Supplier and Gabung Draft, no Ganti Supplier or Pisah Draft, and Hapus Draf last"; `po-actions.test.tsx` → "PU2 AC8: on PENDING_APPROVAL Ubah Supplier is disabled with its reason, and Gabung Draft is absent" | PASS | |
| WB16 | FS10, FS12 | `apps/web/src/features/purchase/po/supplier-change/use.supplier-change.ts:22` | a lost answer keeps the key and the body | `move-panel.test.tsx` → "the strip shows, and Kirim Ulang sends the same key and body"; `supplier-change.races.test.ts` → "AB5: the same save twice in parallel, and once more later, moves once; each answer is the first result" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-31-draft-move-panel-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-31-draft-move-panel-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna` high. Track be r1 APPROVED, track fe r2 APPROVED, whole branch r1 REVISE (Q3, records only), r2 checks the fix.
Records: `docs/reviews/2026-12-31-draft-move-panel-be-code-r1.md`, `-fe-code-r1.md`, `-fe-code-r2.md`, `-code-branch-r1.md`, `-code-branch-r2.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | BB34, BB35 | After "Simpan", the notice of a lost answer and of a stale version was at the top of the scrolled panel, out of view | FE | fixed in `f9e6665eb` |
| Q2 | medium | CODE review fe r1 | An item row whose line had left the draft opened the panel with every line checked | FE | fixed in `9af769c6e` |
| Q3 | medium | CODE review branch r1 | `docs/modules/README.md` still said "planned" for this feature | ARC | fixed in the commit of this report |
| Q4 | low | BB31 | A merge from a detail reads the removed draft twice (404) before the screen opens the main draft. The user sees no error | FE | accepted; no effect on data or screen |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: pending. The run and this report are from claude:claude-opus-5-6; Kujangga signs at the end stop.
