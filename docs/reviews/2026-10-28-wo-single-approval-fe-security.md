# Security review: WO single approval, frontend track (T11–T15)

Scope: `git diff cbf03c09..HEAD` in `apps/web/src/features/purchase/`, `apps/web/src/features/forecast/rm/`, `apps/web/src/components/layout/` and `apps/web/src/test/`
Reviewer: building session (`frontend-security-review`). Static review only; no browser.

## Checks

| Area | Result |
| --- | --- |
| Permission layers (FS01) | UX gating only. `amend` and `publish` keys map through `poPermission`; the backend `requirePerm` stays the authority. Sidebar inbox visibility (`applyApprovalInbox`) is UX, not access control. OK |
| Token and storage (FA06) | No new token, cookie, or Web Storage use. OK |
| XSS and print (DS-P01) | `po-print.ts` wraps `manual_reason` in `escapeHtml`; `po-print.test.ts` pins a `<script>` reason. Detail, timeline, and bulk failure messages render as React text nodes. No `dangerouslySetInnerHTML`. OK |
| Client trust (FS03) | The UI sends no status, owner, or total as authority. The submit checklist reads `completeness_missing` but the server gate decides (422 `PO_INCOMPLETE`). Bulk approve sends `work_order_id` and `expected_version` only. OK |
| Idempotency (FS10) | `useDecisionIdempotencyKey` keeps one key per dialog open and payload, renews it after success and on a new payload. Bulk approve has no key by contract (server per-row version check). OK |
| Double submit | Submit button disabled while pending; bulk `approve` returns early while pending. OK |
| Env and secrets | No `VITE_` variable added. OK |
| Error leakage | Errors show `ApiClientError.message` (server-controlled Indonesian text). OK |
| PII in URLs | Only slugs in paths. OK |

Findings:
- None high or medium.
- F1 (low, informational): `usePurchaseSettings` falls back to `po_approval_enabled = true` while the request is loading or fails. The fallback shows the stricter flow, which is the safe direction. The inbox may flash for a user on a flag-off deployment until settings load. No fix needed.
- F2 (low, informational): `usePendingApprovalCount` calls the approvals list for every user who can approve, with `take: 1` and a 60 s stale time. Load is small. Proposed fix, only if traffic grows: add a count-only endpoint.

Remediation: none required. No findings block merge.

Re-review: not needed. Re-run when the contract changes or the BE track changes a response shape used here (`item_extras`, `published_without_approval`, `completeness_missing`).

Status: no open high or medium finding.
