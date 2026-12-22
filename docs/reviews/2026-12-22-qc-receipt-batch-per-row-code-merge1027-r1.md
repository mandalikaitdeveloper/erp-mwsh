# CODE review of the merge into PR #1027, round 1 — QC batch per box line

- Reviewed commit: `67777af4c`
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) worker (code conflicts and fixes); the orchestrator (docs conflicts, L598 → L604, migration rename to `20261221120200_qc_internal_batch`)
- Review worktree `git status --short`: empty before and after

## Reply

Verdict: REVISE
Summary: [Certain] The merged request and API preserve lot grouping, item totals, per-row reasons, confirmation flags, replay and omission of receipt notes. [Likely] The confirmation dialog can take focus back from a rejected internal number. [Certain] The merge also reintroduces F003 and leaves conflicting UI wording.

Findings:
- id: F1
  severity: medium
  rule: BR59, AC80, AC81, receive-quantity-difference BR3
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:263-268
  evidence: [Likely] Focus the submit button and confirm 125 against 100 with a marked lot whose number another Incoming took. Lines 286-291 request focus on the number as soon as the attempt unlocks. The confirmation closes after the failed send resolves at lines 315 and 356. receive-confirm-dialog.tsx:37 always restores focus to the opener through use.return-focus.ts:11,27. Radix defers that callback until after unmount (react-focus-scope 1.1.16, dist/index.mjs:94-101). That callback can move focus back to submit, away from the field required by docs/modules/qc/final-decision/ui.md:134. The focus test at apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx:1301-1317 uses 1,000 against 1,000 and skips confirmation.
  fix: Give the rejected field priority in the confirmation close-focus handler. Preserve ordinary focus restoration on cancellation. Test a focused submit, a confirmed excess with a marked lot, QC_INTERNAL_BATCH_TAKEN, replacement and final focus after close.
- id: F2
  severity: medium
  rule: FA08, F003
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:159-465
  evidence: [Certain] The merged file exceeds the 400-line limit. The supplied /tmp/qc-batch-row/g3-web-gate.log:6 reports 466 lines. Both parents stayed within the limit. The dialog now owns confirmation, grouped request validation, suggestion recovery and rendering. The quantity branch previously fixed this same warning in docs/reviews/2026-12-21-qc-receive-quantity-difference-code-branch-r1.md:18.
  fix: Extract the receive form conversion and error-path helpers at lines 39-135 into a focused module. Keep the dialog under 401 lines and retain both suites.
- id: F3
  severity: low
  rule: BR54, receive-quantity-difference BR2
  path: docs/modules/qc/receive-quantity-difference/ui.md:59
  evidence: [Certain] The UI table still describes the reason as unchanged and required on each batch. docs/modules/qc/final-decision/ui.md:133 and apps/web/src/features/qc/incoming/components/receive-item.tsx:201 specify one input per item. Only the request repeats it per lot at apps/web/src/features/qc/incoming/incoming-forms.ts:269.
  fix: State that the operator enters one reason per over-received item and the request copies it to every lot row, including the marked row.

Coverage: Compared 67777af4c with both parents and the remerge diff. Checked the supplied report, plans, BR54-BR62, AC75-AC88, AB27-AB31 and quantity BR1-BR9 against the affected paths. Traced strict schemas, grouping, allocation and shipment references, 110% boundary, notification totals, lock and replay order, held requests, file and row restoration, 409 and 422 handling, and DIRECT/COUNT note omission. Found no unexplained test loss. Checked Postman, both probe histories, L598-L604 and migration order 120000, 120100, 120200. The batch SQL is identical and the migration test resolves its suffix at apps/api/src/test/migration/qc-internal-batch.migration.test.ts:67,98-101.
Limitations: Read-only static review. No tests, gates or browser checks ran under this dispatch. The focus interaction needs runtime verification. The supplied report records separate Redis isolation and shipment-arrival BR21 failures.

## Dispositions (QA, 2026-12-22)

- F1, F2 (medium): accepted; fixed by the worker in `6017b50f2` and `06ed0564c`.
- F3 (low): accepted; fixed by the orchestrator in `1f6cf46fd`.
