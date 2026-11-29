# Item purchase data (S2) — CODE review fe r1

Reviewed commit: 121b435bc (diff 658f2c572..121b435bc -- apps/web)
Reviewer: codex gpt-6-luna, effort medium, cli reviewer row `codex exec -s read-only` (Codex 0.172.0), 7 slices in parallel.
Review worktree: detached at 121b435bc; `git status --short` empty before and after.

## Slice F1a

Verdict: REVISE  
Summary: The supplier form has a currency-default mismatch when switching from an existing supplier to inline creation. The slice also duplicates shared wire-schema fields locally and calculates a converted price in the browser.

Findings:
- id: F1a-1
  severity: high
  rule: FT02 / FD01
  path: apps/web/src/features/item/item-supplier-form.ts:29
  evidence: `NewSupplierFormSchema` locally recreates `name`, `country`, `source`, and `currency` from the shared `SupplierRefSchema`. `ItemSupplierFields` also locally describes request fields at lines 124–127.
  fix: Derive the form fields from the shared schemas and type the request fields from the shared item request DTOs.

- id: F1a-2
  severity: high
  rule: FA10
  path: apps/web/src/features/item/components/item-supplier-card.tsx:53
  evidence: For a foreign-currency price, the card passes the entered amount to `useConvertToIdr` and displays the converted result at line 54. For example, a USD 3.25 price is converted using the exchange rate in the browser.
  fix: Have the API provide the approximate IDR value and display that response in the card.

- id: F1a-3
  severity: medium
  rule: ui.md:34
  path: apps/web/src/features/item/item-supplier-form.ts:228
  evidence: `startNewSupplierRow` defaults the inline supplier currency to IDR but preserves the row currency. If a user switches an existing USD supplier to inline creation, the new supplier shows IDR while the row remains USD. The test at `apps/web/src/test/item/item-supplier-form.test.ts:218` only covers a row whose currency is already empty.
  fix: When starting inline creation, initialize the row currency from the new supplier’s default currency, and test the transition from a selected non-IDR supplier.

Coverage: Read the required AGENTS.md frontend rules, the supplier-section requirements in `docs/modules/item/purchase/ui.md`, relevant README acceptance criteria, plan tasks T12–T15 and N8, frontend rule catalog, design rules, review checklists, and security evidence. Opened all five F1a files and their per-file diffs. Checked shared supplier schema definitions to compare wire shapes.

Limitations: Did not run tests, as requested. Did not review backend implementation or perform browser visual checks; backend race handling remains outside this frontend slice.

## Slice F1b

Verdict: APPROVED
Summary: [Certain] F1b correctly moves the shared supplier components and updates the RM form and test imports. I found no open high or medium findings.

Findings:
- None.

Coverage: Read all six assigned files in full, their diffs, the relevant `ui.md` requirements, plan tasks T12–T15 and note N8, frontend rules, applicable DESIGN rules, code review and security review checklists, and the security evidence status (`PASS`).

Limitations: Tests were not run, as instructed. Visual behavior and files outside F1b were not reviewed.

## Slice F2

Verdict: REVISE  
Summary: [Certain] The supplier summary uses array indexes as keys, contrary to FT08. [Likely] The form also stays editable during saves, so changes made while a request is pending can be lost when the panel closes.

Findings:
- id: F2-1
  severity: low
  rule: FT08
  path: apps/web/src/features/item/fg/builder/components/fg-builder-step-review.tsx:70
  evidence: Supplier rows render with `key={index}`. Removing a row shifts the indexes of the remaining data rows.
  fix: Use stable keys for supplier rows, such as IDs supplied by `useFieldArray`.

- id: F2-2
  severity: medium
  rule: -
  path: apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:211
  evidence: The fieldset is disabled only when `uncertain`, while `pending` is tracked separately at line 79. During a save, an editor can change supplier rows; when the earlier request succeeds, `save` closes the panel and drops those later edits.
  fix: Disable form editing while a save is pending, or preserve and surface edits made after submission.

Coverage: Reviewed all nine requested F2 files, the relevant purchase UI and plan sections, frontend rules, design rules, review checklists, and the security evidence marked PASS. Checked the payload converters, confirmation flow, read-only supplier handling, test coverage, and save behavior.  
Limitations: Did not run tests, as instructed. Did not run browser checks. Idempotency keys do not apply to this item contract; no API-per-row calls occur in the reviewed F2 files.

## Slice F3

Verdict: APPROVED  
Summary: No high or medium findings are open in slice F3. The RM form and converters match the reviewed supplier requirements, including omitting supplier rows when the section is read-only.

Findings:
- None.

Coverage: Reviewed all five specified files in full and their diffs from `658f2c572` to `121b435bc`; checked the RM form requirements in `docs/modules/item/purchase/ui.md`, plan tasks T13–T14 and note N8, frontend rules, applicable design rules, frontend code-review and security-review checklists, and the security evidence marked PASS.

Limitations: Did not run tests, as instructed. Did not review files outside the specified slice.

## Slice F4

Verdict: REVISE  
Summary: The supplier filter’s search input has no accessible name. This violates FU05 and DS-A02.

Findings:
- id: F4-1
  severity: medium
  rule: FU05, DS-A02
  path: apps/web/src/features/item/components/item-supplier-filter.tsx:38
  evidence: `CommandInput` sets a placeholder but no `aria-label` or associated label. The searchable combobox input is therefore unnamed for assistive technology.
  fix: Add an accessible name, such as `aria-label="Cari Supplier"`.

Coverage: Read all nine requested slice files in full and their diffs. Checked the relevant `ui.md` decisions, plan tasks T12–T15 and N8, frontend rules, applicable `DESIGN.md` sections, security evidence, AC21–AC23, and the relevant FG list test cases.

Limitations: Did not run tests, as instructed. Did not run a browser check or verify backend routes; the security evidence marks backend route verification for after merge.

## Slice F5

Verdict: APPROVED  
Summary: The F5 slice follows the shared contract, service and hook boundaries, and the planned bulk purchase behavior. One low severity UI issue remains: a refusal alert stays visible after the user changes the selection.

Findings:
- id: F5-1
  severity: low
  rule: -
  path: apps/web/src/features/item/components/item-mass-edit-sheet.tsx:161
  evidence: After a refused batch sets `refusedSkus`, changing the select does not clear it. The alert can still say the setting cannot be turned off after the user selects “Ya.”
  fix: Clear `refusedSkus` when the selected value changes.

Coverage: Read all eight requested F5 files in full and their diffs. Checked the relevant purchase UI requirements, plan tasks T12–T15 and N8, frontend rules, DESIGN rules, and frontend code and security review checklists. Reviewed the security evidence marked PASS and the bulk action wiring.

Limitations: Did not run tests, as instructed. The backend route authorization remains pending verification after merge, as recorded in the security evidence.

## Slice F6

Verdict: APPROVED  
Summary: [Certain] No high or medium findings are open in the F6 files. The reviewed tests cover the documented FG and RM list changes and follow the relevant frontend test rules.

Findings:
- None.

Coverage: `fixtures.ts`, `item-list-route.test.ts`, `item-search.test.ts`, `item-import-link.test.tsx`, `item-list.fg.test.tsx`, `item-list.fiori.test.tsx`, `item-list.rm.test.tsx`, `item-refresh-notice.test.tsx`, and `use.item-list-state.test.tsx`; frontend rules, relevant `ui.md` requirements and ACs, DS-G02/G03, DS-B02, DS-M07, DS-W05, FQ03/FQ07, security checklist, and PASS evidence.

Limitations: Tests were not run, as requested. I reviewed the F6 test files and their stated UI requirements; I did not verify backend filtering behavior or run the complete cross-track checks.

## Dispositions

- F1a-1 (high): **accepted.** Derive the inline supplier form schema from `SupplierRefSchema`; type the request fields from the shared DTOs.
- F1a-2 (high, FA10): **accepted.** FA10 (`.agents/skills/frontend-dev-flow/references/rules.md:29`) forbids computing a price on the client. The "≈ Rp" hint is removed from the item supplier card; `ui.md` and `api.md` updated (the approved design copied the old RM hint; the rule wins). The old RM form is out of scope.
- F1a-3 (medium): **accepted.** Inline supplier start sets the row currency.
- F2-1 (low): **accepted** (cheap): stable keys in the Tinjau supplier list.
- F2-2 (medium): **accepted.** Disable editing while a save is pending (FG Builder; RM side panel checked too).
- F4-1 (medium): **accepted.** Accessible name on the supplier filter input.

## Candidate lessons

- A design row copied an old screen behavior (the client-side "≈ Rp" conversion) that a rule (FA10) forbids; the DESIGN review did not check it. Candidate lesson: before a design copies an old screen behavior (L327), check it against the frontend rule catalog. Record at the fix commit.
