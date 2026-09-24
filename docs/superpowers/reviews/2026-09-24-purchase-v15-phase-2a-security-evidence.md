# Security evidence

Skills: backend-security-review, frontend-security-review
Scope: `apps/api/src/modules/application/purchase/po/{po.controller.ts,po.route.ts,po.service.ts}`; `apps/web/src/features/purchase/po/{po.service.ts,use.po.ts,components/actions/unpay-term-dialog.tsx,components/po-payment-terms-card.tsx,components/po-detail.tsx,components/po-timeline.tsx}`; canonical request/timeline DTO under `packages/shared/src/purchase/po/po.schema.ts`.

Backend review:
- `PATCH /:slug/payment-terms/:term_slug/unpay` has explicit any-of PO pay permission middleware, Zod param validation, and strict JSON-body validation. The service rechecks the supplier category's `pay` permission after locking the PO; FE permission state is not trusted.
- The transaction locks PO then term, checks DRAFT/version/PAID/snapshot invariants, guards the term update and PO version update, and writes the typed change record atomically. This preserves the existing lock order and prevents stale concurrent updates.
- Reason is trimmed and bounded to 500 characters. The response uses the existing DTO; it does not expose token, password, raw FK, or unbounded internal data. No raw SQL, dynamic query construction, upload, or queue path was added.

Frontend review:
- UI action is gated by the resolved PO category's pay permission; backend authorization remains authoritative. The mutation sends the shared DTO through the existing auth-aware API client and does not persist credentials or add environment secrets.
- User-entered reason is rendered through ordinary React text nodes in the timeline; there is no `dangerouslySetInnerHTML`, user-controlled redirect, or new token storage.
- Browser QA exposed an expected-409 state bug: the hook's automatic detail refetch reset the dialog's stale notice before the user could act. Removed that duplicate hook-level refetch and added a regression test; the dialog now owns explicit conflict reload. Re-reviewed after remediation.

Findings: No unresolved security findings. The 409 issue was a user-visible conflict-recovery correctness defect, remediated before this review completed.
Remediation: Removed automatic unpay conflict refetch from `useActionPurchaseOrderPayTerm`; the dialog preserves the conflict notice until explicit reload. Added regression coverage and reran the focused test, frontend typecheck, and browser flow.
Automated evidence: `bun run check:security` passed for 7 files in `main..HEAD` (0 detected source scopes because the implementation is still uncommitted). To cover the actual working tree, `scanChangedFiles` was run explicitly against all 9 changed BE/FE production paths: 0 findings; `validateEvidence` passed with both backend and frontend scopes.
Browser evidence: seeded Developer account created/submitted the uniquely marked fixture; a separate seeded Kepala Purchasing account approved it. Playwright verified `Pay → Unpay`, blank-reason rejection, stale-version 409 notice and reload, saved reason in timeline, `Pay` again, and a 390px mobile viewport. Screenshots were captured under `/tmp/erp-browser-evidence/` and visually inspected; artifacts are removed per the frontend-testing cache-cleanup rule. Expected console responses: initial unauthenticated session probe 401 and deliberate stale-version 409; no 500 after applying the pending enum migration.
Development database: applied only additive migration `20260924090000_purchase_v15_payment_term_unpaid`; the temporary fixture and its exact PO/term activity records were removed after verification. Login audit events and seeded master data were retained.

Re-review: completed after remediation and migration; no unresolved security findings. Awaiting user approval at the fixed security gate before code review.
Status: PASS
