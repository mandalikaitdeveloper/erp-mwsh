# RM Work Order exchange-rate lock

Scope: apps/api (master/exchange-rate/exchange-rate.service.ts optional test client; prisma schema + migration 20261011220000_rm_work_order_rate_lock; forecast/rm/internal/rm-work-order.shared.ts approval lock + VALID_SNAPSHOT_WHERE; forecast/rm/rm-forecast.service.ts demotion clears the lock; purchase/po/candidates/candidates.service.ts locked_rate mapping; tests; po docs), apps/web (features/purchase/po/candidates candidates.totals.ts rate resolution and labels, candidates-list.tsx, candidates-card.tsx, rm-supplier-compare-dialog.tsx, candidate-work-order-panel.tsx, candidates-print.ts; tests), packages/shared (purchase/po/candidates/candidates.schema locked_rate on the bucket response).
Skills: backend-security-review, frontend-security-review.
Review basis: feature/rm-work-order-rate-lock, whole branch diff `main...HEAD` (6fa774ba..f08969a8 plus the review-fix commit), reviewed by the executor; independent code review by a read-only subagent and a user-run Codex cross-agent CODE review (see 2026-10-12-rm-work-order-rate-lock-code-review-r1.md).

## Checklist results

Authorization: no route, controller, permission key or middleware changed (`git diff main...HEAD --name-only` shows no production route/controller/rbac file). Approval still runs behind `requirePerm(purchase:po:<category>:candidate-approve)` and the service's category assertion plus RM bucket scope lock; the snapshot is chosen server-side inside that same transaction, so a client cannot choose or forge the locked rate. The candidate list keeps `requirePerm(purchase:po:<category>:read)`; `locked_rate` is derived from the Work Order row the caller is already allowed to see.
Input handling: no new request, query or param schema. `locked_rate` is a response field validated by the shared schema on both the backend (`.array().parse`) and the frontend service (four positive rates, `zDate`).
Exchange-rate service: `getLatest`/`refresh` gained an optional client parameter (default `prisma`) used only by tests; no route or controller passes it, so no caller can redirect reads or writes.
Raw SQL: the backfill is a static UPDATE in the migration with no interpolation. Runtime uses the Prisma client (`findFirst` with `VALID_SNAPSHOT_WHERE`, `update`, belongs-to include). The migration test executes the same static SQL inside a rolled-back transaction.
Transactions/concurrency: snapshot lookup, Work Order update and the APPROVED change row share the existing `FOR UPDATE` transaction with the optimistic version check; the demotion clears the lock in the same update that changes status. The FK is `ON DELETE RESTRICT`; no production code deletes `exchange_rate_history`.
Data exposure: `locked_rate` carries only the four public master exchange rates and their fetch time, the same data `GET /master/exchange-rates` already serves. The Work Order history adds `exchange_rate_history_id` and `exchange_rate_fetched_at`; no personal or supplier contact data.
Frontend: all new labels render as React text nodes; the print renderer passes every value through `escapeHtml` (existing XSS test still green). No `dangerouslySetInnerHTML`, storage, redirect or `VITE_*` change. The live-rate query is fetched only when an unlocked foreign row needs it; Add to PO keeps the live rate and its date unchanged.

Findings: 0 security findings. Code-review findings C1–C4 (all low, non-security) were fixed before this evidence; see the code review report.
Remediation: none required for security.
Re-review: not needed for security; Codex re-review of the final range requested for the code-review gate.
Status: PASS

Verification: packages/shared `bun test` 602/602, `bun run check` 0 error; apps/api candidates suites 50/50, exchange-rate + RM routes after Codex F3 55/55 and after Codex F4/F5 56/56, forecast RM + migration 220/220, exchange-rate + candidates after review fixes 70/70, `tsc --noEmit` 0 error, `bun run check` (conventions + arch 21/21), `bun run build` OK; apps/web full `bun run test` 2116/2116 (299 files) before the review fixes, purchase + palette arch 372/372 and candidates 102/102 after them, `bun run check` 0 error, `bun run build` OK. Migration applied to flamboyan_test only. Browser verification: skipped — not requested (user answered "no", 2026-10-12).
