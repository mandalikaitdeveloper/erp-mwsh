# Security evidence — PO Draft audit fixes (items 5, 6, 7, 17)

Skill: backend-security-review, frontend-security-review (Standard tier)
Scope: apps/api (purchase/po/candidates/candidates.service.ts; forecast/rm/internal/rm-planning.{source,read}.shared.ts, anchor-group.read.shared.ts; tests), packages/shared (candidates.schema.ts `remaining_qty`, rm-planning.schema.ts `stock_per_pack`, both optional), apps/web (purchase/po/candidates components, totals, print; forecast/rm work-order dialog and state; lib/api `apiErrorCode`; tests)
Findings: no high, no medium, no low finding.
- Authorization: no route or permission changed. The bucket list keeps its category permission and supplier scope.
- Integrity (S10, D12): `remaining_qty` is display data. The server still enforces the Work Order cap under its row lock (`WORK_ORDER_ALLOCATION_OVERFLOW`); the client cap only avoids a failed request. A CANCELLED PO no longer counts; the cap check already excluded it.
- SQL: one tagged `Prisma.sql` aggregate with bound Work Order ids (no N+1, no interpolation of user text).
- Visibility change: a reserving PO of another month or a partial allocation no longer hides a Work Order. Overbuying is still blocked by the server cap.
- Frontend: static text and React-rendered numbers; print HTML passes the new note through `escapeHtml`. No token, redirect, env, or permission change.
Remediation: none needed (no finding).
Re-review: not needed (no finding); the verification below ran on the final working tree.
Verification on the working tree, run in this session (local `flamboyan_test`, run alone):
- RED first: candidate filter (5 fail), shared `remaining_qty` (1 fail), compare dialog cap and 409 reason (2 fail), pack suggestion (3 fail), rate note (2 fail).
- `bun run --cwd apps/api test src/test/purchase` → 499 pass; web purchase UI 269 pass; web logic purchase, rbac, forecast 750 pass
Status: PASS
