# CODE branch review r4: QC supplier batch

- Stage: CODE branch review (Full), round 4 (delta)
- Reviewed commit: `c8cea42e8` (delta `9fe052581..c8cea42e8` on `apps`, `packages`, `docs/modules`, and the two security evidence files)
- Reviewer: codex `gpt-6.3-astra`, effort high, Orca worker `ctx_3c1245c9d414` in a detached review worktree (read only)
- Previous round: `docs/reviews/2026-12-19-qc-supplier-batch-code-branch-r3.md`
- Verdict: REVISE. Closed: r3 F2 and F3. r3 F1 holds for a lot without a batch, but not for the 422 path (F1 below). The reply was in Indonesian; this is a faithful English record.

## Findings and dispositions

### F1 (medium) A lot change drops a 422 batch refusal

- Rules: FU04, FD03, DS-M01, BR43, AC54. Path: `apps/web/src/features/qc/incoming/components/incoming-final-dialog.tsx:179`.
- Evidence: lot A still shows batch B-2411. The POST answers `QC_SUPPLIER_BATCH_REQUIRED`, and the GET fails. The user picks lot B, then lot A, without a GET. The lot key remounts `FinalLotDialog`, so `batchRefusedAt` starts at null. With the old batch on screen, `batchMissing` is false: the Alert and the failure line go away, and "Simpan" turns on. The server still refuses the save.
- Fix: keep the refusal in `OpenFinalDialog` per lot slug and read, until a read succeeds. Test 422 → failed GET → B → A without a GET; B saves, A shows the failure and keeps "Simpan" off.
- Disposition: **accepted**, fixed in `464a6c578`. RED `/tmp/qc-supplier-batch/fe/br4-f1-red.txt` (no Alert after the return to lot A), GREEN 26 passed.

### F2 (low) The new callback prop has no `on` prefix

- Rule: FT06. Path: `incoming-final-dialog.tsx:80` (`readBatch`).
- Disposition: **accepted**, fixed in `464a6c578` (`onReadBatch`; the refusal callback is `onBatchRefused`).

### F3 (low) The intro of the FE re-review names only r1 and r2

- Path: `docs/reviews/2026-12-19-qc-supplier-batch-fe-security.md:194`.
- Disposition: **accepted**, fixed in `c15d936c3`. The section now covers r1 to r4 and the QA browser fix.

## Change outside the review loop

- `5ef5dc312` (QA browser check, merged in `c2a7efd40`): "Tolak seluruh lot" without a batch had a dimmed radio but an active-looking label. The radio item gets `className="peer"`, so the Label's existing `peer-disabled:opacity-50` applies. Visual evidence: `/tmp/qc-supplier-batch/browser/hold-radios.png` and `hold-radios-after.png`. It is in the r5 delta.

## Fix results

- Checks on `464a6c578`: web gate exit 0 (519 files, 5127 tests; arch 11); `vitest.ui.config.ts src/test/qc` 44 files, 1003 tests passed; `verify-greps.ts --include-ui` no hit. Logs `/tmp/qc-supplier-batch/fe/br4-*.txt`.
- Merged into the plan branch in `bfc4479c7` and `50dc5b438`.
