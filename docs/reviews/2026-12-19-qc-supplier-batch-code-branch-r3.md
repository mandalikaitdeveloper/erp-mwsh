# CODE branch review r3: QC supplier batch

- Stage: CODE branch review (Full), round 3 (delta)
- Reviewed commit: `9fe052581` (delta `160d5e89e..9fe052581` on `apps`, `packages`, `docs/modules`, and the two security evidence files)
- Reviewer: codex `gpt-6.3-astra`, effort high, Orca worker `ctx_5c1d27bf71fa` in a detached review worktree (read only)
- Previous round: `docs/reviews/2026-12-19-qc-supplier-batch-code-branch-r2.md`
- Verdict: REVISE. Closed: BR2-F2 and BR2-F3. BR2-F1 holds for one lot but not through a lot change (F1 below). The accepted risks of r1 stay closed. The reply was in Indonesian; this is a faithful English record.

## Findings and dispositions

### F1 (medium) A lot change drops the failed read of the batch Alert

- Rules: FU04, FD03, DS-M01, AC53, AC54. Path: `apps/web/src/features/qc/incoming/components/incoming-final-dialog.tsx:87`.
- Evidence: lot A has no batch. "Muat Ulang" fails, and the failure line shows. The user picks lot B, then lot A again, without a read. `FinalLotDialog` has `key={row.lot.slug}`, so React mounts it again and `batchReadFailedAt` starts at null. The Alert shows only "Batch supplier belum diisi", against ui.md:206 and the FE security re-review. Both new tests stay on one lot.
- Fix: keep the failed-read state in `OpenFinalDialog`, above the lot key, until a read succeeds. Test fail → A → B → A without a GET → the line stays → a successful GET removes it; lot B with a batch still saves.
- Disposition: **accepted**, fixed in `2f0b25664` (orchestrator, FE holder). RED `/tmp/qc-supplier-batch/fe/br3-f1-red.txt` (fails at `incoming-final-dialog.test.tsx:263`, after the return to lot A), GREEN 25 passed.

### F2 (low) The NUL slug claim of the BE re-review is too broad

- Rules: H03, backend-security-review §3. Path: `docs/reviews/2026-12-19-qc-supplier-batch-be-security.md:109`.
- Evidence: `GET /:slug/defect-photos/:photoSlug` validates `ParamQCDefectPhotoSchema`, which uses `StockSlugSchema` without the NUL refusal (`incoming-decision.schema.ts:126`). A NUL slug there can reach `findUnique`.
- Fix: limit the claim to the routes that validate `ParamQCIncomingSchema`, and name the photo routes as an exception.
- Disposition: **accepted**, fixed in `80ba48eba`. The photo routes are outside this change; they are a follow-up, not fixed here.

### F3 (low) The OWASP labels of both re-reviews use the 2021 numbers

- Rule: `backend-dev-flow/references/rules/owasp.md`. Paths: both security evidence files, the branch re-review sections.
- Evidence: the 2025 catalog has A03 for the supply chain and A04 for cryptography; the sections used them for SQL binding, React text, and failed reads.
- Fix: A05 for injection, A10 for exceptional conditions, A08 for data integrity.
- Disposition: **accepted**, fixed in `80ba48eba`.

## Fix results

- Checks on `2f0b25664`: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (519 files, 5127 tests); `vitest.ui.config.ts src/test/qc` 44 files, 1002 tests passed; `verify-greps.ts --include-ui` no hit. Logs `/tmp/qc-supplier-batch/fe/br3-*.txt`.
- Merged into the plan branch in `085fcf651` and `2b78f1e8a`.
