# QA: purchase PO draft without charges, financials form at submit

Date: 2026-12-14 · Branch: `feature/purchase-po-draft-submit-form` · Plan: [2026-12-14-purchase-po-draft-submit-form](../plans/2026-12-14-purchase-po-draft-submit-form.md)
Modules: [purchase](../modules/purchase/README.md), [flow-simplify ui](../modules/purchase/flow-simplify/ui.md)
Head commit: final code of the branch (later commits add records only) · Team mode: team · QA holder: Mikael
Result: PENDING (user black box sign-off) · Sign-off: pending

## Environment

- API `http://localhost:3000` (main code, no API change) · Web `http://localhost:3001` (this branch) · Database: `flamboyan_qalive`, a clone of the dev database with all 174 migrations (never the production database).
- Redis on a separate port. Google Sheet sync off. S3 dummy values.
- Accounts: main buyer (creator) and `qa.approver@qa.local` (approver; both super-admin, so the permission cases are covered by Vitest only).
- Tools: Orca browser, desktop viewport 1280, driven by a Haiku subagent. The main session read the screenshots and queried the database for each segment. Vitest (jsdom) for the other rows.
- Evidence screenshots stay outside the repository (`.design-board/qa/purchase-live/shots/`).

## Black box

Live rows ran in the browser. Test rows ran in Vitest (`W/` = `apps/web/src/test/purchase/po/`).

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Open `/purchase/po/new?category=LOCAL` | 3 steps, no Biaya dan Termin | Supplier dan Tujuan, Material, Ringkasan | PASS | live H1-1 |
| BB2 | AC2 | main | Supplier, 2 lines, Catatan, Buat Draf | Draft with no charge and no term | DB: status DRAFT, 0 charges, 0 terms, notes saved | PASS | live H1, DB |
| BB3 | AC3 | main | Add a WO need to a PO, open the draft | Same 3 steps, "Dari WO" tag | 3 steps, tag, PO date follows the WO month | PASS | live H2-02b |
| BB4 | AC4 | main | Ajukan Persetujuan on an empty draft | Sheet "Biaya dan Termin" first | Sheet opened | PASS | live H1-6 |
| BB5 | AC5 | boundary | Save the sheet with everything empty | Recap opens, no field error | Toast "Biaya dan termin tersimpan", recap opened | PASS | live H1-7 |
| BB6 | AC6 | main | Confirm the recap | PATCH then submit, status pending | DB: PENDING_APPROVAL, version moved by the save and the submit | PASS | live H1, H2, DB; W/components/po-detail.financials-flow.test.tsx |
| BB7 | AC7 | main | Ajukan on a draft that has terms and flags | Recap at once, no sheet | Recap opened at once, terms and flags listed, no warning | PASS | live H2-08a |
| BB8 | AC8 | main | Open the draft menu | Item "Kelola Biaya dan Termin"; none on a pending PO | Item present on a draft (old two items gone) | PASS | live H1-5; pending PO: W/components/po-detail.financials-flow.test.tsx |
| BB9 | AC9 | negative | Recap without terms | Warning about payments | Warning shown | PASS | live H1-7 |
| BB10 | AC10 | negative | One term of 90%, Simpan | Gap text, nothing saved | Red text, sheet stayed, DB unchanged | PASS | live H2-05 |
| BB11 | AC11 | negative | Save works, submit refused | Refusal text, saved terms stay | Refusal text in the recap, terms listed | PASS | W/components/po-detail.financials-flow.test.tsx |
| BB12 | AC12 | permission | Buyer without draft write keys | No menu item, no sheet, recap at once | As expected | PASS | W/components/po-detail.financials-flow.test.tsx (live: super-admin only, not run) |
| BB13 | AC13 | failure | Lost PATCH answer | Refetch proves the save or its absence; locked while unknown | As expected, 5 cases | PASS | W/components/financials-sheet.test.tsx |
| BB14 | AC15 | failure | Stale version at the save | Conflict notice, save blocked, reload on request | As expected | PASS | W/components/financials-sheet.test.tsx |
| BB15 | AC17 | boundary | Open `/edit?step=charges` | Step 1, no error page | Redirected to `step=supplier` | PASS | live H2-07; W/routes.wizard.test.ts |
| BB16 | BR6 | main | Approve a PO without terms, open its payment card | Reason is visible | Found in live QA: only "Belum ada termin pembayaran" showed. Fixed: the card now says payments need terms by Ubah PO | PASS after fix | live H3-3 (before), W/components/po-payment-terms-card.test.tsx (after) |
| BB17 | BR6 | main | Add terms by Ubah PO, record a payment | Payment works | Termin 1 Lunas, status DIBAYAR SEBAGIAN, DB: payment ACTIVE | PASS | live H3-4, H3-5, DB |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `po-wizard-steps.ts` | 3 steps, field map, path and key mapping | W/form/po-wizard-steps.test.ts | PASS | |
| WB2 | BR3, A1 | `po-financials.ts` `needsFinancialsForm` | each of terms, charge, two flags set or unset | W/form/po-financials.test.ts | PASS | |
| WB3 | BR4 | `po-financials.ts` `toFinancialsRequest` | empty lists, FIXED, PERCENT, flags only when changed, bad numbers | W/form/po-financials.test.ts | PASS | |
| WB4 | BR8 | `po-financials.ts` `isFinancialsSaved`, `financials-sheet.tsx` | newer version with equal values, old version, other terms, other charge, other flag, omitted flag | W/form/po-financials.test.ts, W/components/financials-sheet.test.tsx | PASS | |
| WB5 | BR9 | `po-form-payload.ts` | PUT keeps charges and terms, omits the unchanged flag, manual and WO | W/form/po-form-wizard-payload.test.ts | PASS | guard of existing behavior |
| WB6 | BR10 | `use-stale-draft-reload.ts` | saved financials win after a stale reload | W/components/po-editor.wizard.integration.test.tsx (AC16) | PASS | fails without the fix (checked) |
| WB7 | BR11 | `po-wizard-search.ts` | `charges` maps to `supplier`, other bad values still fail | W/routes.wizard.test.ts | PASS | |
| WB8 | BR6 | `submit-financials-recap.tsx` | terms present or absent, open choices | W/components/po-detail.financials-flow.test.tsx | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| fe | `docs/reviews/2026-12-14-purchase-po-draft-submit-form-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna medium`, round 2, verdict APPROVED, record
`docs/reviews/2026-12-14-purchase-po-draft-submit-form-code-branch-r2.md` (round 1: REVISE, 7 findings, all fixed).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB16 | An approved PO without terms showed no reason why it cannot take a payment | FE | fixed |
| Q2 | info | live setup | The dev-only TanStack devtools badge covers the bottom-right buttons of a sheet. A QA helper script hides it. No product change | - | not a product defect |
| Q3 | info | live QA | The Haiku runner mis-read one step (it said no draft was created). The main session found the draft in the database | - | process note |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: pending. Black box sign-off (team mode, QA holder): Mikael, pending.
Not run live: the permission rows (a limited account) and the lost-answer rows; Vitest covers them.
