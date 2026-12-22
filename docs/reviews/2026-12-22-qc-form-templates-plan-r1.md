# PLAN review r1 — QC form templates

- Reviewed commit: `9ed00f49b`
- Author: Claude Code `claude-opus-5-6`
- Reviewer: Codex CLI 0.179.0, `gpt-6.3-astra`, effort high (user 2026-12-22), `cli` transport, read-only sandbox, detached checkout
- Run: the first turn was stopped by the 1 hour limit of the launcher, without a verdict. The same session was resumed and gave this reply
- Result: 16 findings (2 high, 13 medium, 1 low), all accepted
- Task numbers in the reply are the ones of `9ed00f49b`; the dispositions use the new numbers

## Reply and dispositions

Verdict: REVISE
Summary: [Certain] The plan covers all numbered acceptance criteria and abuse cases, but several required behaviors lack verifiable tests. The plan also assigns an ARC-owned file to BE and omits required integration hand-offs.

Findings:

- id: F1
  severity: high
  rule: Flow §6.3, feature-plan Ownership rules
  path: docs/plans/2026-12-22-qc-form-templates.md:44
  evidence: T9 and the ownership table at line 98 assign `apps/api/src/test/setup.ts` to BE. `docs/team.md:368–376` reserves this file for ARC. The contract lock cannot write under `apps/api/src/` either.
  fix: Add a separate ARC-owned task after the contract lock for the reset change. Make the BE reset verification depend on that task. Update the ownership table and hand-off SHA instructions.
  disposition: accepted. Verified at `docs/team.md` path table. New ARC task T8; ownership and Fork SHA updated.

- id: F2
  severity: high
  rule: FS12, DS-M07, L268
  path: docs/plans/2026-12-22-qc-form-templates.md:57
  evidence: T22 omits `incoming-decision-dialog.tsx`. Its save and recheck controls use local waiting conditions at lines 110–121 and 135–136. `ui.md:168–172` requires other lot saves to wait during an uncertain text change. A user can close the uncertain panel while the existing follow-up dialog remains open.
  fix: Include the decision dialog and its tests in T22. Test that both quantity and quality follow-up submissions remain blocked during an in-flight or uncertain change, including keyboard submission. Test that confirmed resolution releases the block.
  disposition: accepted. Verified at `incoming-decision-dialog.tsx`. T23 has both follow-up dialogs and the wait cases.

- id: F3
  severity: medium
  rule: L102, L406, FQ08
  path: docs/plans/2026-12-22-qc-form-templates.md:58
  evidence: T23 lists `decision-ba-upload-dialog.test.tsx` but runs only `test:logic`. `apps/web/vitest.logic.config.ts:7–11` excludes ordinary component `.test.tsx` files. The existing Penyerahan upload assertion lives in `apps/web/src/test/qc/penyerahan/penyerahan-ready.test.tsx:134–142`, which T23 omits.
  fix: Add the Penyerahan component test to T23. Run both `test:logic src/test/qc` and `test:ui src/test/qc`. Verify the submitted version and the reprint message on both screens.
  disposition: accepted. T24 has `penyerahan-ready.test.tsx` and runs both Vitest projects.

- id: F4
  severity: medium
  rule: L268, L471, DS-O04, DS-M04, DS-M07
  path: docs/plans/2026-12-22-qc-form-templates.md:56
  evidence: T21–T22 cover AC25 and generic outcome paths. They omit named tests for unchanged submission, the busy region, simultaneous edits to the same field, and the stored-text hint. `ui.md:162–172` specifies these behaviors separately.
  fix: Name tests for the unchanged message with zero requests, panel-only busy state, same-field conflict preservation, stored-text hint, explicit resubmission, and uncertain-close confirmation.
  disposition: accepted. The cases are named in T23.

- id: F5
  severity: medium
  rule: L268, L471, FF06
  path: docs/plans/2026-12-22-qc-form-templates.md:55
  evidence: T20 covers hiding fields and omitting the payload. It does not name a test for restoring typed values after switching back to Hold, as required by `ui.md:54`. It also omits the existing `incoming-count-correction-dialog.test.tsx`. The correction has its own request construction in `incoming-count-correction-dialog.tsx:38`.
  fix: Add the correction dialog test. Exercise Hold → another outcome → Hold, fresh rechecks, replacement counts, and nested server validation errors for all three fields across the affected dialogs.
  disposition: accepted. The cases and the correction dialog test are named in T21.

- id: F6
  severity: medium
  rule: L268, L471, BR14, BR15
  path: docs/plans/2026-12-22-qc-form-templates.md:54
  evidence: T19 names the case table in `flow.md`, but the rejection branches at lines 71–73 are in the diagram. AC13 checks only Status. A renderer that marks every test as failed on whole-lot rejection could pass the named rejection case.
  fix: Name separate tests for visual-only failure, special-test-only failure, multiple failed tests, and rejection without a reached Re. Assert each individual mark and the final Status.
  disposition: accepted. N8 names each case.

- id: F7
  severity: medium
  rule: L217, L268, L471
  path: docs/plans/2026-12-22-qc-form-templates.md:54
  evidence: `ui.md:125–138` specifies the inspection header, identity fields, grouped columns, legend, Catatan source, and unnamed signature boxes. T19 names general AC tests and a visual comparison. It does not name assertions for these individual requirements, including the older-lot date and Catatan fallback.
  fix: Add named HTML assertions for those fields, the RELEASE or ISSUE header, the legend without “Reject”, and the three empty signature boxes. Include distinct dates and notes on the sample and final decisions.
  disposition: accepted. N9 names each assertion.

- id: F8
  severity: medium
  rule: T01, S22, L268
  path: docs/plans/2026-12-22-qc-form-templates.md:48
  evidence: T13–T14 do not name the unchanged-text refusal. `api.md:37` requires `400 QC_HOLD_ACTION_UNCHANGED`. The verification also lacks explicit cases for NUL input, missing PATCH keys, and replacing all previously populated texts with null. These have different effects under `api.md:6–9,43` and `data.md:63`.
  fix: Name negative cases with the exact status and code. Verify no revision, version bump, or activity log on refusal. Test successful clearing after revision 1 and the resulting history.
  disposition: accepted. T7, T14, and T15 name the cases with status and code.

- id: F9
  severity: medium
  rule: S22, D09, L268
  path: docs/plans/2026-12-22-qc-form-templates.md:47
  evidence: T12 checks one history query and the displayed 20 changes. Neither check proves that SQL bounds the result per lot. The existing `incoming.supplier-batch-read.test.ts:152–165` explicitly checks this distinction. T12 also lacks a named test excluding `QC_HOLD_ACTION` events from the timeline, as required by `flow.md:51`.
  fix: Add a multi-lot test that verifies the SQL limit, stable ordering, and correct predecessors outside the visible window. Assert timeline exclusion while preserving unrelated events.
  disposition: accepted. T13 names the SQL bound, the order, the predecessor, and the timeline.

- id: F10
  severity: medium
  rule: D14, T07, L381, L475
  path: docs/plans/2026-12-22-qc-form-templates.md:48
  evidence: T13 names held-lock races against upload and corrections. It does not name a held-lock test for the unchanged-text check or the second idempotency lookup. N4 places both checks under the lock. AB6's parallel submission alone does not guarantee that the second request reached the waiting point.
  fix: Add deterministic held-lock cases for each post-lock guard and the replay lookup. Assert the result, revision count, lot version, and keyed audit event after releasing the lock.
  disposition: accepted. T14 names a held-lock case per check.

- id: F11
  severity: medium
  rule: feature-plan steps 9–10, L477
  path: docs/plans/2026-12-22-qc-form-templates.md:40
  evidence: T5 commits approval before T6 merges the moved base. `feature-plan/SKILL.md:106–113` requires checking and merging the moved base before the approval commit. T8 also requires the `contract-locked` PRD update but lists no files. Step 10 assigns that update to the contract commit.
  fix: Perform T6's base refresh and claim review after user approval and before the approval commit. Include the PRD status write in the ARC contract commit and list its path.
  disposition: accepted. The refresh is T5 and the approval commit is T6. The PRD write is in T7.

- id: F12
  severity: medium
  rule: Flow §6.1, docs/team.md Hand-offs, L477
  path: docs/plans/2026-12-22-qc-form-templates.md:51
  evidence: T16 and T26 require merged tracks under BE and FE hand-off rows with no files. `docs/team.md:384–394` assigns each merge and its PRD update to ARC. The plan goes directly to T27's `qa` state without assigning the intermediate `built` state or remaining-track updates.
  fix: End BE and FE hand-offs with approved track PRs. Add ARC-owned merge rows with the PRD and ledger paths. Record the remaining position after the first merge and `built` after the last.
  disposition: accepted. The merges are T28 and T29, owned by ARC.

- id: F13
  severity: medium
  rule: Flow §7, L479
  path: docs/plans/2026-12-22-qc-form-templates.md:127
  evidence: The plan has one ledger table. Lines 98–99 omit ledger permissions for both track branches. Flow §7 at lines 532–538 requires separate append-only BE and FE ledger tables in team mode.
  fix: Add separate ledger tables for BE and FE. Reserve their respective rows for the position holders and keep integration records under ARC.
  disposition: accepted. One ledger table per track.

- id: F14
  severity: medium
  rule: feature-plan Task rules 1, 7, 10
  path: docs/plans/2026-12-22-qc-form-templates.md:46
  evidence: T11–T13 add backend tests without naming the application type check. T17, T19, and T24 verify individual files instead of the complete affected feature folder. T20 and T24 change rendered UI without a named visual check. `feature-plan/SKILL.md:134,203–207` requires these checks.
  fix: Add the application type check to test-writing tasks. Run the relevant complete frontend feature folders with the correct Vitest projects. Name visual checks for the changed dialogs and history.
  disposition: accepted. Type checks, whole folders, and visual checks added.

- id: F15
  severity: medium
  rule: feature-plan Task rules 6, docs/team.md Hand-offs
  path: docs/plans/2026-12-22-qc-form-templates.md:49
  evidence: T14 schedules the API gate on the BE track. N7 defers full suites to CI and an optional `branch-finish` run. `docs/team.md:94–95,385` assigns the integrated full gate to QA before branch CODE review. T29 and T30 both depend directly on T28 without establishing that prerequisite.
  fix: Keep affected checks on each track. State the integrated QA baseline and final security review as mandatory gate prerequisites. Run the QA report after branch CODE approval. Record any unavailable verification explicitly.
  disposition: accepted. T32 is the integrated baseline and the CODE branch review, before the QA cases.

- id: F16
  severity: low
  rule: L227, L229, L527
  path: docs/plans/2026-12-22-qc-form-templates.md:82
  evidence: N5 lists print callers without source line references. N6 identifies the upload implementation but omits its caller inventory. Existing upload entry points include `lot-documents-menu.tsx:62,68`, `lot-ba-section.tsx:55`, and `penyerahan/components/index.tsx:34`.
  fix: Add source references and the complete affected caller list to both notes. Explain which callers retain their existing interface.
  disposition: accepted. N5 and N6 have the callers with their lines.

Coverage: Reviewed commit 9ed00f49b as identified by the user. Read AGENTS.md, CLAUDE.md, product context, the complete plan, all five module documents, feature-plan task rules, ownership rules, checklist, plan checks, team rules, and flow §§5–7. Cross-checked BR1–BR21, AC1–AC30, AB1–AB6, I1–I6, UI states, Elements, permissions, print rules, dependency order, and ownership. Inspected the requested directory inventories and relevant portions of the shared schemas, API posting and replay services, attachment locking, reset fixtures, migration precedent, frontend dialogs, upload hooks, print utilities, test files, package scripts, and Vitest configuration.

Limitations: No Git commands, tests, gates, writes, or browser checks were performed. The back-merge and special-test implementation remain unavailable in this checkout. I did not read every implementation or test file in the requested directories in full. The unexamined portions include shared calculation helpers, remaining API internal helpers and migration suites, frontend service and query helpers, remaining component and print tests, and unrelated utility tests. I read relevant portions of the backend and frontend rule catalogs, DESIGN.md, testing policy, and review prompt. I did not exhaustively inspect their linked reference files or the separate security and code-review skill checklists. Runtime behavior, migration execution, visual output, and post-merge compatibility remain unverified.
