# CODE review be r3: QC supplier batch

- Stage: CODE track `be` (Full), round 3 (delta)
- Reviewed commit: `7f713ef4c` (delta `2e48bb01f..7f713ef4c`, tests only, saved as `/tmp/qc-supplier-batch/review-be-delta-7f713ef4c.diff`)
- Reviewer: codex `gpt-6.3-astra`, effort high, Orca worker `ctx_f7f9a565783f` in a detached review worktree (read only)
- Previous round: `docs/reviews/2026-12-19-qc-supplier-batch-code-be-r2.md`
- Verdict: REVISE. BE2-02 is fixed, and both mutations of BE2-01 are caught. The I12 case does not yet prove the rollback of the clear step. The reply was in Indonesian; the findings below are a faithful English record.

## Findings and dispositions

### BE3-01 (medium) The I12 case cannot see a committed clear

- Rules: D03, T01, T9/N6, BE2-01.
- Path: `apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts:464-487`.
- Evidence: the second lot starts with null, and the request expects null. `incoming.supplier-batch.service.ts:122` clears the changed lots before the UPDATE at 124-130 fails with 23505. If the clear committed apart, the end state is still `["B-2411", null]`, and the version, history, and audit stay the same. `r2-break2.patch` removes only the error mapping.
- Fix: seed the second lot with "B-2413", send `expected_supplier_batch` "B-2413" and the target "B-2412", and assert `["B-2411", "B-2413"]`.
- Disposition: **accepted**. Fixed in `2b41269c4` by the orchestrator. Proof by mutation (`/tmp/qc-supplier-batch/be/r3-break.patch`: a clear committed before the transaction): the case of `7f713ef4c` still passes (`r3-old-survives.log`, 1 pass), and the new case fails (`r3-red-new.log`, 1 fail). The mutation was removed with `git apply -R`.

### BE3-02 (low) Probe statements without the SQL tag

- Rule: D04.
- Path: `incoming.supplier-batch.test.ts:425-430,440-450,468-479`.
- Evidence: `withProbe` takes `readonly string[]` and passes untagged CREATE and DROP text to `observer.query`. All text is constant and holds no user input; the scanner skips tests (`scripts/check-security-quality.ts:39-40`).
- Fix: import `sql` from `sampling-standard.fixture.ts` and tag each statement, as `sampling-standard.reset.test.ts:27-43` does.
- Disposition: **accepted**. Fixed in `2b41269c4`.

## Checks on `2b41269c4`

- `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.test.ts`: 32 pass, 0 fail (`r3-green.log`).
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0 (`r3-gate.log`).
- `bun run --cwd apps/api test src/test/qc/incoming`: 574 pass, 0 fail (`r3-incoming.log`).

## Next step

Delta review r4 of `7f713ef4c..2b41269c4`.
