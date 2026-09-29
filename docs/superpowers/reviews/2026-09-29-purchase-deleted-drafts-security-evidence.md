# Purchase deleted draft audit — verification and security evidence

Scope: apps/api purchase/po, apps/web purchase/po deleted-drafts routes and sidebar, packages/shared audit contract
Skills: backend-security-review, frontend-security-review, rbac-permissions
Findings: No unresolved security finding in this scoped working-tree review.
Remediation: Snapshot responses remove internal IDs/FKs and deleted_at; legacy uncategorized snapshots fail closed for non-system actors. Category is captured during the existing atomic deletion transaction.
Re-review: Explicit auth/validation on both endpoints; list/count/detail use snapshot-category scope; FE route/sidebar gating, fixed internal links, escaped text rendering, shared validation and existing apiFetch authentication confirmed.
Status: PASS

## Scope and authorization

User requested direct implementation without a new spec/plan, skipped UAT/QA,
and deferred deployment. Work remains on `bugfix/purchase-p2-closure` based on
HEAD `d63d416`; this report covers the uncommitted audit-history addition only.
No schema migration, data reset, restoration feature or receiving work.

Read permission follows the existing per-category PO read registry. System
accounts can inspect legacy history; normal readers cannot infer missing
historical categories from the current supplier. Both routes explicitly use
requireAnyPerm and route validation. Cross-category detail returns 404; list
count does not leak other categories. No raw SQL, upload, queue, token storage,
HTML rendering, external redirects or new environment variables were added.

## Fresh verification

- Dev PostgreSQL `localhost/flamboyan`: 69 recorded migration entries; local
  SHA-256 file comparison found zero checksum mismatches. The two latest
  Supplier index migrations are finished. Read-only check; no reset performed.
- Shared RED: missing audit contract module. GREEN: shared gate, 314 tests,
  no failures, conventions/typecheck clean.
- API RED: missing audit endpoints (404 instead of expected behavior).
  GREEN: focused PO service/routes/audit regression, 192 tests, no failures;
  API typecheck/conventions clean. Real isolated test DB and Redis used.
- FE RED: missing audit service/query module. GREEN: 4 transport/query tests;
  full web gate 714 logic tests, 9 architecture tests, conventions/typecheck
  clean; full existing UI suite 645 tests, no failures.
- Web production build passed (client and server).
- Root parity: zero errors/warnings. Git whitespace check clean.
- CI PR #54: GitHub job annotation says recent account payments failed or
  spending limit needs increasing; the jobs were not started. Not a code-test
  failure and not a current-content CI pass.
- Browser/UAT: skipped by user. No visual acceptance or ready-to-merge claim.
- K6/TestSprite: not requested, not run.

## Review checkpoint

Security review complete. Per backend-dev-flow/frontend-dev-flow fixed gate,
human go-ahead is required before the next quality-review/integration step.
No commit, push, merge or deployment performed for this addition.
