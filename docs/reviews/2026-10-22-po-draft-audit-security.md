# Security evidence — PO Draft audit fixes (items 5, 6, 7, 17)

Skill: backend-security-review, frontend-security-review (Standard tier)
Scope: apps/api (purchase/po/candidates/candidates.service.ts; forecast/rm/internal/rm-planning.{source,read}.shared.ts, anchor-group.read.shared.ts; tests), packages/shared (candidates.schema.ts `remaining_qty`, rm-planning.schema.ts `stock_per_pack`, both optional), apps/web (purchase/po/candidates components, totals, print; forecast/rm work-order dialog and state; lib/api `apiErrorCode`; tests)
Findings: CODE review r1 (Codex) found one integrity gap that this evidence first missed: the Work Order cap left RECEIVED PO out, so the remainder the list showed was not the cap. Fixed below; no open finding.
- Authorization: no route or permission changed. The bucket list keeps its category permission and supplier scope.
- Integrity (S10, D12): `remaining_qty` is display data. The server enforces the Work Order cap under its row lock (`WORK_ORDER_ALLOCATION_OVERFLOW`). The cap and the list now share one sum (`fetchReservedByWorkOrder`: every PO except CANCELLED, RECEIVED included), so a received allocation can no longer be bought again.
- BR-1 (one Work Order PO per RM per month) is unchanged on the server; the list exposes the active PO (`active_po`) and the dialog follows the same rule.
- Race: held-lock tests in both directions and both id orders prove a member override and a Work Order save never write into a finalized period; a raw-query serialization conflict (40001) answers 409.
- Information disclosure (review r2 F1, automated commit review): `active_po` hides the slug, number, and supplier of a PO whose category the actor cannot read.
- SQL: one tagged `Prisma.sql` aggregate with bound Work Order ids (no N+1, no interpolation of user text).
- Visibility change: a reserving PO of another month or a partial allocation no longer hides a Work Order. Overbuying is still blocked by the server cap.
- Frontend: static text and React-rendered numbers; print HTML passes the new note through `escapeHtml`. No token, redirect, env, or permission change.
Remediation: review r1 F2 fixed in the review-fix commit (test: RECEIVED 60 + new 50 → 409, RED before the fix). Records: `docs/reviews/2026-10-22-forecast-po-audit-code-branch-r1.md`.
Re-review: CODE review r2 (`docs/reviews/2026-10-22-forecast-po-audit-code-branch-r2.md`); its findings are fixed in the next commit. Cap 2 reached.
Verification on the working tree, run in this session (local `flamboyan_test`, run alone):
- RED first: candidate filter (5 fail), shared `remaining_qty` (1 fail), compare dialog cap and 409 reason (2 fail), pack suggestion (3 fail), rate note (2 fail).
- `bun run --cwd apps/api test src/test/purchase` → 499 pass; web purchase UI 269 pass; web logic purchase, rbac, forecast 750 pass
Status: PASS
