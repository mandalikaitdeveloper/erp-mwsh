# Security evidence — Kertas Tester Recommendation audit fixes (items 4, 11, 12, 13, 14, 15)

Skill: backend-security-review, frontend-security-review (bug tier)
Scope: apps/api (forecast/rm/internal/rm-planning.source.shared.ts, rm-planning.read.shared.ts, rm-forecast.mapper.utils.ts, rm-forecast.types.shared.ts; forecast/rm/anchor-group/anchor-group.read.shared.ts, anchor-group.calc.utils.ts, anchor-group.service.ts; tests), packages/shared (forecast/rm/rm-forecast.schema.ts optional `uom`), apps/web (forecast/rm anchor-role.labels.ts, recommendation-columns.tsx, planning-columns.tsx, work-order-dialog.tsx; tests)
Findings: no high, no medium, no low finding.
- No route, permission, request field, or SQL text changed. The RM select adds `unit.name` through Prisma; the row returns the optional `uom` name only.
- Integrity: anchor coverage now uses the server effective need; the member cover horizon is capped by the anchor horizon; totals round once. All values stay server-computed; the BR12 magnitude guard covers the new coverage path (400 names the group).
- Preview reads the gross FG forecast for member FG, the same path as the list (BR7); no new data is exposed.
- Frontend: static labels and a unit suffix rendered as React text (no HTML injection); no token, redirect, env, or permission change. The Recommendation shows 2 decimals.
Remediation: none needed (no finding).
Re-review: not needed (no finding); the verification below ran on the final working tree.
Verification on the working tree, run in this session (local `flamboyan_test`, run alone):
- RED first: anchor coverage (null vs 3), member horizon (safety 200 vs 0), preview demand (500,000 vs 562,500), totals (3.00 vs 3.01), uom (missing), label helpers (not a function), UI rounding (0 vs 0,25).
- `bun run --cwd apps/api gate` → exit 0; `bun run --cwd packages/shared gate` → exit 0; `bun run --cwd apps/web gate` → exit 0
- `bun run --cwd apps/api test src/test/forecast/rm` → 384 pass, 0 fail; web forecast UI 449 pass, logic 414 pass
Status: PASS
