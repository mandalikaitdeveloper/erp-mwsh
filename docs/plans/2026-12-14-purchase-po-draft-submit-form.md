# Plan: Purchase PO draft without charges, financials form at submit

Date: 2026-12-14 · Branch: `feature/purchase-po-draft-submit-form` (flow §2.0) · Tier: Standard · Job: feature
Modules: [purchase](../modules/purchase/README.md), [wo-single-approval](../modules/purchase/wo-single-approval/README.md), [receipt-flow](../modules/purchase/receipt-flow/README.md)

## Discovery

### Problem and impact

- Problem: the PO draft wizard asks for charges and payment terms before the buyer has them. A manual PO needs them at the create step. The buyer must know the tax, the extra cost, and the payment schedule before the draft exists.
- Who: purchasing staff with the write and the order permission of a PO category.
- Outcome: a manual PO and a PO from a Work Order (WO) start the same way: pick supplier and materials, save a DRAFT. The buyer fills charges and terms when needed: in a form at "Ajukan", or on the draft detail.
- Success signal: a buyer saves a manual draft in two steps, and submits it through a form that can stay empty.
- Non-goals: API, `@erp/shared` contract, Prisma, permission keys. The Amend drawer of an `ORDERED` PO. The approval rules. The PO tracking pages.
- Source: user, 2026-12-14 (live QA session).

### Codebase findings

- The server already treats `expected_delivery_date`, `payment_terms`, `charges`, `vat`, `manual_reason`, and `override_reason` as optional at submit and approve (hotfix 2026-11-04). `apps/api/src/modules/application/purchase/po/approval/completeness.utils.ts:33-39`.
- A given term list must still equal the supplier payable. `completeness.utils.ts:61`.
- `PATCH /api/app/purchase/po/:slug/financials` updates charges, terms, and the two flags of a draft (`purchase:po:<category>:write`). `apps/api/src/modules/application/purchase/po/po.route.ts:103`; contract `RequestPurchaseOrderFinancialsSchema` in `packages/shared/src/purchase/po/po.schema.ts:240`. The web has the service and the hook (`po.service.ts` `updateDraftFinancials`, `use.po.ts` `updateFinancials`) but no screen that calls it.
- A WO allocation is saved as a draft first, then opens the same wizard. So today both entries show the four steps (`po-wizard-page.tsx:17-19`, `form/po-wizard-steps.ts`: Supplier dan Tujuan, Material, Biaya dan Termin, Ringkasan).
- The Amend drawer exists only for `ORDERED` and `PARTIALLY_RECEIVED` (`po-detail-actions.tsx:97` `showAmend`). A DRAFT is edited in the wizard.
- Submit is `SubmitDialog` (`components/actions/submit-dialog.tsx`): policy confirmation, a checklist from `completeness_missing`, the idempotent command slot. The checklist rows for terms, charges, VAT, and delivery date are hidden while the hotfix holds (`po-incomplete.ts` `CHECKLIST`).
- Reusable form parts: `POChargesEditor`, `POPaymentTermsEditor`, `PoChargeFlagSwitches`, `chargePreview` (`po-editor.tsx`).
- Risk, Certain: a PO with no terms cannot take a payment. The trigger of `20261211150000_po_payment_guard` refuses active payments above the term total, and the term total is 0. Terms must then be added by Amend (`amend-payment-terms.tsx`).
- Lesson L195: show every form value that changes a total or payable in the summary.

### Weak points of the request

1. A PO approved without terms cannot be paid until a user amends it. The form must say so before the buyer submits.
2. Two calls make one user action: save financials, then submit. The second call needs the version that the first call returns. A failure between them leaves a saved draft that is not submitted. This is safe (the draft is only saved) but the UI must say which call failed.
3. The "Amend" wording in the request points to the Amend of an `ORDERED` PO. A DRAFT has no Amend. The draft detail gets its own edit action that reuses the same form.

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | The draft wizard has the steps Supplier dan Tujuan, Material, and Ringkasan, for a manual draft, a WO draft, and an edit of a draft. It has no step for charges and terms. | user 2026-12-14 |
| BR2 | Saving a manual draft never needs charges, terms, or the two flags. | user 2026-12-14; completeness.utils.ts:33 |
| BR3 | "Ajukan" on a draft with no charges, no terms, and no flag opens the form "Biaya dan Termin" first. The form may be saved empty. After the save, the recap dialog opens. | user 2026-12-14 |
| BR4 | The form saves through `PATCH /po/:slug/financials` with the version of the open draft. The recap dialog then submits with the version from the response. | po.route.ts:103 |
| BR5 | A buyer can open the same form from the draft detail while the PO is `DRAFT`, without submitting. | user 2026-12-14 ("edit/ubah PO jika masih draft") |
| BR6 | The recap shows charges, VAT choice, terms, and the supplier payable. A choice that is not filled says so ("Biaya tambahan: belum diisi", "PPN: belum diisi"). An empty terms list shows a warning: no payment can be recorded until terms are added by Amend. | L195; payment guard trigger |
| BR7 | Terms that are given must total the supplier payable. The form shows the difference and blocks the save when it is not zero. | completeness.utils.ts:61 |
| BR8 | `PATCH /financials` sets absolute values and has no idempotency key. A lost answer is handled by a refetch of the draft: if the draft version moved and its charges, terms, and both flags equal the form (also the flag that the request left out), the save counts as done. If the draft still shows the old state, the form unlocks with the note that the change is not visible, and a second save sends the same values. If the refetch fails, the state stays unknown: the sheet is locked, "Periksa Data" repeats the check, and closing asks first. | review F1 and code review c1 F1, c2 F1; po.service.ts replace/financials delete and recreate rows |
| BR9 | A wizard save (PUT) of a draft that has charges and terms sends them again unchanged, for a manual draft and a WO draft. A flag that the wizard did not change is left out, and the server keeps it (BR14). | review F3; po.service.ts replace uses `body.charges ?? []` |
| BR10 | After a stale-version reload, the wizard keeps the saved charges, terms, and flags. The review lists only what the buyer typed, and "Pakai perubahan saya" never puts the old charges, terms, or flags back. The wizard cannot edit them, and another buyer may have saved them in the sheet. | found in T2: `diffDraftValues` compared every field |
| BR11 | An old link with `step=charges` opens the first wizard step, not an error page. | T2: `validateSearch` of the draft routes |

### Acceptance criteria

| ID | Rule | Example |
|---|---|---|
| AC1 | BR1 | Given a manual Lokal draft, when the buyer opens `/purchase/po/new?category=LOCAL`, then the steps are Supplier dan Tujuan, Material, Ringkasan. |
| AC2 | BR1, BR2 | Given supplier and two lines, when the buyer clicks "Buat Draf", then a DRAFT exists with no charges and no terms. |
| AC3 | BR1 | Given a draft from a WO, when it opens in the wizard, then it has the same three steps. |
| AC4 | BR3 | Given a draft with no charges, terms, or flag, when the buyer clicks "Ajukan Persetujuan", then the form "Biaya dan Termin" opens before the recap. |
| AC5 | BR3 | Given the form with every field empty, when the buyer saves, then the recap opens and no field error shows. |
| AC6 | BR4 | Given a saved form, when the buyer confirms the recap, then one `PATCH /financials` and one submit request go out, in that order, and the PO becomes `PENDING_APPROVAL`. The submit carries the version of the PATCH response, also when a later detail read still returns the old version. |
| AC7 | BR3 | Given a draft that already has terms and charges, when the buyer clicks "Ajukan Persetujuan", then the recap opens at once. |
| AC8 | BR5 | Given a `DRAFT` PO, when the buyer opens the draft detail, then an action opens the same form. A `PENDING_APPROVAL` PO has no such action. |
| AC9 | BR6 | Given a recap with no terms, then a warning names the effect on payments. |
| AC10 | BR7 | Given terms that total 90% of the payable, when the buyer saves, then the form shows the gap and does not save. |
| AC11 | BR4 | Given the financials save succeeds and the submit fails, then the draft keeps the saved values, and the message says the submit failed. |
| AC12 | BR5 | Given a buyer without the write permission of the category, then no form action shows. The server still refuses the call. |
| AC13 | BR8 | Given the financials answer is lost, when the refetch shows a newer version with the form values, then the flow goes on to the recap with that version. When the refetch shows the old version, then the form stays open and the second save sends the same values with the refetched version. |
| AC14 | BR9 | Given a manual draft and a WO draft that each have a charge, two terms, and the flag "Non-PPN", when the buyer changes a quantity in the wizard and saves, then the PUT body carries the same charge and terms, and omits the unchanged flag. |
| AC15 | BR4 | Given a stale version, then the financials save and the submit each show the stale notice, reload the draft, and send nothing a second time on their own. |
| AC16 | BR10 | Given another buyer saved a charge, a term, and "Non-PPN" (version 2), when this buyer types a note on version 1, saves, gets a stale notice, reloads, and picks "Pakai perubahan saya", then the review lists only the note, and the next PUT carries the saved charge and terms with version 2. |
| AC17 | BR11 | Given the URL `/purchase/po/<slug>/edit?step=charges`, then the route accepts it and opens step 1. |

### Abuse cases

| Case | Rule |
|---|---|
| Direct `PATCH /financials` on a `PENDING_APPROVAL` PO | The server refuses it with `PURCHASE_ORDER_INVALID_STATUS` (existing; not changed). |
| Stale version at the financials save | The server answers 409 `STALE_PURCHASE_ORDER_VERSION`; the form reloads the draft. |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user |
| C2 | Actors and permissions | Clear | write key of the category (po.route.ts:103) |
| C3 | Scope | Clear | Non-goals |
| C4 | Rules and examples | Clear | BR1–BR7, AC1–AC12 |
| C5 | Data | N/A | no schema change |
| C6 | States | Clear | `DRAFT` only (BR5) |
| C7 | UX flow and list mode | Partial | ui.md to write; no new list |
| C8 | Edge and abuse | Clear | AC11, abuse cases |
| C9 | Integrations | N/A | none |
| C10 | Non-functional | N/A | no new volume |
| C11 | Impact | Clear | web only; callers of `PoWizard*`, `SubmitDialog`, `POChargesEditor` |
| C12 | Terminology | Clear | "Biaya dan Termin", "Ajukan Persetujuan" exist |
| C13 | Completion signal | Clear | AC rows |

### Clarifications

#### Session 2026-12-14

- Where do charges and terms get filled? → Only at submit, and on a DRAFT through the edit action that reuses the form (user: "harusnya 1 tapi melalui edit/ubah PO kan juga bisa jika masih draft").
- Order of work → build first, live QA of the updated parts after, then push and a draft PR to `main` (user).
- A1 → confirmed (user): the form opens when charges, terms, and flags are all unset. If any one is set, the recap opens at once (AC7).
- A2 → confirmed (user): a PO with empty terms may be submitted, with the warning of BR6.
- A3 → changed in T2: the edit action of BR5 is the existing menu item of the draft detail, now one item "Kelola Biaya dan Termin" (it replaces the two items "Kelola Biaya" and "Kelola Termin"). The requirement list "Lengkapi" button opens the same sheet.
- ASSUMPTION A4: the field "Catatan" moves to step 1 of the wizard, because `PATCH /financials` does not carry notes.

### Ready

Ready: 2026-12-14, mikaeladityan.99@gmail.com (SA)

## Design

- Delta: [flow-simplify/ui.md](../modules/purchase/flow-simplify/ui.md) → "Change 2026-12-14". No API, contract, or data change.
- `WIZARD_STEPS` becomes supplier, material, summary. The editor keeps the charge fields in its form state, so a wizard save sends the saved charges and terms again.
- New `PoFinancialsSheet` reuses `POChargesEditor`, `POPaymentTermsEditor`, `PoChargeFlagSwitches`, and the charge preview. It saves with `useFormPO().updateFinancials`. `PATCH /financials` has no idempotency key and sets absolute values, so a repeat with the same values is safe. T1 widens the hook and the service type with `no_additional_charges` and `vat_exempt` (review F2). A lost answer follows BR8.
- The recap receives the PO from the PATCH response, not from a later refetch (review F4). `SubmitDialog` gets it as its `po` and submits with its version.
- DS-F05 note (review F5): the wizard "Ringkasan" only saves the draft ("Buat Draf" or "Simpan Perubahan"), as before. The submit is a separate command on the detail page, with its own recap dialog. This is an ERP decision that the delta of ui.md records.
- `needsFinancialsForm(po)` is a pure function: true when `charges`, `payment_terms`, `no_additional_charges`, and `vat_exempt` are all empty or false.
- `SubmitDialog` adds the recap block and the terms warning. It receives the saved version through the refetch of the PO detail.
- Risk to test: editing items after terms exist. Terms are percentages of the payable, so amounts follow. T1 proves it with a payload test.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | logic | `features/purchase/po/components/form/po-wizard-steps.ts`, new `features/purchase/po/po-financials.ts` (`needsFinancialsForm`, form schema, converter, lost-answer check), `po.service.ts` and `use.po.ts` (flags in the financials type), `po-incomplete.ts` | `frontend-api-client`, `frontend-testing` · FA01, FA02, FA05, FF05, FQ01 | `bun run --cwd apps/web test:logic -- src/test/purchase/po/form/po-wizard-steps.test.ts src/test/purchase/po/form/po-financials.test.ts src/test/purchase/po/form/po-form-wizard-payload.test.ts src/test/purchase/po/po.service.test.ts src/test/purchase/po/routes.wizard.test.ts` (fails first: 3 steps, `needsFinancialsForm`, flags in the service body, PUT keeps charges, terms, and flags for a manual and a WO draft) | – |
| T2 | fe | FE | ui | `components/form/po-editor.tsx` (step removed, Catatan to step 1), `components/form/use-stale-draft-reload.ts` (BR10), `components/form/po-wizard-summary.tsx`, `po-wizard-search.ts` (BR11), new `components/actions/financials-sheet.tsx` and `submit-financials-recap.tsx`, `components/po-detail.tsx`, `components/po-detail-actions.tsx`, `components/po-draft-requirements.tsx`, `components/actions/submit-dialog.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms` · FS01, FS10, FS12, FF02, FF08, DS-F05, DS-M07, DS-B | `bun run --cwd apps/web test:ui -- src/test/purchase/po/components/po-editor.wizard.integration.test.tsx src/test/purchase/po/components/financials-sheet.test.tsx src/test/purchase/po/components/po-detail.financials-flow.test.tsx src/test/purchase/po/components/po-wizard-summary.test.tsx` (fails first) | T1 |
| T3 | fe | FE | docs | `docs/modules/purchase/flow-simplify/ui.md`, `docs/prd/README.md` | `module-documentation` | `bun run check:workflow` | T2 |

Gates after T3: FE security review with evidence file, CODE review Codex `gpt-6-luna` medium, `frontend-verify`. Then live QA of the updated screens (user), then push and a draft PR to `main`.

## Execution Context

- Plan approved: PENDING (start bundle)
- Execution mode: 1
- Transport: inline (this session)
- GitHub tracking: no
- Executor: claude:sonnet-5-5 (this session)
- Doc reviewer and code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: live QA of the updated screens, then push + draft PR to `main`
- Team mode: team
- Positions: SA=mikaeladityan.99@gmail.com; ARC=mikaeladityan.99@gmail.com; BE=n/a; FE=mikaeladityan.99@gmail.com; QA=mikaeladityan.99@gmail.com

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-PLAN | r1, r2 | codex:gpt-6-luna medium | dcc8a44eb, 1f4ce05fb | `codex exec -s read-only` | 0 | r1 REVISE (3 high, 2 medium, 1 low, all fixed), r2 APPROVED: [r1](../reviews/2026-12-14-purchase-po-draft-submit-form-plan-r1.md), [r2](../reviews/2026-12-14-purchase-po-draft-submit-form-plan-r2.md) |
| task | T1 | claude:sonnet-5-5 | bf0e23130 → 98ddf84a6 | `test:logic` on the five T1 files | 1 → 0 | RED first: steps and financials files failed. The payload test (BR9, AC14) passed at once, as a guard of existing behavior |
| task | T2 | claude:sonnet-5-5 | 98ddf84a6 → 42c9728b9 | `test:ui -- src/test/purchase/po`; `gate` | 1 → 0 | Code first, tests after: 16 old UI tests broke on the 4-step assumption (RED by breakage), then were updated. New tests: financials-sheet (12), po-detail.financials-flow (7), AC16 integration, summary. Process slip: no new-test RED run for the sheet and the flow (written after the code) |
| task | T3 | claude:sonnet-5-5 | 42c9728b9 | `check:workflow` | 0 | ui.md delta, prd row |
| security | FE | claude:sonnet-5-5 | 42c9728b9 | `check:security -- --base 0f476e92f --head HEAD` | 0 | PASS (38 changed files); evidence [fe-security](../reviews/2026-12-14-purchase-po-draft-submit-form-fe-security.md) |
| review-CODE | r1 | codex:gpt-6-luna medium | 7f14bf257 | two parallel slices | 0 | REVISE: c1 (1 medium, 2 low), c2 (3 medium, 1 low), all fixed: [r1](../reviews/2026-12-14-purchase-po-draft-submit-form-code-branch-r1.md) |
| review-CODE | r2 | codex:gpt-6-luna medium | 23b1586b9 | delta | 0 | APPROVED: [r2](../reviews/2026-12-14-purchase-po-draft-submit-form-code-branch-r2.md) |
| verify | final | claude:sonnet-5-5 | 23b1586b9 | `gate`; `test:ui` (all); `build`; `check:security`; `check:workflow`; `check-parity --strict` | 0 | logic 4921 pass; UI 4232 pass; build 0, route tree unchanged; security PASS; workflow 0 error; parity 0 error |
| QA | live | haiku subagent, main session verifies | HEAD | Orca browser on `flamboyan_qalive` | 0 | H1 manual draft, H2 WO draft and sheet, H3 approve, pay, Ubah PO: [QA report](../qa/2026-12-14-purchase-po-draft-submit-form.md). One finding fixed (payment card hint) |

## Record

Feature: PO draft without charges and terms in the wizard; a financials sheet at "Ajukan Persetujuan" and from the draft menu; a recap with the saved charges, terms, and an empty-terms warning.
Verification: `gate` (logic 4921+), `test:ui` all, `build` 0, `check:security` PASS, `check:workflow` 0 error, `check-parity --strict` 0 error.
Review: PLAN r2 APPROVED; CODE r2 APPROVED (r1: 7 findings fixed).
Security: none open; evidence file in `docs/reviews/`.
QA: live QA by a Haiku runner, checked by the main session; user black box sign-off pending.
Related risks: a PO approved without terms cannot take a payment until Ubah PO adds terms (the recap and the payment card say so). Other buyers who save financials during a wizard edit: the saved ones win after a stale reload (BR10).
Process slip: T2 UI tests for the sheet and the flow were written after the code (no RED run). The old 4-step tests broke first and were updated.
Lessons: none recorded yet; candidate: "A wizard that stops editing a part of the form must still send that part, and a stale-reload review must not list it as the buyer's edit."

