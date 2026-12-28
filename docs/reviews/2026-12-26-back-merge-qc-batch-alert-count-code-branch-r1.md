# CODE review r1 — back-merge QC batch alert action and actual box contents

Reviewed commit: `611a82104f` (diff `09618ab147..611a82104f`)
Reviewer: Codex CLI through Orca workers, model gpt-6-luna, effort medium, parallel slices (user roster at the Plan stop, 2026-12-26)
Review worktree: detached at `611a82104f`
Result: APPROVED (all slices; S3 split into S3a and S3b after an incomplete run; S3b after the rejection of S3b-F1 in round 2)

| Slice | Files | Verdict |
|---|---|---|
| S1 | receive service, s3 test, internal SJ fixture, read and receive tests | APPROVED |
| S2 | incoming-forms, receive-documents, receive and service tests | APPROVED |
| S3 | batch alert and decision dialogs (8 files) | incomplete run (no verdict) → split |
| S3a | supplier-batch-alert, incoming-batch-part, lot-check-view, incoming-detail | APPROVED |
| S3b | decision actions, decision dialog, final dialog, batch alert action test | REVISE (r1) → APPROVED (r2) |
| S4 | count columns, count lot dialog, count form schema and forms, 8 count tests | APPROVED |
| S5 | final-decision docs, lessons L658, plan, security evidence | APPROVED |

### Slice S1 (ctx_a97192a27910)

Verdict: APPROVED
Summary: [Certain] The API slice preserves main's behavior and applies the documented staging port. I found no open high or medium findings.
Findings: none
Coverage: AGENTS.md, the plan, all five S1 files at `611a82104f`, the slice diff against staging, the relevant backend rules and testing policy.
Limitations: Did not run tests or gates, as instructed.

The worker ended without `worker_done`; the reply was read with `orchestration worker-read`.

### Slice S2 (ctx_b39a3e4b6712)

Verdict: APPROVED
Summary: [Certain] S2 keeps the Surat Jalan file required when the number is marked absent. I found no actionable CODE findings.
Findings: none
Coverage: `incoming-forms.ts`, `receive-documents.tsx`, and all five listed incoming tests; the slice diff against staging; the relevant rules.
Limitations: Did not run tests or gates, as instructed.

### Slice S3 (ctx_62044d2b3b85)

The worker reported `failed`: it could not finish the file-by-file comparison within one run and asserted no finding. The slice was split into S3a and S3b at the same commit. This run does not count as a verdict.

### Slice S3a (ctx_bebf5f6724e9)

Verdict: APPROVED
Summary: No loss or change of main behavior in S3a. New lines use the delivery note names, and the staging change keeps the batch action locked while another operation is uncertain.
Findings: none
Coverage: AGENTS.md; the plan mini; the four target files at `611a82104f` and the main hunks; the frontend FA and FT catalogs; the relevant design and testing rules.
Limitations: Did not run tests or gates; no visual UI check.

### Slice S3b round 1 (ctx_0de1d49e8fd2)

Verdict: REVISE
Finding S3b-F1 (high): `incoming-decision-actions.tsx:44` — "IncomingDecisionDialogs renders IncomingDecisionDialog and IncomingFinalDialog without onEditBatch; neither caller passes a callback, so SupplierBatchAlert never receives one."
Limitations (reviewer): command output was truncated; full per-file coverage not established.

Disposition S3b-F1: rejected. `incoming-detail.tsx:86` builds `editBatch` (`batchEditable && !otherUncertain ? () => batch.setDialogOpen(true) : undefined`), and `incoming-detail.tsx:109` passes it as `onEditBatch` to `IncomingDecisionDialogs`. `incoming-decision-actions.tsx:54` wraps it and passes it at `:57` and `:60` to both dialogs; they forward it to `SupplierBatchAlert` (`incoming-decision-dialog.tsx:159`, `incoming-final-dialog.tsx:208`). `git grep -n onEditBatch 268bfcd03e -- apps/web/src/features/qc` shows the same wiring on main. The test grant `qc:category:local:read` matches the sibling staging QC incoming tests. The evidence went to the reviewer for round 2.

### Slice S3b round 2 (ctx_c238de184d7d)

Verdict: APPROVED
Summary: F1 does not stand; the callback is created in incoming-detail, passed through IncomingDecisionDialogs, and forwarded to both dialogs and SupplierBatchAlert. No new high finding appears in the four S3b files.
Findings: none

### Slice S4 (ctx_eb2e97ab7e32)

Verdict: APPROVED
Summary: No finding in S4. The changes keep the actual-content count behavior and the staging name port.
Findings: none
Coverage: `count-columns.tsx`, `count-lot-dialog.tsx`, `incoming-count-form.schema.ts`, `incoming-count-forms.ts`, all eight test files of the slice; the plan; the S4 diff.
Limitations: Did not run tests or gates, as instructed.

The worker ended without `worker_done`; the reply was read with `orchestration worker-read`.

### Slice S5 (ctx_ec26da8f649c)

Verdict: APPROVED
Summary: Main behavior and staging terminology are kept, the copied history files match main, and the ledger rows cite concrete commands and evidence. No open finding.

## Candidate lessons

None new. S3 (8 files) was too large for one medium-effort Codex run; the existing rule of at most 5 related files per CODE slice already covers it. The S3b-F1 claim came from truncated output; the author checked it against the files before the disposition.
