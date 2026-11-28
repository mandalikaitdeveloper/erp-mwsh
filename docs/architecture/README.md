# Architecture Decisions

One short record per decision that shapes more than one module. A record has: context,
decision, consequences, and revisit triggers. Skills hold the "how"; these records hold the
"why". Open decisions stay in `AGENTS.md` → Open decisions until the user decides them.

The first three records describe the stack that existed when this flow was adopted
(2026-10-19). They record the code as it is, not a new choice.

| Record | Status | Decision |
|---|---|---|
| [0001 Stack and repo shape](0001-stack.md) | Accepted (recorded 2026-10-19) | Hono + Prisma API and TanStack Start web app in one Bun + Turborepo monorepo; the wire contract is `@erp/shared` |
| [0002 Local services](0002-local-services.md) | Accepted (recorded 2026-10-19) | Host Postgres and Redis, a separate BullMQ worker process, S3-compatible object storage; CI uses service containers |
| [0003 Background jobs](0003-jobs.md) | Accepted (recorded 2026-10-19) | Redis + BullMQ; queue names in one registry; Redis locks for long runs |
| [0004 Brand per deployment](0004-brand-per-deployment.md) | Accepted (2026-10-23) | The web app reads the brand name and initial from build-time `VITE_BRAND_*` through `src/lib/brand.ts`; neutral `ERP` fallback |
| [0005 Dependency direction and injection](0005-dependency-direction.md) | Accepted (2026-11-05) | Functional services take `db: Prisma.TransactionClient = prisma`; no repository ports, use-case classes, or DI container; R011 checks `tx` in `$transaction` callbacks |
| [0006 ERP as OpenID Connect provider](0006-erp-oidc-provider.md) | Accepted (2026-11-16) | ERP issues ES256 ID tokens to satellite apps (authorization code + PKCE, confidential clients) with a small provider on `jose`; authorize step on the ERP web page; back-channel logout by BullMQ |
| [0007 Act-as session token](0007-act-as-session-token.md) | Accepted (2026-11-17) | An act-as session has its own access token with the target as `sub` and the actor in an `act` claim; `authenticate` checks a Redis session key and the eligibility in Postgres on every request |
| [0008 Scoped permission keys](0008-scoped-permission-keys.md) | Accepted (2026-11-20) | A scoped key `<static read key>:<record slug>` in `Role.permissions` grants one record; first use `warehouse:read:<slug>`; the record cannot be deleted while a Role holds its key |
| [0009 In-transit stock in a system Warehouse](0009-in-transit-warehouse.md) | Accepted (2026-11-22) | A warehouse transfer keeps stock in transit in one system Warehouse with the stock role `IN_TRANSIT` and an empty type; the Forecast and the stock screens read it as a location |
| [0010 Durable session revocation](0010-durable-session-revocation.md) | Accepted (2026-11-24) | Postgres is the only authority for access-token revocation (`accounts.sessions_revoked_at`, live refresh family); a one-minute reconciler ends SSO sessions from that state; the code exchange takes `RBAC_GRANT` shared |
| [0011 Parallel API tests](0011-parallel-api-tests.md) | Accepted (2026-11-24) | `bun run --cwd apps/api test` clones the `.env.test` database per `--parallel` worker, uses a test Redis on 6380 with one index per worker, 4 workers by default on Bun 1.4.5, and keeps `test:serial` |
| [0012 Data retention](0012-data-retention.md) | Accepted (2026-11-24) | One table of retention windows: activity log 365 days rolling (no wipe), SSO sessions end on ERP expiry, resolved sheet sync failures 30 days; daily batched repeatable jobs; a bootstrap removes a legacy repeatable entry by name |
| [0013 List window (end row)](0013-list-offset-window.md) | Accepted (2026-11-25) | Every list query rejects an end row `page × take` above 10,000 through one `withListWindow` helper in `@erp/shared`; a gate test checks every `Query*` schema; the web caps the page count and the infinite next page at the window |
| [0014 Large-data benchmark harness](0014-large-data-benchmark.md) | Accepted (2026-11-25) | A manual `bench:large` script loads deterministic skewed fixtures (1M, then 5M rows) into a local `_test` database with a shared-VPS PostgreSQL profile, sends four flows through `app.request` at concurrency 1/10/25, and writes a baseline report to `docs/benchmarks/` |
| [0015 Mutation outcome states](0015-mutation-outcome-states.md) | Accepted (2026-11-25) | A write ends in confirmed success, confirmed failure, or uncertain; an opt-in `apiFetch` flag types a lost answer; a shared key and outcome layer resends the same key and payload; the refresh after a commit never changes its outcome |
| [0016 Rounding primitives guard](0016-rounding-primitives-guard.md) | Accepted (2026-11-26) | D07 allows float rounding only for percentages, ratios, and whole-unit FG counts of approved planning formulas; ts-morph rule R013 fails a `Math.*` rounding or a `Number#toFixed` in purchase code, with a reviewed allowlist |
| [0017 Rounding guard widening](0017-rounding-guard-widening.md) | Accepted (2026-11-26) | R013 covers every application module except `forecast/` and `prodev/`; chunk helper in `src/lib/`, year-month helpers in `@erp/shared` period-month; one setup error when `Prisma.Decimal` does not resolve. Supersedes ADR 0016 Decision 3 |
| [0018 Agent plan gate check and OpenCode agent override](0018-agent-plan-gate-check.md) | Accepted (2026-11-26) | `bun run check:plan-gate` fails a branch that changes a path outside the planning paths before a plan is approved; a tracked `.opencode/agent/code.md` carries the Plan gate into OpenCode; no hook (flow §8.2) |
| [0019 Golden fixtures for critical calculations](0019-golden-fixtures.md) | Accepted (2026-11-26) | Hand-computed JSON cases in `apps/api/src/test/golden/` with BR IDs and approval fields; a pure `resolveModelSafetyStock` helper; an arch test for the shape and `check:golden` for changed cases and the `golden-fixture-approved` label (rule T13) |
| [0020 Large-data benchmark, phase 2](0020-large-data-benchmark-phase-2.md) | Proposed (2026-11-28) | Extends ADR 0014: `fg_issuances` fixture, FG detail, issuance report, FG issuance import, and outlet JSON flows; an owned temp outlet storage; pass/fail thresholds at 1M, c=10; an `http` transport and a CPU profile recipe for the FG stock investigation |
| Organization or tenant isolation | **Open** | See `AGENTS.md` → Open decisions. Input: `docs/product-context.md` |
