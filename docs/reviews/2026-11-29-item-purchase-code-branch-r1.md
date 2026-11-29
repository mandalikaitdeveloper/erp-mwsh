# Item purchase data (S2) — CODE review whole branch r1

Reviewed commit: 98f33182a (diff cbafcb160..98f33182a -- apps packages; 79 of 83 files, the Postman JSON and docs excluded)
Reviewer: codex gpt-6-luna, effort medium, cli reviewer row `codex exec -s read-only` (Codex 0.172.0), 14 slices, 7 in parallel. Chosen after the Orca codex workers failed to read (user, 2026-11-29: "review kasih codex gpt lagi").
Review worktree detached at 98f33182a; `git status --short` empty before and after.

## Slice W-W0

Verdict: REVISE  
Summary: The shared request schemas enforce numeric upper bounds, but the database does not enforce the documented price cap. A direct database write can therefore store an `item_suppliers.unit_price` above the BR5 limit.

Findings:
- id: W-W0-1
  severity: medium
  rule: D13
  path: apps/api/prisma/migrations/20261129130000_item_purchase_data/migration.sql:44
  evidence: BR5 caps `unit_price` at 1,000,000,000, and `RequestSupplierLinkSchema` enforces that cap. The database check only enforces `unit_price >= 0`, so a direct write can exceed the business limit.
  fix: Add a named CHECK constraint for the BR5 upper bound and declare matching database constraints for any other upper bounds that must hold as data invariants.

Coverage: Reviewed the requested shared schemas and tests, the migration, and the Item, ItemArchive, ItemSupplier, and Supplier models. Checked BR1–BR5, BR14, BR16–BR17, relevant data/API documentation, backend D13 and schema-design constraint guidance, prior review dispositions, and security evidence. Considered schema-to-contract alignment and the documented race, idempotency, and N+1 checks.
Limitations: Did not run tests, as instructed. Read the relevant sections of `schema.prisma`, not the entire file; unrelated models were outside this slice.

## Slice W-B1a

Verdict: REVISE
Summary: [Certain] The supplier change description can exceed the activity log’s 255-character limit and be truncated. In that case, BR15’s before-and-after values are missing from the stored log.

Findings:
- id: W-B1a-1
  severity: medium
  rule: BR15
  path: apps/api/src/modules/application/item/shared/item-log.shared.ts:42-45
  evidence: `describeItemUpdate` serializes all supplier rows before and after into one description. For an item with five rows, changing several rows can make that description exceed 255 characters; `logActivity` truncates descriptions to 252 characters plus `...` (`apps/api/src/lib/activity-logger.ts:51-54`). The stored activity log can therefore omit some changed values.
  fix: Persist the supplier before-and-after values in a format that does not truncate at 255 characters, and keep the activity description as a summary.

Coverage: Read both assigned files in full; checked backend rules and the relevant BR4–BR8, BR15, and edit-flow requirements; reviewed prior backend CODE findings and dispositions, plus backend security evidence. Considered the supplier resolution race and query loop; their prior dispositions remain supported by the reviewed flow and bounded request size.
Limitations: Did not run tests, as instructed. Did not review files outside this slice; relied on prior review and security evidence for their findings and dispositions.

## Slice W-B1b

Verdict: APPROVED  
Summary: [Certain] The B1b implementation and tests show no open high or medium findings. Create and edit keep supplier changes transactional; edits lock the item, check the version, and enforce BR6 and BR8.

Findings:
- None.

Coverage: `item.shared.ts` and `item-supplier.write.test.ts` in full, plus their per-file diffs; relevant BR1–BR8 and BR15, AC1–AC5, AC10–AC16, AC24, AC27, AB1–AB3, AB6, and D12–D14 requirements; backend rules, code and security review checklists, prior B1b review, and backend security evidence marked PASS. Checked lock order, race handling, idempotency applicability, and N+1 risk.

Limitations: Did not run tests, as requested. Did not review files outside this slice or independently rerun the security scan.

## Slice W-B2a

Verdict: APPROVED  
Summary: [Certain] I found no open high or medium findings in slice W-B2a. The bulk route’s authorization, validated input, transaction, supplier-row guard, and response align with the reviewed contract and module flow.

Findings:
- None.

Coverage: Read all six assigned API files in full and their diffs against `cbafcb160`; checked relevant backend rules, the backend code and security review checklists, purchase BR6, BR8, BR10 and AB3, flow and data guidance, prior review dispositions, and the shared bulk request and response schemas. Reviewed authorization, activity logging, contract alignment, idempotency scope, lock ordering, race behavior, and N+1 risk.

Limitations: Did not run tests or gates, as instructed. Reviewed only slice W-B2a and relevant cross-layer contract evidence.

## Slice W-B2b

Verdict: APPROVED
Summary: [Certain] The tests cover the assigned bulk route’s authorization, batch refusals, cross-type IDs, and held-lock race. I found no open high or medium findings.

Findings:
- id: W-B2b-1
  severity: low
  rule: -
  path: apps/api/src/test/item/fg/routes.test.ts:131
  evidence: This test is labeled AB3, as is the permission-misuse test at `apps/api/src/test/item/rm/routes.test.ts:110`. The README defines AB3 as the bulk-off versus supplier-row race.
  fix: Remove the AB3 label or use a label that matches the documented abuse case.

Coverage: All three assigned test files in full and their branch diffs; relevant README business rules, acceptance criteria, and abuse cases; API, data, and flow requirements; plan task T9; backend rules and code/security review checklists; security evidence disposition and prior B2b review. Checked authorization, error responses, idempotency applicability, AB3/D14 race coverage, and N+1 relevance.

Limitations: Did not run tests, as instructed. Did not inspect implementation files or review files outside this slice.

## Slice W-B3a

Verdict: APPROVED
Summary: [Certain] No high or medium findings are open in slice W-B3a. The report applies supplier visibility to its filters, and retention preserves the new purchase setting while archiving items.

Findings:
- None.

Coverage: Read all four assigned files in full and reviewed their diffs against `cbafcb160`; checked the relevant purchase business rules, acceptance criteria, data model, backend rules, and backend code and security review checklists. Reviewed the backend security evidence and prior B3a disposition. Checked report caller access arguments, CSV escaping, retention locking and batch behavior, and lifecycle and retention test coverage, including the restore race and idempotent job run.

Limitations: Did not run tests or gates, as instructed.

## Slice W-B3b

Verdict: APPROVED  
Summary: No open high or medium findings in slice W-B3b. The tests cover the reviewed supplier access, list filtering and search, report filtering, cross-type detail IDs, and list query counts.

Findings:
- None

Coverage: Read `apps/api/src/test/item/purchase/item-supplier.read.test.ts`, `apps/api/src/test/item/item-list.test.ts`, and `apps/api/src/test/setup.ts` in full; checked the relevant BR8, BR11, BR12, BR14, BR17, AC14, AC21–AC23, AC29, and AB4 requirements; checked backend review rules and security evidence dispositions; inspected the report query’s supplier-access filter.

Limitations: Did not run tests, as instructed. This review covers slice W-B3b; it does not independently verify the full branch.

## Slice W-F1a

Verdict: APPROVED  
Summary: [Certain] The reviewed supplier form and components follow the documented flow, use shared contract types, and cover the prior medium and high findings. One low-severity validation mismatch remains: the form accepts MOQ and lead-time values that the shared request schema rejects.

Findings:
- id: W-F1a-1
  severity: low
  rule: -
  path: apps/web/src/features/item/item-supplier-form.ts:39
  evidence: `moqMessage` accepts values above 1,000,000,000, and `leadTimeMessage` accepts values above 36,500. The shared request schema rejects both at `packages/shared/src/suppliers/supplier-link.schema.ts:29-30`. For example, MOQ `1000000001` or lead time `36501` passes this form validation but fails the API request.
  fix: Add form validation for the shared maximums and show the corresponding field errors before submission.

Coverage: Opened all five assigned files in full; checked frontend rules, the review checklist, supplier-section requirements in `ui.md`, relevant purchase rules and acceptance criteria, the shared request schema, earlier frontend review dispositions, and frontend security evidence (`PASS`). Checked supplier row limits, preferred-row behavior, read-only omission, currency defaults, field conversion, and that the reviewed cards make no per-row API calls.

Limitations: Did not run tests, as requested. Backend race and idempotency behavior was outside this slice.

## Slice W-F1b

Verdict: REVISE
Summary: The supplier picker lets users select the same supplier on multiple rows, contrary to the documented UI requirement. The contract rejects duplicate rows, so the form can submit a change that the server refuses.

Findings:
- id: W-F1b-1
  severity: medium
  rule: -
  path: apps/web/src/features/inventory/rm/components/rm-supplier-table.tsx:85
  evidence: Every row receives the full `supplierOptions` list, and `SupplierPicker` renders every supplier from that list at `supplier-picker.tsx:108`. The UI spec says a supplier already on another form card must not be offered again (`docs/modules/item/purchase/ui.md:33`); AC8 describes the resulting duplicate-row refusal.
  fix: Exclude suppliers selected on other rows from each picker’s options while retaining that row’s current supplier.
  
Coverage: Read the six assigned files in full, the frontend rule catalog and review checklists, relevant design rules, the FE security evidence (`Status: PASS`), and the purchase module’s relevant UI and AC requirements. Confirmed HEAD is `98f33182a`.
Limitations: Did not run tests, as instructed. Did not inspect backend implementation outside this slice.

## Slice W-F2

Verdict: APPROVED  
Summary: No high or medium findings are open in slice W-F2. The FG Builder’s purchase step, payload conversion, supplier read-only behavior, and save error handling align with the reviewed contract and UI rules.

Findings:
- None.

Coverage: Reviewed all nine assigned files in full; checked frontend rules, applicable DESIGN rules, FG Builder requirements in the module docs, API and shared contract behavior, prior FE review dispositions, and FE security evidence. Considered D12–D14 and N+1 risk for this slice.

Limitations: Did not run tests, as requested. Browser visual behavior was not checked.

## Slice W-F3

Verdict: APPROVED
Summary: [Certain] No high or medium findings are open in W-F3. The RM form and converters preserve supplier rows when read-only, and the save flow matches the documented RM requirements.

Findings:
- None.

Coverage: Reviewed all five specified files in full and their diffs from `cbafcb160` to `98f33182a`; checked the RM form requirements in `docs/modules/item/purchase/ui.md` and `api.md`, relevant frontend rules and review checklists, and the frontend security evidence marked PASS. Checked supplier conversion, read-only handling, pending-save locking, and uncertain-save behavior.
Limitations: Did not run tests, as instructed. Did not review files outside W-F3 except the RM list mount, form helper, and referenced documentation needed to verify this slice.

## Slice W-F4

Verdict: REVISE  
Summary: [Certain] One local request type in the reviewed slice duplicates fields from the shared item query contract. The other reviewed list behavior aligns with the documented UI decisions and the frontend security evidence.

Findings:
- id: W-F4-1
  severity: medium
  rule: FT02 / FD01
  path: apps/web/src/features/item/item-query-params.ts:3
  evidence: `ItemSearchInput` adds `supplier_slug` and `plan_purchase` to `QueryItemDTO`, even though the shared FG query contract defines those fields in `QueryFgItemDTO`. This local wire-shape extension can drift from the canonical schema.
  fix: Type the helper input from the shared query contract that contains these fields, and handle RM-specific omission at the caller.

Coverage: Opened all nine assigned files in full. Checked their branch diffs, the item purchase UI list requirements and paged mode, shared query fields, frontend rules and review checklist, and frontend security evidence dispositions. Reviewed list URL state, filters, supplier summaries, FG bulk action wiring, permissions, loading and error states, and the documented contract behavior.
Limitations: Did not run tests, as requested. Did not independently verify backend implementation; reviewed the recorded backend security evidence.

## Slice W-F5

Verdict: APPROVED  
Summary: No open high or medium findings in slice W-F5. The FG bulk action, request fields, response count, and `ITEM_HAS_SUPPLIERS` details align with the shared contract and backend behavior.

Findings:
- None.

Coverage: Read all eight requested slice files in full; checked the frontend rules and review checklist, relevant `ui.md` and `README.md` sections, applicable `DESIGN.md` rules, FE security disposition, prior FE review dispositions, and shared/backend bulk purchase contract. Reviewed BR10, AC18–AC20, and the related mass-edit behavior.

Limitations: Did not run tests, as requested.

## Slice W-F6

Verdict: APPROVED  
Summary: No high or medium findings are open in slice W-F6. The tests cover the documented FG and RM list changes and follow the applicable frontend test rules.

Findings:
- None.

Coverage: All nine assigned files; frontend rules and review checklists; relevant purchase UI requirements and ACs; FQ03/FQ07; frontend security evidence marked PASS.  
Limitations: Tests were not run, as instructed. I did not verify backend filtering behavior or run cross-track checks.

## Dispositions

- W-W0-1 (medium, D13): **accepted.** Migration `20261129180000_item_supplier_upper_bounds` adds the three upper-bound CHECKs (ARC, 40856db75); data.md updated.
- W-B1a-1 (medium, BR15): **accepted with a changed fix.** The platform activity log has only a 255-character description (`apps/api/src/lib/activity-logger.ts:38`); storing every row before and after needs a cross-module log schema change. The log now holds only the changed supplier rows and a count of the rest when they do not fit (be 36e90fa79); api.md → Activity log updated.
- W-F4-1 (medium, FT02/FD01): **accepted.** The query helper takes the shared `QueryFgItemDTO` (fe 9c33f62ed).
- W-F1b-1 (medium): **rejected with evidence.** `apps/web/src/features/inventory/rm/components/rm-supplier-table.tsx` is the old RM form; S2 changed only its import lines (plan T13, N8). The rule of `ui.md:33` belongs to the item supplier section, which already hides a supplier held by another row (`apps/web/src/features/item/item-supplier-form.ts` → `pickableSupplierOptions`, test "hides a supplier that another row holds"). The old RM behavior is out of scope (README BR17).
- W-B2b-1 (low): **accepted** (cheap): wrong AB3 labels removed (be 36e90fa79).
- W-F1a-1 (low): **accepted** (cheap): the form checks the shared MOQ and lead time maximums (fe, after the merge of contract fix 3 into the fe track).

## Candidate lessons

- A fe fix needed a contract commit that reached the be track but not the fe track (fix 3 came after the last fe merge). Candidate rule: after each contract commit after the lock, merge the plan branch into every open track before the next dispatch. Record if it repeats.
