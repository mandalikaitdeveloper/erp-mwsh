# PO legacy AMENDED timeline fix

Branch: `bugfix/po-legacy-amend-timeline`, base `fa68a0d9`.

Scope: discard migration-only metadata at the persisted AMENDED audit read boundary. Keep the shared response schema strict and retain all supported ETA/financial fields. No database model, migration, request/response contract, route, permission, or production data change.

Workflow: fast path under AGENTS.md and docs/ai-development-flow.md §3.1; backend-dev-flow scoped to Service, security review, testing, and code review.

Test slot owner: root agent, this session. Database: `mandalika_test_recommendation_20261009` at localhost:5432; Redis: localhost:6379 DB 15. Production database `mandalika` and Redis DB 5 are excluded. Only one runner at a time.

Verification:
- RED: `NODE_ENV=test bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts --test-name-pattern 'legacy AMENDED metadata|malformed AMENDED fields'`: exit 1, 2 expected failures (HTTP 500 and unrecognized metadata), 1 pass.
- GREEN: same command after the boundary fix: exit 0, 3 pass, 0 fail. The route response validates against the strict shared response schema; the stored audit remains unchanged.
- DB/Redis test slot released after each runner exited and preload cleanup completed.
- `bun run check:conventions`: exit 0, 0 error/warn.
- `NODE_OPTIONS=--max-old-space-size=4096 bun run typecheck`: exit 0.
- `git diff --check`: exit 0.
- Security review (`backend-security-review`): PASS. No route, authorization, raw SQL, upload/worker, token, or credential change. Persisted metadata is discarded, never forwarded to the client; known fields still use canonical shared validators. Regression checks prove malformed known fields are rejected and stored data is untouched.
- Security fixed checkpoint: user approved continuation with `go-ahead` on 2026-10-14.
- Final testing: `NODE_ENV=test bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts`: exit 0, 201 pass / 0 fail, 500 assertions. Runner exited and preload cleanup completed; DB/Redis slot released.
- Shared contract: `bun test src/purchase/po/po.schema.test.ts --test-name-pattern 'AMENDED timeline audit'`: exit 0, 4 pass / 0 fail, including rejection of unknown keys in the canonical response schema.
- Conventions and typecheck evidence above remains valid for unchanged implementation after the security checkpoint.
- Independent code review: read-only reviewer `/root/review_legacy_audit_fix` under requesting-code-review returned APPROVED with no findings. Approval covers the current three-file working-tree code/test diff against `fa68a0d9`.
- Backend quality fixed checkpoint: user approved commit, merge to main, push, and restart API with `continue` on 2026-10-14. Production verification pending; no production data rewrite is required.

K6: skipped — not requested.

## Independent reviewer response

Verdict: APPROVED

Ringkasan: No code findings. The private persistence schema strips migration metadata while preserving canonical field validation, nested strictness, and the unchanged strict shared contract. The tests exercise both mapper behavior and the HTTP detail endpoint, including stored audit preservation.

Findings: None.

Coverage: Uncommitted three-file diff against `fa68a0d98dbc4bcfc3041d12e83c5f30ce35b8e9`: `po.service.ts`, `po.service.test.ts`, and `po.routes.test.ts`; verification report; canonical AMENDED schema and existing shared tests; relevant detail mapping, controller/route references, authentication fixture, and cleanup context. Checked metadata exclusion, ETA/financial field preservation, malformed-core rejection, persistence immutability, type safety, and unintended changes.

Limitations: Read-only review; no tests or gates run. Completed 201/201 API and 4/4 shared results were supplied by the coordinator; the inspected verification report still marked final suites/review pending. Approval covers the inspected working-tree changes only.

Coordinator note: final test results and slot release were added to this report before receipt of the final review response, after the reviewer's initial inspection. Only verification documentation changed during review; source/tests did not change.
