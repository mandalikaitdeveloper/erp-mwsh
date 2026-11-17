# Plan: SSO satellite permissions and RP-Initiated Logout

Date: 2026-11-17 · Branch: `feature/sso-satellite-permissions` · Tier: Full (Q20)
Modules: [sso](../modules/sso/README.md), [rbac](../modules/rbac/ui.md)
Companion job: DRP repo `refactor/drp-foundation` (`docs/plans/2026-11-17-drp-foundation.md`), the
relying party that consumes this change.

## Change brief

ERP holds the DRP permission keys and sends them to DRP in the ID token, and ERP offers
RP-Initiated Logout. Changes: a registry module `drp` with four keys, their levels and
dependencies (BR18); the ID token claim `app_permissions` filtered by the audience's prefix and the
registry (BR15, BR18); `end_session_endpoint` and `app_permissions` in the discovery document; the
endpoint `GET /api/oidc/logout` with the `id_token_hint` checks of BR20; an arch test that no
`requirePerm` names a satellite key (BR19); the Hak Akses editor scope "DRP" (AC25); the DRP
meaning in `docs/product-context.md` (Q18). Design: `docs/modules/sso/` README (BR15, BR18–BR20,
AC23–AC36, Clarifications 2026-11-17), `api.md`, `flow.md`, `ui.md`; `docs/modules/rbac/ui.md`;
ADR 0006 Addendum 2026-11-17. DESIGN review `APPROVED` at `65f6f32e8`. No Prisma change: the
inspected models `SsoSession` (`sid`, `client_id`, `subject`, `erp_family_id`) and
`IntegrationClient` (`sso_access_permission`, `sso_launch_url`) hold every field the change reads.
Non-goals: a new column, a logged-out page in the ERP web, any other satellite app.

## Per position

Hand-off order: ARC → BE / FE → ARC (records) → QA. Solo mode: one holder.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | done (discovery delta, `ui.md` rows) | Ready 2026-11-17; DESIGN review `APPROVED` | ARC (Mikael) |
| ARC | Mikael | T1–T3, T13–T14 | Start bundle approved; `self-review ARC`; contract SHA (T1) with the shared gate green; records | BE, FE (Mikael); after T14: QA (Mikael) |
| BE | Mikael | T4–T8 | `be` tasks in the ledger, API tests and type check green, security evidence, track merged | ARC (Mikael) |
| FE | Mikael | T9–T11 | `fe` task in the ledger, web tests and type check green, security evidence, track merged | ARC (Mikael) |
| QA | Mikael | T15–T18 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | contract | ARC | shared contract | `packages/shared/src/rbac/permissions.ts` (module `drp`: `drp:activity-log:read`, `drp:activity-log:clean`, `drp:integration:read`, `drp:integration:manage`), `permission-levels.ts`, `permission-dependencies.ts`, their tests `permissions.test.ts`, `permission-levels.test.ts`, `permission-dependencies.test.ts`, `packages/shared/src/rbac/satellite.ts` (prefix of an access key `sso:<app>:access`, keys of a prefix) with `satellite.test.ts` | `backend-auth`, `backend-module` | H01, H07, S01 | Fails first: `cd packages/shared && bun test src/rbac`: the four keys exist in module `drp`; levels `view`/`full` and dependencies on the `read` key (AC36); `sso:drp:access` → prefix `drp:`; a key `drp:old` is not a registry key (AC34 input). Then `bun run --cwd packages/shared gate`; `bun run check:parity`. One contract-lock commit (L111); no Prisma change (inspected models in the brief) | T2 |
| T2 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: every AC23–AC36 and BR15, BR18–BR20 maps to a Verification; every endpoint has a consumer (the DRP server and the user's browser) | – |
| T3 | contract | ARC | hand-off | – | none (hand-off) | – | T1 commit = contract SHA, recorded in Execution Context; worktrees `-be`, `-fe` from it; next BE and FE (Mikael) | T1 |
| T4 | be | BE | service | `apps/api/src/modules/oidc/token/token.service.ts` (claim `app_permissions`), `apps/api/src/modules/oidc/discovery/discovery.service.ts` (`claims_supported`), `apps/api/src/test/oidc/token.test.ts` (AC19 exact claim list updated), `apps/api/src/test/oidc/discovery.test.ts` | `backend-auth`, `backend-testing` | S01, S05, T02 | Fails first: `cd apps/api && NODE_ENV=test bun test --serial src/test/oidc/token.test.ts src/test/oidc/discovery.test.ts`: Jabatan with `sso:drp:access`, `drp:integration:read`, `qc:handover:write` → `["drp:integration:read"]` (AC23); `is_system` without `drp:` keys → `[]` (AC24); retired `drp:old` left out (AC34); `is_system` with `drp:activity-log:read` → that key (AC35); exact claims = BR15 + protocol claims (AC19); discovery `claims_supported` lists `app_permissions` and keeps every earlier claim | T3 |
| T5 | be | BE | endpoint | `apps/api/src/modules/oidc/logout/` (route, controller, service), `apps/api/src/modules/oidc/oidc.routes.ts`, `apps/api/src/modules/oidc/discovery/discovery.service.ts` (`end_session_endpoint`), `apps/api/src/config/env.ts` (rate limit per minute, if a new env), `apps/api/src/test/oidc/logout.test.ts`, `apps/api/src/test/oidc/logout.race.test.ts`, `apps/api/src/test/oidc/revocation-call-sites.test.ts` (the new call site, N1) | `backend-endpoint`, `backend-auth`, `backend-security-review`, `backend-testing` | S01, S02, S15, S26, T02 | Fails first: `cd apps/api && NODE_ENV=test bun test --serial src/test/oidc/logout.test.ts`: valid hint → refresh family revoked, BR13 jobs queued after the commit, 302 to the DRP URL with `state` (AC29); a hint whose `exp` passed and whose `iat` is 1 h old → same result (BR20); bad key, `alg` not ES256, unknown `aud`, `iat` 25 h ago, `sid` of another client or `sub`, unknown `sid` → no revoke, no activity row, 302 `/login` (AC30); other-origin URI → revoke, 302 `/login` (AC31); ended `sid` → no change, no job, 302 DRP URL (AC32); activity row names B, DRP, `sid` (AC33); 429 after the limit; `revocation-call-sites.test.ts` lists the logout call site; `logout.race.test.ts`: a refresh of the same family in parallel with the logout ends with the family revoked and no live token (D14) | T4 |
| T6 | be | BE | tests | `apps/api/src/test/arch/satellite-permission.arch.test.ts`, `apps/api/src/test/rbac/role.route.test.ts` (role update with `drp:unknown`) | `backend-testing`, `backend-auth` | S01, T01 | `bun run --cwd apps/api check:arch` with the new test: no `requirePerm`/`requireAnyPerm` names a `drp:` key (AC28); `cd apps/api && NODE_ENV=test bun test --serial src/test/rbac/role.route.test.ts`: `drp:unknown` → 422 `VALIDATION_ERROR` (AC26, as `role.route.test.ts:90-92`), a saved `drp:` key is accepted; Jabatan change ends the DRP session (AC27, existing AC17c test still green) | T5 |
| T19 | be | BE | service | `apps/api/src/modules/application/rbac/role/role.service.ts` (after the commit of a key-list edit that changes a satellite key or an `sso:*:access` key: one `findMany` of the Jabatan's accounts, `enqueueEndSsoSessions({ kind: "account", ... })` in chunks of 100), `apps/api/src/test/rbac/role.route.test.ts`, `apps/api/src/test/oidc/revocation-call-sites.test.ts` (if the fix writes `revoked_at`), `apps/api/src/lib/logger.ts` (redact `id_token`, `id_token_hint`, `code_verifier`), `apps/api/src/app.ts` (log the path only for `/api/oidc/*`), `apps/api/src/test/lib/`, `apps/api/src/modules/oidc/logout/` (hint: no `events` claim, string `nonce` required), `apps/api/src/test/oidc/logout.test.ts` | `backend-auth`, `backend-jobs`, `backend-security-review`, `backend-testing` | S03, S26, C05, D09, T02 | Fails first: AC27 route test (remove `drp:integration:read` → one end job for B's DRP session; ERP refresh family live; an edit without satellite or access key → no job); log test (`LOG_LEVEL=http`, a request with a hint leaves no `eyJ` in captured lines); hint tests (a `logout_token` with `events` and a token without `nonce` → 302 `/login`, no revoke); API gate | T6 |
| T7 | be | BE | self-review | – | `backend-security-review` | – | Ledger row `self-review BE`; security evidence `docs/reviews/2026-11-17-sso-satellite-permissions-be-security.md` re-reviewed after T19 (`Status: PASS`); API type check and affected tests green | T19 |
| T8 | be | BE | hand-off | – | none (hand-off) | – | CODE track review loop; merge `-be`; next ARC (Mikael). BE stops | T7 |
| T9 | fe | FE | ui | `apps/web/src/features/rbac/permission/permission-scopes.ts` (scope "DRP", prefix `drp:`, breadcrumb "Aplikasi satelit", "DRP"), `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/rbac/permission-scope-panel.test.tsx` (if the panel snapshot lists scopes) | `frontend-auth`, `frontend-ui`, `frontend-testing` | FS01, DS-W01 | Fails first: `bun run --cwd apps/web test:logic src/test/rbac/permission-scopes.test.ts`: the four `drp:` keys classify into scope "DRP", not "Lainnya" (AC25); `bun run --cwd apps/web test:ui src/test/rbac`; web gate | T3 |
| T10 | fe | FE | self-review | – | `frontend-security-review` | – | Ledger row `self-review FE`; security evidence `docs/reviews/2026-11-17-sso-satellite-permissions-fe-security.md`; web type check and affected tests green | T9 |
| T11 | fe | FE | hand-off | – | none (hand-off) | – | CODE track review loop; merge `-fe`; next ARC (Mikael). FE stops | T10 |
| T13 | docs | ARC | docs | `docs/modules/sso/` (statuses `implemented`, plan link), `docs/modules/rbac/ui.md`, `docs/product-context.md:40` (Distribution Requirements Planning), `docs/prd/README.md` (SSO row), `docs/architecture/0006-erp-oidc-provider.md` (addendum status) | `module-documentation` | – | `bun scripts/check-parity.ts --strict`; `grep -n "Delivery Resource Planning" docs/product-context.md` prints nothing (the plans, reviews, and README Clarifications keep the old term as history); statuses `implemented` | T8, T11 |
| T14 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; CODE branch review loop (cap 5); next QA (Mikael). ARC stops | T13 |
| T15 | qa | QA | black box | `docs/qa/2026-11-17-sso-satellite-permissions.md` → Black box | `backend-testing`, `frontend-testing` | – | One BB case per AC1–AC22 (with AC9b, AC11b, AC17b, AC17c) and AC23–AC36, the README QA scope (`docs/modules/sso/README.md` → QA scope); AC1–AC22 rerun as regression; the end-to-end logout with DRP (AC29) runs with the DRP branch locally, browser only after the user says yes | T14 |
| T16 | qa | QA | white box | same file → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR21 with `path:line` and its test (BR21: `rbac/role/role.service.ts` and the AC27 and race tests); security evidence PASS; CODE branch review `APPROVED` | T14 |
| T17 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` | T15, T16 |
| T18 | qa | QA | hand-off | same file → Sign-off | none (hand-off) | – | Sign-off (solo: the user signs the black box part at the end stop); `branch-finish`; finish = stop before push | T17 |

T1 is the contract lock (one commit). T12 is unused.

Notes:
- N1 (hint checks, BR20): verify with `jose` against the local JWKS keys, `algorithms: ["ES256"]`,
  `issuer: OIDC_ISSUER`, no `exp` check, then `iat` ≥ now − 24 h; look up the client by `aud`
  and the `SsoSession` by `sid` with the same `client_id` and `subject`. No helper revokes a
  family by `sid` today: `auth.service.ts:294-317` (logout) needs the refresh token. The logout
  service takes `lockAccountSessions(tx, subject)` (`lib/account-session-lock.js`), revokes the
  refresh tokens of `erp_family_id` in that transaction, and after the commit calls
  `enqueueEndSsoSessions({ kind: "family", fid })`, as logout does. This is a new revocation call
  site: T5 adds it to `revocation-call-sites.test.ts`.
- N2 (claim filter, BR18): `app_permissions` = Jabatan keys ∩ registry keys with the prefix from
  `client.sso_access_permission` (`satellite.ts` from T1).
- N4 (be security F3, F4, accepted): the global sanitizer answers 400 for a query value over 2000
  characters before the logout route (`middleware/sanitizer.ts:15`); T13 adds that line to
  `api.md` and BR20. The logout rate limit counts the connection address; behind a proxy it is one
  bucket. Rollout: decide the trusted proxy header with the production topology (spec D5) and
  set `OIDC_LOGOUT_RATE_LIMIT_PER_MIN`.
- N3 (DRP keys): the same four keys are in the DRP registry (DRP plan N3). A change to one list
  needs a change to the other.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract (T1) | claude:sonnet | `feature/sso-satellite-permissions` | `packages/shared/src/rbac/` | `apps/`, `docs/` |
| be (T4–T6, T19) | claude:sonnet | `feature/sso-satellite-permissions-be` from the contract SHA | `apps/api/src/modules/oidc/`, `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/lib/logger.ts`, `apps/api/src/app.ts`, `apps/api/src/test/lib/`, `apps/api/src/config/env.ts`, `apps/api/.env.example`, `apps/api/src/test/oidc/`, `apps/api/src/test/arch/satellite-permission.arch.test.ts`, `apps/api/src/test/rbac/role.route.test.ts` | `apps/web/`, `packages/`, `docs/` |
| fe (T9) | claude:sonnet | `feature/sso-satellite-permissions-fe` from the contract SHA | `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/rbac/` | `apps/api/`, `packages/`, `docs/` |
| docs (T13–T14) | this session (orchestrator) | branch, after both merges | `docs/`, the ledger | `apps/`, `packages/` |
| qa (T15–T18) | QA holder session | branch, after T14 | `docs/qa/2026-11-17-sso-satellite-permissions.md`, its review records, the ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-11-17)
- Transport: `orca`
- Orchestrator: `claude:claude-opus-5-5` (the DRP session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort high
- Main executor (contract and be): `claude:sonnet` (user, 2026-11-17)
- fe executor: `claude:sonnet` (user, 2026-11-17)
- Code reviewer: `codex:gpt-6-luna`, effort high
- Review cap: 5 per stage (Full)
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Positions: SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael
- QA report: `docs/qa/2026-11-17-sso-satellite-permissions.md` (README QA scope: AC1–AC22 with AC9b, AC11b, AC17b, AC17c, and AC23–AC36; BR1–BR21)
- Base commit: `0b2565e09`
- Contract SHA: `bfe0cbdb2`
- Fork SHA: `eae0f8814`
- Environment per track (O3, 2026-11-17): be worktree `ERP-FLAMBOYAN-sso-satellite-perms-be`: `.env` `flamboyan_ssoperm_be`, `REDIS_DB` 10; `.env.test` `flamboyan_ssoperm_be_test`, `REDIS_DB` 11. fe worktree `...-fe`: Vitest only. contract: no database

## Ledger

| Date | Stage | Task | Agent:model | Exit | Evidence |
|---|---|---|---|---|---|
| 2026-11-17 | review-DESIGN | r1 | codex:gpt-6-luna high | REVISE @0ca5032bd, 1 high + 5 medium | docs/reviews/2026-11-17-sso-satellite-permissions-design-r1.md |
| 2026-11-17 | review-DESIGN | r2 | codex:gpt-6-luna high | REVISE @7f36144da, 1 medium | docs/reviews/2026-11-17-sso-satellite-permissions-design-r2.md |
| 2026-11-17 | review-DESIGN | r3 | codex:gpt-6-luna high | APPROVED @65f6f32e8, 0 open | docs/reviews/2026-11-17-sso-satellite-permissions-design-r3.md |
| 2026-11-17 | self-review ARC | T2 | claude:claude-opus-5-5 | pass: AC23–AC36 and BR15, BR18–BR20 each map to T1, T4, T5, T6, or T9; both endpoints have consumers | this plan |
| 2026-11-17 | review-PLAN | r1 | codex:gpt-6-luna high | REVISE @3691b7215, 1 high + 4 medium + 2 low | docs/reviews/2026-11-17-sso-satellite-permissions-plan-r1.md |
| 2026-11-17 | review-PLAN | r2 | codex:gpt-6-luna high | APPROVED @b8f86e53b, 0 open | docs/reviews/2026-11-17-sso-satellite-permissions-plan-r2.md |
| 2026-11-17 | O3 probe | worker | claude:sonnet (Claude 2.1.311, Orca 1.4.261) | pass in this repo: two commits, Postgres and Redis reachable, no file left (dispatch ctx_8340bbae1e69) | throwaway worktree, removed |
| 2026-11-17 | contract | T1 | claude:sonnet (orca, ctx_5060cc6c3294) | succeeded @bfe0cbdb2: RED 4 failing → GREEN 71 pass; shared gate 0; check:parity 0; api and web typecheck 0 (after `apps/api` build); orchestrator reran `bun test src/rbac` → 71 pass | commit bfe0cbdb2 |
| 2026-11-17 | hand-off | T3 | orchestrator | contract SHA bfe0cbdb2; worktrees -be, -fe created from the records commit | this plan |
| 2026-11-17 | fe | T9 | claude:sonnet (orca, ctx_f121d510184a) | succeeded @d134317f9: RED 2 failing → GREEN 13 logic + 14 ui; web gate 0; verify-greps 0; orchestrator reran permission-scopes test → 13 pass | commit d134317f9 |
| 2026-11-17 | security | T10 | claude:sonnet (orca, ctx_f121d510184a) | PASS @e5e2b0010, 0 findings | docs/reviews/2026-11-17-sso-satellite-permissions-fe-security.md (fe branch) |
| 2026-11-17 | review-CODE fe | r1 | codex:gpt-6-luna high | APPROVED @e5e2b0010, 0 open | docs/reviews/2026-11-17-sso-satellite-permissions-code-fe-r1.md |
| 2026-11-17 | hand-off | T11 | orchestrator | fe track settled; merge in O7 | – |
| 2026-11-17 | be | T4–T6 | claude:sonnet (orca, ctx_56126b172f8b) | checkpoint @befa056a3 (T4 0e04319b6, T5 15c95d098, T6 befa056a3); gate 0; 207 oidc/rbac/sso tests pass; check:parity 0 | commits |
| 2026-11-17 | security | be | claude:sonnet | OPEN @eabbff8df: F1 medium accepted (T19), F2 medium → user Q21: end DRP sessions (BR21, T19), F3 low accepted (docs, T13), F4 low accepted (rollout note N4), F5 low accepted (T19); F6, F7 info accepted | docs/reviews/2026-11-17-sso-satellite-permissions-be-security.md (be branch) |
| 2026-11-17 | be | T19 | claude:sonnet (orca, ctx_b355cb20bbce) | succeeded @2ffa86643: RED 10 failing → GREEN 604 pass; API gate 0; parity 0; orchestrator reran role, logout, race, and logger tests → 194 pass | commit 2ffa86643 |
| 2026-11-17 | security | T7 | claude:sonnet | PASS @9be009a95 after T19 (F1, F2, F5 fixed; F3, F4 to T13 and N4; F6, F7 accepted) | docs/reviews/2026-11-17-sso-satellite-permissions-be-security.md (be branch) |
| 2026-11-17 | review-CODE be | r1 | codex:gpt-6-luna high | REVISE @9be009a95, 1 medium + 1 low | docs/reviews/2026-11-17-sso-satellite-permissions-code-be-r1.md |
| 2026-11-17 | be fix | CODE r1 F1 | claude:sonnet (orca, ctx_9840d0cc6b60) | succeeded @53ef82236: race test 2/4 failing → 4/4 pass; 463 tests pass; orchestrator reran race + token tests → 34 pass | commit 53ef82236 |
| 2026-11-17 | review-CODE be | r2 | codex:gpt-6-luna high | REVISE @53ef82236, 1 medium (F3) | docs/reviews/2026-11-17-sso-satellite-permissions-code-be-r2.md |
| 2026-11-17 | be fix | CODE r2 F3 | claude:sonnet (orca, ctx_3b8ed5e8e93a) | succeeded @617954434: held-lock test, counterfactual failed, 4 pass x3; orchestrator: production diff 0 lines, race test 4 pass | commit 617954434 |
| 2026-11-17 | review-CODE be | r3 | codex:gpt-6-luna high | REVISE @617954434, 2 medium (F3 reopened, F4) | docs/reviews/2026-11-17-sso-satellite-permissions-code-be-r3.md |
| 2026-11-17 | be fix | CODE r3 F3, F4 | claude:sonnet (orca, ctx_7f3dd9afa701) | succeeded @ded26a1ff: counterfactual failed, 3/3 pass; orchestrator: production diff 0, race test 4 pass | commit ded26a1ff |
| 2026-11-17 | review-CODE be | r4 | codex:gpt-6-luna high | APPROVED @ded26a1ff, 0 open | docs/reviews/2026-11-17-sso-satellite-permissions-code-be-r4.md |
| 2026-11-17 | hand-off | T8 | orchestrator | be track settled | – |
| 2026-11-17 | docs | T13 | orchestrator | records: sso and rbac docs `implemented`, sanitizer 400 and rate-limit line (N4, CODE r1 F2), product-context DRP term and satellite RBAC exception, PRD row `implemented` with Next QA; parity strict 0; diff --check clean | this commit |
| 2026-11-17 | baseline O7 | – | orchestrator | @0c598c432: check:bun 0; API gate 0; shared gate 0; API test 5,768 pass 0 fail (426 files); parity strict 0; web gate 0; test:ui 1,841 pass (224 files); check:security PASS (55 files, 2 scopes) | /tmp/drp-foundation/erp-b-*.log |
| 2026-11-17 | review-CODE branch | r1 | codex:gpt-6-luna high | REVISE, 4 medium (docs) | docs/reviews/2026-11-17-sso-satellite-permissions-code-branch-r1.md |
| 2026-11-17 | review-CODE branch | r2 | codex:gpt-6-luna high | APPROVED @343077d08, 0 open | docs/reviews/2026-11-17-sso-satellite-permissions-code-branch-r2.md |
| 2026-11-17 | hand-off | T14 | orchestrator | records and branch review done; next QA (Mikael) | – |
| 2026-11-17 | decision | Q22 | user | DRP fe CODE review F1: the end-session endpoint accepts POST (form) too; be fix dispatch T20 | docs/modules/sso/README.md Q22 |
| 2026-11-17 | be | T20 | claude:sonnet (orca, ctx_2a4539c02654) | succeeded @b91aa6f36 (913dc0a5c): POST end-session + Q1 tests; RED 39/76 → 490 pass; gate 0; check:security PASS. Orchestrator rerun of logout.test.ts: first run 2 fail in beforeAll (P2002 on a fixture id, a concurrent runner on the shared slot), second run 72 pass 0 fail | commits |
| 2026-11-17 | incident | – | orchestrator | during T20 (913dc0a5c) and the QA report (052d1e64b), the QA worker and the T20 worker ran tests on one slot (flamboyan_ssoperm_be_test, REDIS_DB 11) at the same time; lesson candidate: one slot per runner also for QA | this ledger |
| 2026-11-17 | review-CODE be | r5 | codex:gpt-6-luna high | REVISE @b91aa6f36, 1 medium (cap reached; fix-only r6 next) | docs/reviews/2026-11-17-sso-satellite-permissions-code-be-r5.md |
| 2026-11-17 | be fix | CODE r5 F1 | claude:sonnet (orca, ctx_24ae1284dbc3) | succeeded @21aded7b3: RED 6/12 → 383 pass; gate 0; orchestrator reran logout.test.ts → 81 pass | commit 21aded7b3 |
| 2026-11-17 | review-CODE be | r6 (fix-only) | codex:gpt-6-luna high | APPROVED @21aded7b3, 0 open | docs/reviews/2026-11-17-sso-satellite-permissions-code-be-r6.md |
| 2026-11-17 | baseline O7 (2) | – | orchestrator | @5f3db59a5 after T20 and the r5 fix: check:bun 0; API gate 0; shared gate 0; API test 5,819 pass 0 fail (426 files); parity strict 0; web gate 0; test:ui 1,841 pass; check:security PASS (60 files) | /tmp/drp-foundation/erp-baseline-2.out |
| 2026-11-17 | qa | T15, T16 | claude:sonnet (orca, ctx_805073125475, ctx_e3bbe77d7692) | report @340870068: BB 58 (55 PASS, 3 PENDING live DRP BB42–BB44), WB 24 PASS; Q1 closed in 913dc0a5c; Q2–Q5 low; result PENDING (live cases + user sign-off) | docs/qa/2026-11-17-sso-satellite-permissions.md |
| 2026-11-17 | review-QA final | r1 | codex:gpt-6-luna high | APPROVED @452c72c05, 0 high/medium, 2 low (F2 fixed, F1 in the sign-off update) | docs/reviews/2026-11-17-sso-satellite-permissions-qa-final-r1.md |

## Addendum: live E2E with DRP and follow-up (2026-11-17)

The live E2E with DRP (`refactor/drp-foundation`) on the dev database `flamboyan` passed the
authorize, token, ID token (`app_permissions`, `erp_is_system`), RP-Initiated Logout by POST, and
back-channel delivery with retry (BR13, BR14, BR20). Finding E2: `checkDeliveryHost`
(`apps/api/src/modules/oidc/queue/sso-session.service.ts`) resolves the logout host, orders IPv4
first, and pins one address; a satellite that listens only on `::1` refused every attempt
(ECONNREFUSED) until it moved to 127.0.0.1.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T21 | be | BE | jobs | `apps/api/src/modules/oidc/queue/sso-session.service.ts` (try each checked address in order on a connection error; keep the SSRF checks on every address), `apps/api/src/test/oidc/queue/` | `backend-jobs`, `backend-security-review`, `backend-testing` | S22, J01 | Fails first: a logout URI on `localhost` whose server listens only on `::1` gets the token (no ECONNREFUSED); a blocked address is still refused; a connection error on every address still fails the job for a retry; API gate | – |

### Addendum ledger

| Date | Stage | Task | Agent:model | Exit | Evidence |
|---|---|---|---|---|---|
| 2026-11-17 | be | T21 | claude:sonnet | succeeded @678993221: RED 7 of 110 failing → oidc 251 pass; API gate 0; parity 0. Orchestrator rerun of `src/test/oidc/queue`: 109 pass 1 flaky fail (the ::1 listener shared a port number with a 127.0.0.1 server), then 110 pass x3 → fixed in T21-fix | docs/reviews/2026-11-17-sso-satellite-permissions-be-security.md (T21 re-review) |
| 2026-11-17 | fix | T21-fix | claude:claude-sonnet-5-5 | succeeded @fda091832: review F1 (S22) one total delivery deadline and cap of 2 addresses; flaky ::1 test uses a port free on 127.0.0.1; RED 3 failing → GREEN 114 pass x3; api gate 0 | commit fda091832 |
| 2026-11-17 | review-CODE be | T21 r1 | codex:gpt-6-luna high | REVISE @678993221, 1 medium (F1 S22: total delivery time not bounded) → T21-fix | docs/reviews/2026-11-17-sso-satellite-permissions-code-be-r7.md |
| 2026-11-17 | review-CODE be | T21 r2 | codex:gpt-6-luna high | APPROVED @fda091832, 0 open | docs/reviews/2026-11-17-sso-satellite-permissions-code-be-r8.md |
| 2026-11-17 | merge | T21 | orchestrator | `feature/sso-satellite-permissions-be` (678993221, fda091832) merged with --no-ff; plan conflict resolved: these rows moved under the addendum | this commit |
| 2026-11-17 | baseline O7 (3) | – | orchestrator | @89ee984da after the T21 merge: check:bun 0; API gate 0; shared gate 0; API test 5,838 pass 0 fail (426 files); parity strict 0; web gate 0; test:ui 1,841 pass (224 files); check:security PASS | /tmp/drp-foundation/erp-baseline-3.out |
| 2026-11-17 | qa | T15 | orchestrator | QA report: live run BB42–BB44 PASS; Q3, Q4 closed; Q6 (medium, live) fixed by T21; WB10 path:line (QA final r1 F1) | docs/qa/2026-11-17-sso-satellite-permissions.md |
| 2026-11-17 | review-QA final | r2 | codex:gpt-6-luna high | APPROVED @f8f6e291f, 0 open; the report waits only for the user sign-off | docs/reviews/2026-11-17-sso-satellite-permissions-qa-final-r2.md |
| 2026-11-17 | sign-off | T15, T16 | user | QA and black box approved ("QA saya approve"); Result PASS; user asked for the PR | docs/qa/2026-11-17-sso-satellite-permissions.md |
| 2026-11-17 | history | T21 merge | orchestrator | merge commit reworded before the push: its subject failed check-commit-msg. Same tree and parents. SHA map: 89ee984da → 2294d6581, f8f6e291f → 93d262ea6, b71d5e9c5 → 8e20b5aa4, 33b90f2d2 → 0805de964; `git diff 33b90f2d2 0805de964` is empty, so the baseline, the reviews, and the QA sign-off at the old SHAs hold for the new ones | this commit |
