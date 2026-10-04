# FG branch local CI verification

Verified 2026-10-04 before opening the pull request to `main`.
Application revision: `0cedcd2a06984f039b0856bedfca5dd20d0b1085`.
Base: `origin/main` at `aa2abef0dbe4c0505dccb305b25ce5add30d8191`.
Seven application commits; no divergence from the fetched base.

## Results

| Gate | Result |
| --- | --- |
| Bun 1.3.14 frozen install | PASS |
| Workflow contract / strict documentation parity | PASS, no errors |
| Root script tests / script typecheck | PASS, 75 tests |
| Uncached serial Turbo SOP gate | PASS, 4 tasks, zero cache hits |
| Shared contracts | PASS, 402 tests |
| Backend conventions / architecture / typecheck | PASS, architecture 21 tests |
| Frontend conventions / architecture / typecheck / logic | PASS, logic 802 tests |
| Full backend suite, real local test DB and Redis | PASS, 2,448 tests, zero failures |
| Migration deploy and migration contracts/query plans | PASS, 79 tests, 3 existing skips, zero failures |
| Full frontend UI suite, two workers | PASS, 739 tests across 108 files |
| Uncached serial API and web builds | PASS, 2 tasks, zero cache hits |
| Whole-PR CLI security review | PASS, 54 application-range files, 2 scopes |
| Independent whole-range backend and frontend reviews | PASS, no blocking findings |

Backend integration used the existing `.env.test`: `flamboyan_test` and
Redis DB 1, distinct from the development database and Redis DB 0.
Migration verification used a disposable native PostgreSQL 18 cluster on
`127.0.0.1:55439`, database `purchase_hardening_test`, user `purchase_test`,
matching the workflow's allowed fixture endpoint. All 71 migrations applied.
The owned temporary server was stopped after tests. GitHub CI uses PostgreSQL
16; remote results are separate from this local evidence.

The three pre-existing skips concern selective open-lines scans, combined
open-lines search/scope behavior, and open-by-RM planner access. They remain
skipped; this report does not claim coverage for those cases.

## Earlier attempts and limits

Concurrent heavy jobs caused architecture timeouts and one UI test failure.
After stopping only owned jobs, the isolated naming scan passed (3 tests),
then the complete serial SOP, backend, UI and build runs passed without source
changes. An interrupted build is excluded from PASS evidence.

Sandbox install, Redis access and PostgreSQL shared-memory attempts were
blocked by the sandbox; authorized host reruns supplied the results above.
An initial `NODE_ENV=test bunx prisma migrate deploy` loaded the development
`.env`; its log confirms no pending migrations and no migrations applied.
The repository's `test:setup` then failed because its hardcoded `Flamboyan`
role differs from the local test role. Migration verification instead used
the disposable CI fixture with an explicit child-process environment; no
ignored environment file, existing database role, or guard was changed.

Browser verification remains excluded by the user's earlier explicit choice.
Push hooks and GitHub Actions are subsequent delivery checks, not implied by
these local results.
