# Plan: master unit list as a global lookup read

Date: 2026-11-13 · Status: approved (user, 2026-11-13) · Branch: `bugfix/fg-list-pinned-columns` (flow §2.0) · Tier: Standard
Modules: master/unit (no folder in `docs/modules/` yet; T4 adds it). Issue: [#256](https://github.com/mandalikaitdeveloper/erp-flamboyan/issues/256)

## Change brief

`GET /api/app/master/unit` answers 403 for an account without `master:unit:read`. The RM list
filter (`rm-filters.tsx`) and the FG forms (`fg-form-fields.tsx`) call it, so their unit choices
stay empty for such an account. The owner decided on 2026-11-13: the unit list is global data and
its read needs no permission.

Design note:

- Approach: remove `requirePerm` from the list route `GET /master/unit` only. `authenticate` and
  `requireActive` on `appRoutes` still apply. `GET /:id` and every write keep their permission.
- Rule change: S01 gets a second exception, **global lookup read** (N1). `BSEC001` gets an
  explicit allowlist for it (N2).
- Permissions: no new key. `master:unit:read` still gates `GET /master/unit/:id` and the
  `/master/unit` screen (route guard and sidebar).
- Data change: none. Contract change: none. Inspected model: `Unit` (`schema.prisma`); the list
  returns `id`, `slug`, and `name` (`ResponseUnitSchema`).
- Frontend: no code change. The existing calls start to work.

Codebase findings (`docs/conventions/discovery.md` §5):

- `apps/api/src/modules/application/app.routes.ts:19` puts `authenticate` and `requireActive` on
  every application route.
- `GET /master/size` (`master/size/size.route.ts:7`), `GET /master/fg-category`
  (`master/fg-category/fg-category.route.ts:7`), and `GET /master/rm-category`
  (`master/rm-category/rm-category.route.ts:7`) already have no `requirePerm`. `BSEC001` scans
  only the changed files (`scripts/check-security-quality.ts:185`, `:276`, `:300`), so they never
  failed. N2 lists them.
- The S01 exception text has copies in `AGENTS.md`, `.agents/skills/`, and `docs/testing/`
  (the T1 file list). Review lesson (`lessons-learned/references/review-lessons.md:45`): update
  every copy in one commit.
- Browser run of 2026-11-13: the FG list sends no unit request on load; the RM list sends one
  and gets 403 for both test accounts (issue #256 comment).

Non-goals: no change to `GET /master/unit/:id`, the unit management screen, or other master
routes. No new permission requirement for size or category lists.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | docs | `AGENTS.md`, `.agents/skills/backend-dev-flow/SKILL.md` (Authorization summary), `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md` (A01 row), `.agents/skills/backend-dev-flow/references/rules/security.md`, `.agents/skills/backend-dev-flow/references/rules/testing.md`, `.agents/skills/backend-auth/SKILL.md`, `.agents/skills/backend-auth/references/rbac.md`, `.agents/skills/backend-security-review/SKILL.md`, `.agents/skills/backend-code-review/SKILL.md`, `.agents/skills/backend-testing/SKILL.md`, `.agents/skills/backend-endpoint/SKILL.md`, `.agents/skills/backend-module/SKILL.md`, `.agents/skills/backend-module/templates/05-handlers-routes-mod.md`, `.agents/skills/backend-module/templates/06-tests.md`, `.agents/skills/frontend-security-review/SKILL.md`, `docs/testing/api-integration.md`, `.agents/skills/frontend-auth/SKILL.md`, `.agents/skills/frontend-dev-flow/references/rules.md` | `backend-auth`, `lessons-learned` | S01, T02, FS01 | `grep -rn -e "authenticated-only" -e "self-service" -e "S01 exception" AGENTS.md .agents/skills docs/conventions docs/testing` shows the second exception next to every copy of the first (the hit in `lessons-learned/references/review-lessons.md` is history and stays as it is); `grep -rn -e "every route" -e "Every route" AGENTS.md .agents/skills docs/conventions docs/testing`: each hit that states S01 as a rule names the exceptions or points to S01 in `rules/security.md` (see N5); sentence length per the writing standard | – |
| T2 | be | auth | `scripts/check-security-quality.ts`, `scripts/__tests__/check-security-quality.test.ts` | `backend-auth`, `backend-testing` | S01 (BSEC001) | `bun test scripts/__tests__/check-security-quality.test.ts` (fails first: an allowlisted `GET /` passes; in the same file a write and a `GET /:id` without a permission still fail; a `GET /` in a file off the list still fails) | T1 |
| T3 | be | endpoint | `apps/api/src/modules/application/master/unit/unit.route.ts`, `apps/api/src/test/master/unit/unit.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, T02, A01 | `bun run --cwd apps/api test src/test/master/unit/` (fails first: a non-system token without a permission gets 200 on the list; 401 without a token on each of the six unit endpoints: `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `DELETE /bulk`, `DELETE /:id`; 403 stays on `GET /:id` and the writes) | T2 |
| T5 | be | shared contract | `packages/shared/src/master/unit/unit.schema.ts`, `unit.schema.test.ts`, `packages/shared/src/master/fg-category/fg-category.schema.ts`, `fg-category.schema.test.ts`, `packages/shared/src/master/rm-category/rm-category.schema.ts`, `rm-category.schema.test.ts` | `backend-endpoint`, `backend-testing` | H03, S22 | `bun test src/master/unit src/master/fg-category src/master/rm-category` in `packages/shared` (fails first: a 101-character `search` passes); `bun run --cwd packages/shared gate`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun run check:parity` | T3 |
| T4 | docs | docs | `docs/modules/master/unit/README.md`, `docs/modules/master/unit/api.md`, `docs/modules/master/unit/ui.md`, `docs/modules/README.md` (index line), `docs/testing/master-unit-global-read-fe-uit.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (unit folder description), `docs/lessons/` (UIT screenshot lesson), `docs/plans/2026-11-13-master-unit-global-read.md` (ledger) | `module-documentation`, `lessons-learned` | – | the README has a `SOP decisions` row for S01 (global lookup read, N1) and an `Abuse cases` table whose rows name their T3 tests: no token → 401; a token without a permission reads the list (allowed by decision) and still gets 403 on `GET /:id` and the writes; links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; runs before the last CODE review | T5 |

Notes:

- N1: S01 exception "global lookup read". A `GET` list route of a master lookup that holds only
  reference names (unit, size, category) has no `requirePerm`. It stays behind `authenticate` and
  `requireActive`. Its route test proves 401 and a 200 for a non-system token without a
  permission; it has no 403 test. A new route joins the exception only with an owner decision
  and a line in the allowlist of N2.
- N2: `BSEC001` allowlist `GLOBAL_LOOKUP_READ_ROUTES` in `scripts/check-security-quality.ts`:
  the route files of `master/unit`, `master/size`, `master/fg-category`, and
  `master/rm-category`. In a listed file only the `.get("/", ...)` registration is exempt. Every
  other registration in that file still needs `requirePerm` or `requireAnyPerm`.
- N4: `docs/modules/master/unit/` documents this change, as `docs/modules/rbac/` does for its
  features. It has no `data.md`: the change touches no model, and the README links the legacy
  docs for the `Unit` model. `ui.md` lists the screens that call the list and the guard that
  stays (N3). The UIT document holds the browser cases for the RM list filter and the FG form
  with an account that has no `master:unit:read`; a case not run is marked `not run`.
- N5: the "every route" sentences that state S01 as a rule get the exception or a pointer to
  S01. Sentences about one route kind stay as they are, because no global lookup read is of that
  kind: sub-routes (`rbac.md` row on preview and status, `anti-patterns.md` parent router),
  `import-pipeline/SKILL.md`, `sheet-sync/references/backend.md`, and `bodyLimit` (S06).
- N6: T5 comes from the be security review (finding 1, 2026-11-13). The user chose to fix it on
  this branch. `search` of the three lookup query schemas gets `.max(100)`, as
  `charge-category.schema.ts:10` has. `QuerySizeSchema` has no `search`.
- N3: the frontend keeps the `master.unitRead` route guard and sidebar entry of the unit
  management screen. The screen also calls `GET /:id` and the writes.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | claude:claude-opus-5-5 (this session) | `bugfix/fg-list-pinned-columns` | `packages/shared/src/master/{unit,fg-category,rm-category}/` (T5), `scripts/check-security-quality.ts`, `scripts/__tests__/check-security-quality.test.ts`, `apps/api/src/modules/application/master/unit/`, `apps/api/src/test/master/unit/` | `apps/web/`, other `packages/` paths |
| docs | plan owner (this session) | `bugfix/fg-list-pinned-columns` | `AGENTS.md`, the `.agents/skills/` files of T1, `docs/testing/api-integration.md`, `docs/modules/master/unit/`, `docs/modules/README.md`, `docs/testing/master-unit-global-read-fe-uit.md`, the Postman collection, `docs/lessons/`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution, user decision 2026-11-13)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-fable-5-2`
- Doc reviewer: `codex:gpt-6-luna` (effort high)
- Main executor (contract + be): `claude:claude-opus-5-5` (user decision 2026-11-13: Opus, not Fable)
- Parallel executors (fe, be-<module>, or `none`): `none`
- Code reviewer: `codex:gpt-6-luna` (effort medium); the whole-branch CODE review also covers `939eb284` (FG default pins)
- Review cap: 5 (CODE). PLAN: the user removed the cap on 2026-11-13 ("sampai approved") after round 5
- Finish: `push + draft PR + CI check`
- GitHub tracking: `no` (progress comments on issue #256)
- Team mode: `solo`
- Contract SHA: `n/a`
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `d3b9e6c4` (plan approved; PLAN review r6 APPROVED)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): be → `flamboyan_fgpin256`, `flamboyan_fgpin256_test`, `REDIS_DB` 9 (dev) and 10 (test), API :3000, Vite :3001

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| baseline | – | claude:claude-opus-5-5 | 5a6b5ed1 | `bun run --cwd apps/api test src/test/master/unit/`; `bun test scripts/__tests__/check-security-quality.test.ts` | 0; 0 | 13 pass; 23 pass |
| build | T1 | claude:claude-opus-5-5 | 5a6b5ed1 → 331d408b | `grep -rn -e "authenticated-only" -e "self-service" -e "S01 exception" ...`; `grep -rn -e "every route" ...`; `lessons.ts check` | 0 | every S01 copy names the global lookup read; other every-route hits are one route kind (N5); lessons ok. No lesson: L005 covers the many copies |
| build | T2 | claude:claude-opus-5-5 | 331d408b → 051f4b23 | `bun test scripts/__tests__/check-security-quality.test.ts` | 1 → 0 | RED: 2 fail (GET / flagged in an allowlisted file); GREEN: 26 pass. No lesson |
| build | T3 | claude:claude-opus-5-5 | 051f4b23 → d32bd886 | `bun run --cwd apps/api test src/test/master/unit/`; `bun run check:security -- --base origin/main`; `bun run --cwd apps/api typecheck` | 1 → 0; 0; 0 | RED: list 403 for a token without a permission; GREEN: 15 pass (401 on six endpoints, 403 on detail and writes); security-quality PASS; tsc clean. No lesson |
| security | be | claude:claude-opus-5-5 | d32bd886 | `backend-security-review`; `bun run check:security -- --base origin/main` | 0 | `docs/reviews/2026-11-13-master-unit-global-read-be-security.md`: 1 low finding open (search max length), PASS |
| build | T5 | claude:claude-opus-5-5 | 24085a3a → 2e51b69a | `bun test src/master/unit src/master/fg-category src/master/rm-category` (shared); `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun run check:parity` | 1 → 0; 0; 0; 0 | RED: 3 fail (101-character search passes); GREEN: 8 pass; shared gate 1296 pass; typecheck 3 tasks ok; parity 0 error. No lesson |
| build | T4 | claude:claude-opus-5-5 | 2e51b69a → 1e0090b7 | `bun run --cwd apps/api postman:validate`; `lessons.ts check`; browser UIT U-01–U-03 | 0; 0; 0 | JSON valid; lessons ok; UIT 3 of 3 pass. Lesson L152 (UIT screenshot judged without the scroll position); its guard line went to `frontend-testing` SKILL.md, outside the T4 file list |
| review | branch | codex:gpt-6-luna | 1ffabbc4 | CODE r1, slices code and docs | REVISE | `docs/reviews/2026-11-13-fg-list-pinned-columns-code-branch-r1.md`: 1 medium (default pins on a narrow viewport after a wide visit), 2 low; all accepted |
| fix | review r1 | claude:claude-opus-5-5 | 1ffabbc4 → d9b3b51d | `bun run --cwd apps/web test:logic src/test/components/table/`; `bun run --cwd apps/web check`; `verify-greps.ts --include-ui`; browser 1440/390/1440 | 1 → 0; 0; 0; 0 | RED 4 fail; GREEN 33 pass; check ok; greps no hit; pins hidden on 390 px. No lesson: one review finding, fixed with tests |
| review | branch | codex:gpt-6-luna | d9b3b51d | CODE r2 (fix scope) | REVISE | `docs/reviews/2026-11-13-fg-list-pinned-columns-code-branch-r2.md`: F1 (old marker "1") rejected with git evidence |
| review | branch | codex:gpt-6-luna | e5b05eb2 | CODE r3 | APPROVED | `docs/reviews/2026-11-13-fg-list-pinned-columns-code-branch-r3.md` |
| verify | be | claude:claude-opus-5-5 | d9b3b51d | `bun run check:bun`; `bun run --cwd apps/api gate`; `SEED_TARGET_DB=flamboyan_fgpin256_test bun run --cwd apps/api test` | 0; 0; 0 | 5377 pass, 0 fail |
