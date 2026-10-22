# Security evidence — RM Others in the RM forecast run and planning, backend (feature/rm-others-forecast-run)

Skill: backend-security-review
Scope: apps/api (forecast/rm/internal run, read, issuance, planning scope, planning mutation, planning utils; forecast/rm/rm-forecast.service.ts; forecast/internal/forecast.formula.utils.ts; purchase/po/candidates/candidates.service.ts), diff from main 8f8f2c9a. Fast security check on the diff (flow §2.1); the user waived new tests and a test database.
Findings: no high and no medium finding. Two low (L1, L2).
Remediation: none needed. L1 and L2 are accepted by the user's business decision in this session.
Re-review: on the final commit, run from the worktree root.
- `bun run --cwd apps/api check:conventions` → exit 0, 0 error, 0 warn
- `bun run --cwd apps/api check:arch` → exit 0, 22 pass, 0 fail
- `NODE_OPTIONS=--max-old-space-size=6144 bun run --cwd apps/api typecheck` → exit 0 (the default heap ran out of memory)
- `bun run --cwd apps/api test` → not run: no `_test` database for this worktree (user decision)
Status: PASS

Routes reviewed: no route, permission key, or validator changed. The changed logic runs behind the existing `requirePerm` of `/api/app/forecast/rm` (list, detail, open PO, run, planning, work order) and `/api/app/purchase/po/candidates`.

## Checks

- **Access control (S01, S05).** No route or permission change. Others RM become valid targets of the planning, work order, and PO candidate actions by business decision; the same permission keys still gate them.
- **PO candidates integrity.** `assertCandidateScope` still requires exactly one preferred supplier that matches the group. An RM in FFO or FP_IMPORT only through the category default cannot become a PO candidate (fails closed with 403).
- **SQL (D07).** Every new SQL fragment is a `Prisma.sql` tagged template. The category slug is a bound parameter. No `$queryRawUnsafe`.
- **N+1 and resource use (D09, S22).** The usage source runs one `rMIssuance.groupBy` and one BOM read per batch. The group map adds one `rawMaterial.findMany` per page. No `await` in a loop over rows.
- **Data integrity (D04, D05).** The run upsert keeps its row locks and the `status <> 'FINALIZED'` guard. Rounding happens before the write, so `final_forecast` and `need_produce` stay consistent with each other.
- **Error leakage, logs, secrets.** No new error text with internal data; no new log lines; no new configuration.

## Findings

### Low (accepted)

**L1 — An RM without a preferred supplier now runs with no lead-time adjustment.**
Before, the run skipped it (`NO_PREFERRED_SUPPLIER`). Now the lead-time factor is 1 and `lead_time_used` is null. With `use_lead_time` on, the safety stock of such an RM is lower than with a long real lead time. Accepted: user decision; `use_lead_time` is off today.

**L2 — The category default puts an RM with no supplier in FFO or FP_IMPORT.**
The group is a planning view, not an authority. `supplier_priority_valid` stays false, so the UI keeps the "Supplier prioritas tidak valid" warning, and PO candidates still need a real supplier (see above).
