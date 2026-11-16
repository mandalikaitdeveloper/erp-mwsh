# Plan: ERP SSO provider for DRP

Date: 2026-11-16 · Branch: `feature/erp-sso-provider` (flow §2.0) · Tier: Full
Modules: [sso](../modules/sso/README.md) (new), integration-client (extended), auth and user (enqueue hooks)
Decision record: [0006 ERP as OpenID Connect provider](../architecture/0006-erp-oidc-provider.md)

## Change brief

ERP becomes an OpenID Connect provider for satellite apps; DRP is the first
([README → Scope](../modules/sso/README.md#scope)). A satellite server sends the user to the ERP
page `/me/sso/authorize`. The page reuses the ERP session and calls a self-service route, and the
satellite server exchanges the code for an `ES256` ID token at `/api/oidc/token`
([flow.md](../modules/sso/flow.md#login-to-a-satellite-app)). Access is one static permission key
per app (`sso:drp:access`); an `is_system` Jabatan passes it. An integration client gets an SSO
part and its own SSO secret ([data.md](../modules/sso/data.md)). ERP logout, refresh revocation,
suspend, role change, and password reset end the satellite sessions through back-channel logout
jobs ([flow.md → Jobs](../modules/sso/flow.md#jobs-and-cross-module-calls)).

Non-goals: SSO for the QC app; access tokens for the ERP API; any change to the Integration API
auth (BR10); OAuth client credentials or mTLS; RBAC inside DRP; MFA.

Design delta after the DESIGN approval (r2 at `3c9963f2`): the authorize page moved from
`/sso/authorize` to `/me/sso/authorize`, and the frontend feature folder to
`apps/web/src/features/me/sso/`, so that the folder matches the backend module path for
`check:parity --strict` (L135). The PLAN review covers this delta.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). Solo mode:
one developer holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-16); self-review row copied into the ledger | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T23–T25 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green. Records: module docs `implemented`, PRD row, Postman, product terms, DRP integration guide | BE, FE (Mikael Aditya N); after T25: QA |
| BE | Mikael Aditya N | T7–T16 | `be` tasks in the ledger, affected tests and API type check green, security checklist self-review, track merged into `feature/erp-sso-provider` | ARC (records) |
| FE | Mikael Aditya N | T17–T22 | `fe` tasks in the ledger, logic and UI tests and web type check green, security checklist self-review, track merged | ARC (records) |
| QA | Mikael Aditya N | T26–T29 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/sso/README.md`, `docs/modules/sso/ui.md` (Screen flow, Elements) | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`8054d387`, done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, rejecting rules have a negative AC, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note: commit `0d42968f`, next ARC (Mikael Aditya N) | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_sso_provider/migration.sql` (CHECK of N4), `packages/shared/src/me/sso/sso.schema.ts`, `packages/shared/src/me/sso/sso.schema.test.ts`, `packages/shared/src/integration/client/client.schema.ts`, `packages/shared/src/integration/client/client.schema.test.ts`, `packages/shared/src/enums.ts` (`SSO_LOGOUT_STATUS`), `packages/shared/src/rbac/permissions.ts` (`sso:drp:access`), `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permission-levels.test.ts`, `packages/shared/src/rbac/permission-dependencies.test.ts`, `packages/shared/src/rbac/permissions.test.ts` (each compares the whole registry with its map: add the `sso:drp:access` row, level "Lihat", no prerequisite) | `backend-database`, `backend-module`, `backend-auth` | D01, D11, H01, H06, S01, H07 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit → `migrate dev --create-only --name sso_provider` by the main session → SQL reviewed (no unintended `DROP`; CHECK added by hand). Then from `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `cd packages/shared && bun test src/me/sso src/integration/client src/rbac` (fails first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint has a consumer; every BR and AC maps to a Verification (table N6) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in `Execution Context`; next BE and FE (Mikael Aditya N) | T4, T5 |
| T7 | be | BE | auth | `apps/api/package.json` (`jose`), `bun.lock`, `apps/api/src/config/env.ts` (`OIDC_ISSUER`, `OIDC_AUTHORIZE_URL`, `OIDC_SIGNING_KEYS`), `apps/api/.env.example`, `apps/api/src/lib/oidc-signing.ts`, `apps/api/src/test/lib/oidc-signing.test.ts` | `backend-auth`, `backend-dev-flow` (references `bootstrap.md`, `dependencies.md`), `backend-testing` | A08, S03, S04, S08, C01 | `bun run --cwd apps/api test src/test/lib/oidc-signing.test.ts` (fails first: sign, verify with the public JWKS, `kid`, refuse a private key in the public set, refuse a non-EC key at start); `bun audit` | T6 |
| T8 | be | BE | auth | `apps/api/src/lib/paseto.ts` (`fid` access claim), `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/middleware/auth.ts`, `apps/api/src/types/index.ts`, `apps/api/src/test/auth/` | `backend-auth`, `backend-testing` | S01, S03 | `bun run --cwd apps/api test src/test/auth/` (fails first: login and refresh tokens carry the family of their refresh token) | T6 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/integration-client/integration-client.{schema,service,controller,route}.ts`, `apps/api/src/lib/integration-key.ts` (SSO secret format, see N2), `apps/api/src/test/integration-client/`, `apps/api/src/test/lib/integration-key.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S02, D14, H06, S11 | `bun run --cwd apps/api test src/test/integration-client/ src/test/lib/integration-key.test.ts` (fails first: 401, 403, 422 per AC9b, 409 third secret with a parallel race, secret shown once and stored as hash, detail is additive) | T7 |
| T10 | be | BE | service | `apps/api/src/modules/application/me/sso/sso.{schema,service}.ts`, `apps/api/src/test/me/sso/sso.service.test.ts` | `backend-module`, `backend-auth`, `backend-testing` | S01, S05, S02, D14, S09 | `bun run --cwd apps/api test src/test/me/sso/sso.service.test.ts` (fails first: AC1–AC4, AC8–AC11b, AC16, AC20, AB1, AB3, AB5, AB6; account status and key read from the DB, not the token) | T7, T8, T9 |
| T11 | be | BE | endpoint | `apps/api/src/modules/application/me/sso/sso.{controller,route}.ts`, `apps/api/src/modules/application/me/me.route.ts`, `apps/api/src/test/me/sso/sso.route.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S05, S15, H01, R009 | `bun run --cwd apps/api test src/test/me/sso/` (fails first: 401 without a token, own-row scope, 422/403/503 envelopes, per-account rate limit 429) | T10 |
| T12 | be | BE | endpoint | `apps/api/src/modules/oidc/` (discovery, JWKS, token: `*.{schema,service,controller,route}.ts`), `apps/api/src/app.ts` (mount `/api/oidc`), `apps/api/src/test/oidc/` | `backend-module`, `backend-auth`, `backend-security-review`, `backend-testing` | S01, S03, S11, S15, D14, H01 | `bun run --cwd apps/api test src/test/oidc/` (fails first: AC5, AC6, AC7, AC12, AC19, AB2, AB4, AB7, AB8; client auth before `GETDEL`; OAuth error format with `Cache-Control: no-store`; parallel code exchange gives one token; discovery lists `backchannel_logout_session_supported`; 429 with `Retry-After` after the per-client limit; repeated failed client auth from one IP reaches 429 while a valid client from the same IP is still served, as in the Integration API limiter) | T10 |
| T13 | be | BE | jobs | `apps/api/src/config/queue.ts` (3 queues), `apps/api/src/queues/sso-session.queue.ts` (producer), `apps/api/src/modules/oidc/queue/` (processors: end sessions, deliver logout, cleanup), `apps/api/src/worker.ts`, `apps/api/src/test/oidc/queue/` | `backend-jobs`, `backend-testing` | J01, J02, J03, D14 | `bun run --cwd apps/api test src/test/oidc/queue/` (fails first: AC17, AC17b, AC18, AB9 logout token signed and verifiable; retry then `FAILED`; delivery never follows a redirect; second end is a no-op; cleanup removes rows ended more than 30 days ago) | T12 |
| T14 | be | BE | auth | `apps/api/src/modules/auth/auth.service.ts` (logout, reuse detection), `apps/api/src/modules/application/user/user.service.ts` (`revokeAllTokens` callers), `apps/api/src/test/auth/`, `apps/api/src/test/user/`, `apps/api/src/test/oidc/revocation-call-sites.test.ts` | `backend-auth`, `backend-jobs`, `backend-testing` | A08, J02, S11 | `bun run --cwd apps/api test src/test/auth/ src/test/user/ src/test/oidc/revocation-call-sites.test.ts` (fails first: AC17c; each refresh revocation enqueues after commit; a failed enqueue does not fail the request; the call-site test lists every `refreshToken.updateMany` with `revoked_at` in `apps/api/src`, N5) | T13 |
| T15 | be | BE | self-review | – | `backend-security-review` | – | Ledger row `self-review BE`: security checklist and evidence file `docs/reviews/2026-11-16-erp-sso-provider-be-security.md` | T7, T8, T9, T10, T11, T12, T13, T14 |
| T16 | be | BE | hand-off | – | none (hand-off) | – | Track head SHA; next ARC | T15 |
| T17 | fe | FE | api-client | `apps/web/src/features/me/sso/{sso.service,sso.queries,use.sso}.ts`, `apps/web/src/features/integration-client/{integration-client.service,integration-client.queries,use.integration-client}.ts`, `apps/web/src/test/me/sso/`, `apps/web/src/test/integration-client/` | `frontend-api-client`, `frontend-testing` | FA02, FD02, FT09, FQ01 | `bun run --cwd apps/web test:logic -- src/test/me/sso src/test/integration-client` (fails first: exact `apiFetch` call list; no retry on the authorize mutation; error mapping per code) | T6 |
| T18 | fe | FE | route, ui | `apps/web/src/app/(application)/me/sso/authorize.tsx`, `apps/web/src/features/me/sso/components/sso-authorize-page.tsx`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/me/sso/sso-authorize-page.test.tsx` | `frontend-route`, `frontend-design`, `frontend-ui`, `frontend-testing` | FS04, FS11, FD07, DS-M01, DS-W04 | `bun run --cwd apps/web test:ui -- src/test/me/sso` (fails first: busy state, navigate to `redirect_to`, the three message states of ui.md, no navigation on error); login `next` round trip keeps the query (AC15) | T17 |
| T19 | fe | FE | ui | `apps/web/src/components/layout/sidebar.tsx`, `apps/web/src/components/layout/sidebar-nav.tsx`, `apps/web/src/features/me/sso/components/sso-app-group.tsx`, `apps/web/src/test/layout/sso-app-group.test.tsx` | `frontend-ui`, `frontend-testing` | DS-N01, FU04, FU05 | `bun run --cwd apps/web test:ui -- src/test/layout/sso-app-group.test.tsx` (fails first: hidden when empty, loading, or error; opens `sso_launch_url` in a new tab with `noopener`) | T17 |
| T20 | fe | FE | form, ui | `apps/web/src/features/integration-client/components/{sso-section,sso-settings-dialog,sso-secret-create-dialog}.tsx`, `integration-client-detail.tsx`, `integration-client-form.schema.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/integration-client/`, `apps/web/src/test/rbac/permission-scopes.test.ts` | `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FF01, FF06, FF08, FS01, DS-F04, DS-B01 | `bun run --cwd apps/web test:ui -- src/test/integration-client` and `test:logic -- src/test/rbac src/test/integration-client` (fails first: 422 mapped to fields, 409 root message, secret shown once, controls hidden without `system:integration:manage`); `bun run check:parity` | T17 |
| T21 | fe | FE | self-review | – | `frontend-security-review` | – | Ledger row `self-review FE`; evidence file `docs/reviews/2026-11-16-erp-sso-provider-fe-security.md` (redirect only to `redirect_to` from the API, no token in URL or storage) | T17–T20 |
| T22 | fe | FE | hand-off | – | none (hand-off) | – | Track head SHA; next ARC | T21 |
| T23 | docs | ARC | docs | `docs/modules/sso/` (status `implemented`), `docs/modules/README.md`, `docs/prd/README.md`, `docs/architecture/0006-erp-oidc-provider.md` (Accepted), `docs/architecture/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/product-context.md` (DRP, satellite app, SSO; Q15) | `module-documentation` | – | `bun run --cwd apps/api postman:validate`; docs and code agree (route list against `api.md`) | T16, T22 |
| T24 | docs | ARC | docs | `docs/integration/sso.md` (DRP integration guide: discovery URL, `openid-client` v6 example in TypeScript, logout endpoint contract, claims) | `module-documentation` | – | Each endpoint, claim, and parameter in the guide matches `docs/modules/sso/api.md` | T23 |
| T25 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit SHA; next QA | T24 |
| T26 | qa | QA | black box | `docs/qa/2026-11-16-erp-sso-provider.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC (AC1–AC22, AC9b, AC11b, AC17b, AC17c) with negative and permission cases; every row PASS | T25 |
| T27 | qa | QA | white box | `docs/qa/2026-11-16-erp-sso-provider.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR (BR1–BR17) with `path:line` and its test; AB1–AB10 each with a test; security evidence files PASS; CODE branch review `APPROVED` | T25 |
| T28 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T26, T27 |
| T29 | qa | QA | hand-off | `docs/qa/2026-11-16-erp-sso-provider.md` → Sign-off | none (hand-off) | – | QA sign-off (solo: the user signs the black box part at the end stop), then `branch-finish` | T28 |

T4 is the contract lock: one task and one commit for the migration, the enum, the shared schemas,
and the permission key (L111).

Notes (only decisions a skill template cannot show):
- N1: Authorization code: random 32 bytes base64url; Redis key `oidc:code:<sha256(code)>`, TTL
  60 s, JSON payload of flow.md; read with `GETDEL` only after client authentication.
- N2: SSO secret format `erpsso_<prefix>_<secret>` (prefix 8 chars, secret 32 bytes base64url),
  SHA-256 hash; reuse the generator and hash helpers of `apps/api/src/lib/integration-key.ts`
  with a second pattern. `parseIntegrationKey` must keep refusing an SSO secret (BR10).
- N3: Redirect URI rule: exact string match against the registered list; registration accepts only
  `https://` URIs without a fragment, and `http://localhost` only when `NODE_ENV` is not
  production.
- N4: Migration CHECK on `integration_clients`: `NOT sso_enabled OR (sso_access_permission IS NOT
  NULL AND cardinality(sso_redirect_uris) > 0)`.
- N5: The revocation call-site test scans `apps/api/src` for `refreshToken.updateMany` writes of
  `revoked_at` and fails when a call site has no enqueue of the end-session job (flow.md, review r1 F1).
- N6: BR and AC to task: BR1–BR7, BR11, BR12, BR16, BR17 → T10, T11, T18; BR4, BR5, BR9, BR15 →
  T12; BR8 → T10; BR10 → T9 (N2) and the existing `src/test/integration/` suite; BR13, BR14 →
  T13, T14; AC9b → T9, T20; AC16 → T10, T19; AC13 → existing tests in `backend-verify`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` (Main executor) | `feature/erp-sso-provider` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/me/sso/`, `packages/shared/src/integration/client/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts` (no route) | `apps/web/`, `apps/api/src/` |
| be | `claude:sonnet` (Main executor, solo: contract + be) | `feature/erp-sso-provider-be` | `apps/api/src/modules/application/me/sso/`, `me.route.ts`, `apps/api/src/modules/application/integration-client/`, `apps/api/src/modules/oidc/`, `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/modules/application/user/user.service.ts`, `apps/api/src/modules/application/me/me.service.ts` and `apps/api/src/modules/application/rbac/account/account.service.ts` (one enqueue each after their refresh revocation, N5; added 2026-11-16 from be security F7), `apps/api/src/lib/oidc-code.ts`, `apps/api/src/lib/oauth.response.ts`, `apps/api/src/lib/rate-counter.ts` (F4), `apps/api/src/lib/account-session-lock.ts` (CODE be r1, D14), `apps/api/src/lib/oidc-signing.ts`, `apps/api/src/lib/integration-key.ts`, `apps/api/src/lib/paseto.ts`, `apps/api/src/middleware/auth.ts`, `apps/api/src/types/index.ts`, `apps/api/src/config/env.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/queues/sso-session.queue.ts`, `apps/api/src/worker.ts`, `apps/api/src/app.ts`, `apps/api/.env.example`, `apps/api/package.json`, `bun.lock`, `apps/api/src/test/{lib,auth,user,integration-client,me/sso,oidc}/`; after the lock, the contract files | `apps/web/`, `docs/` |
| fe | `claude:sonnet` | `feature/erp-sso-provider-fe` | `apps/web/src/features/me/sso/`, `apps/web/src/app/(application)/me/sso/`, `apps/web/src/features/integration-client/`, `apps/web/src/components/layout/sidebar.tsx`, `sidebar-nav.tsx`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/{me/sso,integration-client,layout,rbac}/` | `apps/api/`, `packages/`, `docs/` |
| docs | orchestrator (`claude:opus`, ARC) | `feature/erp-sso-provider`, after the tracks merge | `docs/modules/sso/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/architecture/`, `docs/product-context.md`, `docs/integration/sso.md`, the Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session (QA, read-only on code) | `feature/erp-sso-provider`, after the records commit | `docs/qa/2026-11-16-erp-sso-provider.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

`apps/api/package.json` and `bun.lock` (§6.3) are written only by `be` (T7). The `fe` track adds
no dependency.

## Rollout

The user owns the server deploy. Constraints only:

- Set `OIDC_ISSUER`, `OIDC_AUTHORIZE_URL`, and `OIDC_SIGNING_KEYS` (an EC P-256 private JWK set with
  `kid`) before the API and the worker start; the API refuses to start without them.
- Key rotation: add the new key first in the set, deploy, wait at least 5 minutes (ID token
  lifetime), then remove the old key.
- Register DRP as an integration client, turn on SSO, create the SSO secret, and give the Jabatan
  the key `sso:drp:access`.
- Set `OIDC_BACKCHANNEL_ALLOWED_HOSTS` to the internal host names of the satellite logout endpoints (for example the DRP host). An empty list allows only public addresses (S21 exception).
- `/api/oidc/token` failed-authentication limiter keys on the socket address. Behind a reverse proxy, key it on the trusted forwarded address when the topology is known (be security F5, accepted low risk until then).
- Integration API (Q5): add a network boundary (IP allowlist at the reverse proxy or a private
  network) when the production topology is known (spec 2026-10-15 D5). No code change here.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-16)
- Transport: `orca`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract; solo: also `be`): `claude:sonnet`
- Parallel executors: `be = claude:sonnet (Main executor); fe = claude:sonnet`
- Code reviewer: `codex:gpt-6-luna`, effort `medium`
- Review cap: `5` (Full)
- Cost cap per Claude worker: USD 25 (guidance under `orca`; roster line 7b applies to `cli` only)
- Finish: `stop before push`
- GitHub tracking: `yes` (user, start bundle 2026-11-16)
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-16-erp-sso-provider.md` (black box AC1–AC22 with AC9b, AC11b, AC17b, AC17c; white box BR1–BR17)
- Contract SHA: `5f1600eb` (T4; `feature/erp-sso-provider` fast-forwarded)
- Fork SHA (track worktrees start here): `5f1600eb`
- Base commit: `3e4e2473` (Orca run `run_11ad9d67116d`)
- Environment per track (O3, 2026-11-16):

  | Track | Worktree / branch | Dev database | Test database | `REDIS_DB` dev / test | Command scope |
  |---|---|---|---|---|---|
  | contract, then be | `/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-sso-be` / `feature/erp-sso-provider-be` | `flamboyan_sso_be` | `flamboyan_sso_be_test` | 6 / 7 | Prisma CLI, `bun test` of `apps/api` and `packages/shared` |
  | fe | `/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-sso-fe` / `feature/erp-sso-provider-fe`, created from the contract SHA | none | none | none | Vitest only |

  T4 runs in the be worktree. The orchestrator then fast-forwards `feature/erp-sso-provider` to the
  contract SHA (`git merge --ff-only`), so the contract SHA lives on the plan branch before the fork.

## GitHub

- Milestone: #22
- Issues: contract #334, be #335, fe #336, docs #337, qa #338
- Branch cleanup: ask after merge (repo setting `delete_branch_on_merge` is off, `POLICY.md`)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| launch | – | codex:gpt-6-luna (Codex 0.169.0) | – | reviewer probe `codex exec -s read-only` | 0 | write and `git log --output` refused, no file left (2026-11-16) |
| review-DESIGN | r1 | codex:gpt-6-luna high | 57bb9ef1 | `codex exec -s read-only` | REVISE · 57bb9ef1 · 4 medium | `docs/reviews/2026-11-16-erp-sso-provider-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6-luna high | 57bb9ef1 → 3c9963f2 | `codex exec -s read-only` (delta) | APPROVED · 3c9963f2 · 0 | `docs/reviews/2026-11-16-erp-sso-provider-design-r2.md` |
| self-review SA | – | claude:claude-opus-5-5 | 8054d387 | discovery DoR checklist | pass | every BR has an AC; rejecting rules have negative ACs (AC2, AC3, AC4, AC9, AC12, AC20); 13/13 coverage Clear |
| self-review ARC | – | claude:claude-opus-5-5 | plan commit | `feature-plan` checklist | pass | every task has Owner, REQUIRED SKILL, Rules, Verification; groups end with self-review and hand-off; contract first, every `fe` task after T6; §6.3 files have one owner (`app.ts`, `worker.ts`, `config/`, `lib/`, `package.json`, `bun.lock`: be; `routeTree.gen.ts`, `permission-scopes.ts`, sidebar: fe); BR/AC map in N6; every endpoint has a consumer (ui.md, external DRP) |
| review-PLAN | r1 | codex:gpt-6-luna high | 1885f758 | `codex exec -s read-only` | REVISE · 1885f758 · 3 medium, 1 low | `docs/reviews/2026-11-16-erp-sso-provider-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna high | 1885f758 → 1c80c8dc | `codex exec -s read-only` (delta) | APPROVED · 1c80c8dc · 0 | `docs/reviews/2026-11-16-erp-sso-provider-plan-r2.md` |
| launch | – | claude:sonnet (Claude 2.1.311, Orca 1.4.259) | 3e4e2473 | worker probe in `/tmp/erp-sso-provider/probe-wt` (throwaway `chore/sso-worker-probe`) | succeeded | two commits e5f7fdd0, ad9ae7fb verified; bun, git, pg_isready, redis-cli exit 0; worktree and branch removed |
| launch | T4 phase A | claude:sonnet (orca) | 2fe0bd40 | dispatch ctx_c28ba81272da, fix ctx_83416e250437 (format noise undone, `@@index([client_id])` per D02) | succeeded | schema diff 57 insertions, 0 deletions |
| task | T4 migration create | claude:claude-opus-5-5 (orchestrator) | 2fe0bd40 | `env DATABASE_URL=<flamboyan_sso_be> bunx prisma migrate dev --create-only --name sso_provider` | 0 | `20261116043337_sso_provider`, additive only |
| task | T4 | claude:sonnet (orca, ctx_1507717297b8) | 2fe0bd40 → 5f1600eb | phase B + contract; caller fix of 4 files approved (option C, flow §6.2 step 4) | succeeded | migrate dev+test; `test:migration` 255 pass; shared gate 1344 pass; `check:parity` 0; turbo typecheck api+web 0; api integration-client 27 pass; web logic 46, ui 16 pass. Orchestrator rerun: shared gate exit 0; checksum 103e1bd9… equal in file, dev, test db. Expected red for T20: `apps/web/src/test/rbac/permission-scopes.test.ts` |
| hand-off | T6 | claude:claude-opus-5-5 (ARC) | 5f1600eb | contract SHA recorded; next BE, FE (Mikael Aditya N) | done | worker note: piped one gate run once, then reran unpiped (candidate lesson) |
| launch | T7–T15 | claude:sonnet (orca, ctx_406107cecf16) | 5f1600eb | worker-start, worktree ERP-FLAMBOYAN-sso-be | running | spec /tmp/erp-sso-provider/be-track.spec |
| launch | T17–T21 | claude:sonnet (orca, ctx_e334e8a5dc79) | 5f1600eb | worker-start, worktree ERP-FLAMBOYAN-sso-fe | running | spec /tmp/erp-sso-provider/fe-track.spec |
| task | T17–T21 | claude:sonnet (orca, ctx_e334e8a5dc79 → ctx_6af3ee8f2b87) | 5f1600eb → 07d4b8ad | fe tasks + security checkpoint + continuation (2 low fixed) | succeeded | gate 337 files / 2696 tests, test:ui 100, verify-greps, check:parity 0; orchestrator rerun test:ui me/sso 8/8 exit 0; tests checked: no placeholder assertions |
| security | fe | claude:sonnet | 07d4b8ad | frontend-security-review | PASS · 0 open | `docs/reviews/2026-11-16-erp-sso-provider-fe-security.md` (fix 7fe2e045) |
| review-CODE-fe | r1 | codex:gpt-6-luna medium | 07d4b8ad | 4 slices `codex exec -s read-only` | REVISE · 07d4b8ad · 1 medium | `docs/reviews/2026-11-16-erp-sso-provider-code-fe-r1.md` |
| task | fix w3-F1 | claude:sonnet (orca, ctx_fa54710274f9) | 07d4b8ad → 39e2b739 | AC15 test through LoginForm | succeeded | RED with check removed (3 fail) and query stripped; GREEN test:ui me/sso 12, gate 2695 |
| review-CODE-fe | r2 | codex:gpt-6-luna medium | 07d4b8ad → 39e2b739 | `codex exec -s read-only` (delta) | APPROVED · 39e2b739 · 0 | `docs/reviews/2026-11-16-erp-sso-provider-code-fe-r2.md` |
| security | be | claude:sonnet (orca, ctx_406107cecf16) | 5f1600eb → 5a68bec9 | backend-security-review checkpoint | OPEN · 1 must, 4 should, 2 ARC | evidence `docs/reviews/2026-11-16-erp-sso-provider-be-security.md`; dispositions: F1–F4 accepted, F5 deferred (Rollout), F6 accepted (docs updated), F7 accepted (ownership extended) |
| task | be continuation | claude:sonnet (orca, ctx_b7837bb96da7) | 5a68bec9 → 0d84d8c8 | F1–F4 fixed, F6 regression test | succeeded | api gate 0; track tests 731 pass; check:parity 0. Orchestrator rerun: `test src/test/oidc` 85 pass exit 0; `check:security` PASS (88 files) |
| security | be | claude:sonnet | 0d84d8c8 | backend-security-review re-review | PASS · F5 deferred low | `docs/reviews/2026-11-16-erp-sso-provider-be-security.md` |
| launch | review-CODE-be r1 | codex:gpt-6-luna medium | 0d84d8c8 | 7 slices `codex exec -s read-only`, xargs -P 4 | running | `/tmp/erp-sso-provider/code-be-r1/` |
| review-CODE-be | r1 | codex:gpt-6-luna medium | 0d84d8c8 | 7 slices `codex exec -s read-only` | REVISE · 0d84d8c8 · 1 high, 4 medium | `docs/reviews/2026-11-16-erp-sso-provider-code-be-r1.md`; user decisions: fix the auth race here, S21 env allowlist |
| task | be fix r1 | claude:sonnet (orca, ctx_78e188c4311c) | 0d84d8c8 → 96244f04 | 6 fix commits (D14 lock, fail closed, S21 allowlist + pinned connection, 4xx no retry, lows) | succeeded | api gate 0; track tests 767 pass; check:parity 0; deadlock found by the race test and fixed by lock order. Orchestrator rerun: auth+oidc 173 pass exit 0; `check:security` PASS (90 files) |
| review-CODE-be | r2 | codex:gpt-6-luna medium | 0d84d8c8 → 96244f04 | 3 slices (delta) | REVISE · 96244f04 · 1 high | `docs/reviews/2026-11-16-erp-sso-provider-code-be-r2.md` |
| task | be fix r2a-F1 | claude:sonnet (orca, ctx_27a993327ab7) | 96244f04 → 8844fe47 | login under the account lock + status re-read | succeeded | race tests RED 4/5 → GREEN; auth/user/me/oidc 351 pass; check:parity 0. Process breach: the worker also ran its own Codex review (2 medium accepted as W-F1, W-F2) |
| task | be fix W-F1..W-F4 | claude:sonnet (orca, ctx_a3db3dacaf74) | 8844fe47 → 91f12924 | replay lock, NAT64 decode, scanner spread, evidence | succeeded | RED 4/14/1 → GREEN; auth/oidc/me/user 372 pass; parity 0; no reviewer launched. Orchestrator rerun: oidc 141 pass; check:security PASS (91 files) |
| review-CODE-be | r3 | codex:gpt-6-luna medium | 96244f04 → 91f12924 | 1 slice (delta) | REVISE · 91f12924 · 1 medium | `docs/reviews/2026-11-16-erp-sso-provider-code-be-r3.md` |
| task | be fix r3-F1 | claude:sonnet (orca, ctx_cd478b112994) | 91f12924 → ce7a6839 | consume script GET → SET marker → DEL | succeeded | RED (code gone) → GREEN; oidc+auth 201 pass; parity 0. Orchestrator rerun: token.test 25 pass; check:security PASS |
| review-CODE-be | r4 | codex:gpt-6-luna medium | 91f12924 → ce7a6839 | 1 slice (delta) | APPROVED · ce7a6839 · 0 | `docs/reviews/2026-11-16-erp-sso-provider-code-be-r4.md` |
| task | T23, T24 | claude:claude-opus-5-5 (orchestrator, ARC) | b6902cbc → 7605ada56 | module docs implemented, PRD, ADR Accepted, product terms, Postman (+292 lines), `docs/integration/sso.md` | 0 | `bun run --cwd apps/api postman:validate` exit 0 |
| hand-off | T25 | claude:claude-opus-5-5 (ARC) | 7605ada56 | records commit; next QA (Mikael Aditya N) | done | – |
| verify | O7 baseline | claude:claude-opus-5-5 (orchestrator) | d5a92929f | backend-verify --skip migrate; migration-test; web check, test:logic, test:ui, build; routeTree; verify-greps --include-ui; bun audit | 0 (audit 1) | backend 5671 pass, parity strict, security PASS (138 files, 2 scopes); migration-test 255; web check 0 error 2 warn (F003 legacy file; F005 SSO form schema justified: Zod 4 refuses extend on the refined shared schema, rules run through its safeParse); logic 2695, ui 1840; build ok; greps no hit (1520 lines); audit advisories identical to origin/main, none for jose. migrate: test db up to date; developer dev db `flamboyan` has the sso migration pending (not applied, needs the user) |
| launch | review-CODE-branch r1 | codex:gpt-6-luna medium | d5a92929f | 13 slices `codex exec -s read-only`, xargs -P 4 | running | `/tmp/erp-sso-provider/code-branch-r1/` |
| review-CODE-branch | r1 | codex:gpt-6-luna medium | d5a92929 | 13 slices | REVISE · d5a92929 · 1 medium accepted (docs), 1 medium rejected | `docs/reviews/2026-11-16-erp-sso-provider-code-branch-r1.md` |
| review-CODE-branch | r2 | codex:gpt-6-luna medium | 5ee0da8ef | 1 slice (docs delta) | APPROVED · 5ee0da8ef · 0 | `docs/reviews/2026-11-16-erp-sso-provider-code-branch-r2.md` |
| qa | T26, T27 | claude:claude-opus-5-5 (QA, read-only on code) | a87a9c36 | QA report: BB1–BB22 pending the user run, WB1–WB18 PASS | PENDING | `docs/qa/2026-11-16-erp-sso-provider.md` |
| review-QA-final | r1 | codex:gpt-6-luna medium | a87a9c36 | `codex exec -s read-only` | REVISE · a87a9c36 · 2 medium | `docs/reviews/2026-11-16-erp-sso-provider-qa-final-r1.md` |
| review-QA-final | r2 | codex:gpt-6-luna medium | a87a9c36 → d6d6f7051 | `codex exec -s read-only` (delta) | APPROVED · d6d6f7051 · 0 | `docs/reviews/2026-11-16-erp-sso-provider-qa-final-r2.md` |
| verify | finish | claude:claude-opus-5-5 | 07bc84298 | check-protected-branch; check-commit-msg (69 ok, 1 subject-length warn on T20); check:bun; check-parity --strict; check:security; postman:validate | 0 | O7 baseline reused for code (no apps/ or packages/ source change since b6902cbc; later commits: docs, Postman, reviews, QA, ledger); security PASS (143 files, 2 scopes); parity 0 error |
| lessons | close-out | claude:claude-opus-5-5 | 07bc84298 | lessons.ts new ×4; lessons.ts check | 0 | L166 worker spec not enforced; L167 hook every write call site; L168 revocation must serialise creation; L169 SSRF pin resolved address. `lessons: ok (169 lessons: 11 active)` |
| review-CODE-finish | r1, r2 | codex:gpt-6-luna medium | lessons delta → aa70cc346 | `codex exec -s read-only` | APPROVED · aa70cc346 · 0 (r1: 1 medium fixed) | `docs/reviews/2026-11-16-erp-sso-provider-finish-lessons.md` |
| task | dev db migrate | claude:claude-opus-5-5 | 59d2d0626 | `env DATABASE_URL=<flamboyan dev> bunx prisma migrate deploy` (user approved, end stop) | 0 | migration 20261116043337_sso_provider applied; status up to date |
| qa | T28, T29 | user (Mikael Aditya N) + claude:claude-opus-5-5 | 8a33e6492 | black box BB1–BB22 run by the user; answer "ya" at the end stop | PASS | `docs/qa/2026-11-16-erp-sso-provider.md` Result PASS, sign-off 2026-11-16 |
| finish | push + draft PR | claude:claude-opus-5-5 | e210bfb9b | `git push -u origin feature/erp-sso-provider`; `gh.ts pr create --draft` | 0 | PR #339 (draft); `pr checks`: no check runs (a draft PR runs no CI; billing block 2026-11-11 may also apply). Cleanup: keep worktrees and track databases until merge (user) |
