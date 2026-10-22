# Security evidence — forecast guards (audit 2026-10-22, items 1, 2, 3, 9, 10, 16)

Skill: backend-security-review, frontend-security-review (bug tier)
Scope: apps/api (modules/application/forecast/internal/forecast.formula.utils.ts, forecast.run.shared.ts, forecast.mutation.shared.ts; forecast/recipe/recipe-bom.shared.ts; forecast/rm/internal/rm-planning.mutation.shared.ts, rm-work-order.shared.ts; forecast/rm/rm-forecast.service.ts), packages/shared (forecast/forecast.schema.ts skip reason enum, additive), web run-dialog label, tests
Findings: no high, no medium, no low finding.
- Integrity improved: a finalized RM period now blocks Work Order save, approve (also the Purchase candidate approve path), and reset; a member override is blocked while its anchor period is finalized (BR10). Both use row locks (`FOR SHARE` / `FOR UPDATE`) inside the existing transaction, ids in sorted order.
- Raw SQL added: two tagged `Prisma.sql` queries with bound ids only; no interpolation of user text.
- Input: no new request field. The safety-ratio edit now rejects an FG outside ACTIVE/FAVOURITE with 404, like the manual edit.
- Data: the run stores 0 instead of floating-point leftovers and never stores a negative final forecast; the gross BOM path clamps legacy negative rows to 0.
- Contract: one additive enum value `FG_NOT_ELIGIBLE` in the run skip details; the response field was already optional.
- Frontend (frontend-security-review): one static label string in `run-dialog.tsx` for the new enum value; no token, redirect, HTML, env, or permission change.
Remediation: none needed (no finding).
Re-review: not needed (no finding); the verification below ran on the final working tree.
Verification on the working tree, run in this session (local `flamboyan_test`, run alone):
- RED first for every item: formula utils (missing export), run tiny output, gross clamp (-50), member override with finalized anchor, Work Order finalized period, safety-ratio FG status, MODEL skip details.
- `bun run --cwd apps/api gate` → exit 0; `bun run --cwd packages/shared gate` → exit 0 (891 pass); `bun run --cwd apps/web gate` → exit 0 (1737 logic pass)
- `bun run --cwd apps/api test src/test/forecast src/test/purchase` → 1586 pass, 0 fail
Status: PASS
