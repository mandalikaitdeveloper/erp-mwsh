# FG continuation whole-branch review

Scope: apps/api and apps/web changes from main 3ca8eab3 through feature/master-fg-full e4d43f70 plus the continuation fixes.

Skills: backend-security-review, backend-code-review, backend-testing, backend-type-safety, frontend-security-review, frontend-code-review, frontend-testing, frontend-type-safety, requesting-code-review, verification-before-completion.

Findings: Independent whole-range reviewers found no blocking backend security/functional issue. Frontend review identified hidden recipe-array validation errors and missing manual recipe rows in pairing-only Review. Pairing Review also hardcoded pcs instead of the actual FG unit. Earlier continuation reproduced unintended native submission on Next. PO audit test timestamp-only sorting had undefined ties; PostgreSQL timestamps are not frozen by Bun's test clock. CI's lock trusted-dependency metadata omitted esbuild already declared by the manifest.

Remediation: Next cancels native click activation before validation. Recipe shows direct/root array errors; Review uses actual recipe items and FG unit. Focused real RHF/shared-resolver regressions protect duplicate existing/new materials, empty recipe, pairing-only rows/quantities/unit and plain-product Review. PO test adds ID ordering without changing assertions. One esbuild lock-metadata entry restores frozen installation without dependency-version changes.

Re-review: Independent backend reviewer inspected Builder route/controller/service, FG CRUD, group CAS/history, RM/supplier helpers, migration, canonical shared contracts and rollback/permission/BOM/master tests. Writes remain transactional; permissions precede writes; masking and parameterized locks remain explicit. Frontend reviewer inspected Builder components/state/contracts, Create/Update grouping, stale-version refresh, index/bulk gates, routing/cache and the remediation diff. No client secret, token persistence, open redirect, XSS, unsafe production cast or new layer violation was found. Focused frontend re-review closed both P2 findings; RED 4 failures/1 pass became GREEN 5/5, related regressions 14/14. Root inspected actual diffs and browser evidence: desktop/light and mobile/dark show duplicate alert, pairing-only manual rows and selected UOM; 17 API responses, no application mutation or browser errors.

Status: PASS

Delivery test follow-up: Independent frontend re-review inspected the PO
candidates test lifecycle correction. It now waits for real QueryCache error
and success events plus batched observer delivery, retains default RTL timing,
and verifies retry succeeds with fetch count 1 to 2. Per-test clients are
stable and cleared after unmount. Focused tests pass 5/5; no production or
security behavior changed. Complete-suite evidence is tracked in the UIT report.

Limitations: This is source/security review, not deployment approval. FG/RM post-commit Sheet enqueue promises follow existing CRUD behavior and do not catch every queue rejection; Sheet/Redis outage behavior was not exercised. This nonblocking reliability follow-up is separate from the lock/Builder fixes. Latest consolidated toolbar additional UIT remains skipped by user decision. Local regression/gate/build and remote CI evidence are recorded in docs/testing/fg-builder-uit.md and PR #59.
