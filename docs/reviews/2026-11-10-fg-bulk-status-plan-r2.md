# Bulk FG status plan review, round 2

Reviewed commit `4bfdcc74025a86023a203bb4302c7d1d8f84f8fd`

Reviewer Claude Code 2.1.310, Opus, high effort.

Verdict: APPROVED
Summary: All six round-1 dispositions show up in the changed lines. F1 and F2, the two medium findings, are closed: T6 now carries `frontend-forms` and FF01/05/06/07 with a shared-schema RHF form, and T5 is now a separate hooks task with RED → GREEN in the logic project. The new merge-from-`origin/main` step matches `POLICY.md` → Manual merge rule item 3. Four low findings remain on wording and placement. None is medium or high.

Findings:
- id: F1
  severity: low
  rule: POLICY.md Manual merge rule 3.2; Execution Context finish `stop before push`
  path: docs/plans/2026-11-10-fg-bulk-status.md:45
  evidence: [Likely] "Record the merge SHA" does not say where to record it. Under POLICY.md:63-67, the plan text above `## Ledger` must stay the same after approval. If the executor writes the SHA into Execution Context (plan:61-79, for example next to `Base commit`), the merge fails check 3.2 and forces another review round. Also, "Before opening the PR" does not place the merge and verify before the `stop before push` report (plan:73). The user could approve one head while a different, merged head gets pushed after the go-ahead.
  fix: Change the sentence to: "Before the stop-before-push report, fetch `origin/main` and merge it. Record the merge SHA as a new Ledger row." Then the user approves the head that gets pushed.

- id: F2
  severity: low
  rule: AGENTS.md Definition of done (backend, frontend); docs/testing playbooks
  path: docs/plans/2026-11-10-fg-bulk-status.md:45
  evidence: [Likely] "Verify that head" names no command. A merge from `main` can bring new Prisma migrations or schema changes. Per AGENTS.md → Local setup, those need `prisma migrate deploy` + `prisma generate` on the worktree dev DB and `test:setup` on the `_test` DB before `backend-verify`. Without them, the API tests on the merge head can fail for environment reasons, or run against a stale client.
  fix: Write: "On the merge head, run `prisma migrate deploy`, `prisma generate`, and `test:setup` when `main` changed `apps/api/prisma/`. Then run `backend-verify` and `frontend-verify` again."

- id: F3
  severity: low
  rule: T07, A10; F6 disposition
  path: docs/plans/2026-11-10-fg-bulk-status.md:35
  evidence: [Certain] N2 is a backend note for T2, but it says "Preserve the selection on those failures". That is web-app behavior, and the `be` track must not write web sources (plan:57). N4 (plan:37) says only "do not report success". N6 (plan:39) lists "recovery paths" but has no assertion that a generic 5xx keeps the checked slugs. So no task tests the selection-preservation half of the F6 disposition.
  fix: Move the sentence to N6. Add one T6 test: a 500 response from the bulk PATCH shows the toast, keeps the selection count, and does not call the guarded clear. Keep "zero rows updated, existing error envelope" in N2.

- id: F4
  severity: low
  rule: feature-plan "Rules: rule IDs that apply"; FD04
  path: docs/plans/2026-11-10-fg-bulk-status.md:24
  evidence: [Certain] T5 lists FD04. FD04 covers list state in URL search params (`validateSearch`, `use<X>TableState`; `.agents/skills/frontend-dev-flow/references/rules.md:76`). `useTableReportSelection` keeps row selection in React state (`apps/web/src/hooks/use-table-report-selection.ts:7`), not in the URL. The CODE reviewer would check a rule that does not apply.
  fix: Drop FD04 from T5. FT04 and FQ01 are enough. If the author wants FD04 to guard the boundary, add one line saying that the selection stays out of the URL.

Coverage: Read `/tmp/erp-fg-status-plan.HWokLZhV/plan-r2.diff`, the full plan at 4bfdcc74 (86 lines), and the r1 review with its dispositions. Each disposition was checked against the changed lines:
- **F1 (medium) closed.** T6 has `frontend-forms` and FF01, FF05, FF06, FF07. N6 names the shared request schema, React Hook Form, `SelectForm`, `handleApiFormError` for 400/422, a form message for unmapped issues, and the toast for other errors. Both helpers exist (`apps/web/src/lib/utils/error.ts:67`, `apps/web/src/components/ui/form/select.tsx:42`). The wording matches FF01/FF06 (`rules.md:88,93`).
- **F2 (medium) closed.** T5 is now a separate hooks task with RED → GREEN, and T6 depends on it.
  - The renamed `use.table-report-selection.test.tsx` matches the logic include `**/use.*.{test,spec}.?(c|m)[jt]sx` (`vitest.logic.config.ts:9`). The UI config excludes it (`vitest.ui.config.ts:10`).
  - The file's `// @vitest-environment jsdom` pragma still works under the logic config. Existing logic tests use the same pattern (`src/test/shared/use.debounced-url-input.test.tsx:1`).
  - The only references to the old filename are in history docs (`docs/superpowers/plans/2026-10-08-table-export-print.md`). No script or config uses it.
  - N5 makes the change opt-in and keeps the existing methods. That covers all 12 non-test callers found by Grep, including `forecast/recipe/use.recipe-report.ts`.
- **F3 closed.** N1 locks the shared `FG_BULK_STATUS_BLOCKED` code, and N4 uses it.
- **F4 closed.** N1 names `slugs`, `status`, `changed_count`, and `blocked[].{slug, code, reason}`. These match `docs/modules/inventory/fg/api.md:5-18`.
- **F5 closed.** T7 Files has `docs/prd/README.md`. "Resolve links" is now the design-board render command plus a link check. The status update comes before the last CODE review, which matches `docs/ai-development-flow.md:325`.
- **F6 partly closed.** The envelope and the zero-row result are in N2. The selection-preservation half is misplaced (F3 of this round).
- **Merge step.** Checked against `POLICY.md:44-78`. Item 3 allows a merge from `main` if the patch-id and Ledger-only checks pass, and requires a new review on a conflict or content change. Plan:46 matches that. The Ownership rows were renumbered (T4–T6 fe, T7 docs), and the Depends chain (T6 ← T4, T5, T1; T7 ← T3, T6) is consistent. The Ledger row for review-PLAN-r1 records the right commit (6bed3dad). Execution mode stays `PENDING` until the user approves the plan.

### Coverage (owasp.md)
This round is scope-limited. The r1 OWASP block still holds for the unchanged content. Changed lines only:
- A08 Data integrity: not found. The shared error code and named wire fields are locked in T1.
- A10 Exceptional conditions: F3 (low). The transaction-failure path is defined, but the FE half of the F6 fix is in the wrong task.
- All other rows: no change from r1.

Limitations: I did not run tests, gates, or `git` commands; this stage is read-only. I did not open `.github/workflows/sop-gate.yml` to confirm that the `gate` logic run covers every file the logic config includes in CI. I did not read the `frontend-forms` skill body. I checked only the FF rule rows in `rules.md`. I did not check whether `origin/main` has moved since 4bfdcc74 or brought migrations, so F2 is a possible risk, not a confirmed one.

## Dispositions

| Finding | Decision |
|---|---|
| F1 | Accept. Record the merge SHA in the ledger before the stop-before-push report. |
| F2 | Accept. Run both verify gates after merging. Deploy incoming migrations only to the isolated worktree databases. |
| F3 | Accept. Move selection preservation to the UI task and assert it for a 5xx response. |
| F4 | Accept. Remove FD04 from the shared hook task. |
