# PO correction redesign + approval rate lock

Scope: apps/api (prisma schema + migration 20261012170000_po_correction_rate_lock; purchase/po/po.service.ts anchored correction writer, outcome freeze on resubmit, approval rate/amount lock, previewPurchaseOrderApproval, list correction_requested, line IDR snapshots; po.controller.ts approvalPreviewHandler; po.route.ts GET /:slug/approval-preview and strict approve schema; scripts/prisma-test-target.sh; tests), apps/web (features/purchase/po po.service/po.queries/use.po approval preview, po-corrections.ts, request-correction dialog/rows, editor correction panel/chip/context and subform drawers, detail card/history/list badge/markers, approve dialog; tests), packages/shared (purchase/approval approval.schema anchored correction request/response, approve snapshot id, approval preview; correction-outcome resolver; enums; purchase/po po.schema item/header snapshot fields, correction_requested).
Skills: backend-security-review, frontend-security-review.
Review basis: feature/po-correction-rate-lock, branch diff vs main merge-base cd9dc279 (expand → migrate → contract, 24 commits up to 5591636 plus review fix 0d98718); backend gate at 3099712 and frontend gate at 1b8464a run by the executor; independent whole-branch code review by a fresh read-only subagent.

## Checklist results

Authorization: the only new route, `GET /purchase/po/:slug/approval-preview`, is guarded by `requireAnyPerm(...approvePermissions)` and the service re-checks the category with `assertPurchaseOrderPermission(actor, supplier, "approve")`. `request-correction`, `submit` and `approve` keep their existing guards and the separation-of-duties 403 (creator/submitter cannot correct or approve). No permission key was added. The web shows Minta Koreksi / Setujui only behind the existing `showApprovalControls` check; the backend stays the boundary.
Input handling: `approve` now validates with the strict `RequestPurchaseOrderApproveSchema` (the previous `versionSchema` stripped unknown keys). Corrections are a strict Zod union (max 100, no client `previous_value`, `target_id` or `PO_HEADER`, duplicate anchor+field rejected). Anchors are resolved only against rows of the PO locked `FOR UPDATE`, so a correction cannot reference another PO's RM, term or charge; `previous_value` and `anchor_rm_id` come from the database.
Raw SQL: no new runtime interpolation; the list `open_corrections` CTE was removed in favour of a Prisma include. The migration backfill is a static UPDATE; the migration test runs that block inside a rolled-back transaction in an isolated schema. `scripts/prisma-test-target.sh` validates protocol, local host, port 5432, database `flamboyan_test` and a distinct shadow before its first connection (refusal cases scripted and run).
Transactions/concurrency: correction request, outcome freeze and approval lock each run inside the existing transaction after `lockPurchaseOrder`; every validation (anchors, no-change, field mismatch, rate availability, previewed snapshot id, totals bounds) runs before the first write, so 400/409 persist nothing. The previewed snapshot id guards against a rate inserted between preview and confirm (409 `PURCHASE_EXCHANGE_RATE_CHANGED`). New FKs are `ON DELETE RESTRICT`; no production code deletes exchange-rate history or raw materials.
Data exposure: responses add RM slug/label, master exchange rates and totals that PO readers/approvers already see; error messages carry no stack or SQL.
Frontend: correction reasons, notes and labels render as React text nodes; no `dangerouslySetInnerHTML`, Web Storage, redirect or `VITE_*` change. `buildCorrectionRequest` is UX only; the API re-validates and its error message is shown. Terapkan only fills local form state; persistence goes through the existing validated draft save endpoints.

Findings: 0 security findings. Code-review findings (I1, M1–M6, Codex F10–F14) are non-security; all fixed with RED→GREEN tests or dispositioned in 2026-10-13-po-correction-rate-lock-code-review-dispositions.md.
Remediation: none required for security.
Re-review: not needed for security.
Status: PASS

Verification (final snapshot b00dfc4, after the Codex F10–F14 and minor fixes and the latest main merge cd1f966):
- packages/shared: `bun test` 628/628, `bun run check` 0 error.
- apps/api: full `bun run test` 3105/3105 (236 files) at cd1f966 (includes every API change; F14 is web-only), `tsc --noEmit` 0 error, `bun run check` via pre-commit, `bun run build` OK at b00dfc4.
- apps/web: full `vitest run` 2154/2154 (305 files) at cd1f966; incremental after F14 (b00dfc4): purchase + palette arch 401/401, `tsc --noEmit` 0 error, `bun run check` 0 error, `bun run build` OK.
- Migrations applied to flamboyan_test (guarded) and local dev erp_v1 only; production not touched.
- Browser verification: not run (dev DB has no PO data; pending the user's decision, see PR body).
