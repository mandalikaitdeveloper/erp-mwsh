# Lessons learned

Mistakes and incidents that must not repeat, one rule each. Written by the `lessons-learned`
skill; read before work starts (`feature-context-load`, the dev-flow preflights, `bug-fix`, and
every cross-model review). Each lesson also lives where the next agent meets it: a skill step, a
rule row, a template, or a check. This index is the map. A row with status `folded → <file>`
has no entry file any more: its rule now lives in that file (`lessons-learned` → Fold).

L001 to L011 were adopted from an earlier project and keep only the rules that apply to this
stack. They describe this repo only; ignore any other project.

Find: `bun .agents/skills/lessons-learned/scripts/lessons.ts find <keyword> ...`
Check: `bun .agents/skills/lessons-learned/scripts/lessons.ts check`
Audit (before a fold): `bun .agents/skills/lessons-learned/scripts/lessons.ts audit`

## Menu search identifier migration

The 2026-11-05 main sync preserved existing main identifiers and renumbered three menu search lessons.
Historical menu search review replies and ledger rows retain their original identifiers.

| Historical menu search ID | Current ID | Topic |
|---|---|---|
| L073 | L078 | Search result preloading |
| L074 | L079 | Package script runtimes |
| L075 | L080 | Command accessible labels |

## Index

| ID | Date | Area | Rule | Keywords | Status |
|---|---|---|---|---|---|
| L001 | 2026-10-20 | database | Keep a reference-schema element only when the feature reads it; record each decision in data.md. | reference, schema, normalization, copy, data.md | folded → .agents/skills/backend-database/references/schema-design.md |
| L002 | 2026-10-20 | review | Split a cross-model review into slices of at most 30 files, read in parts of 150 lines. | codex, BLOCKED, truncated, slice, review prompt | folded → .agents/skills/lessons-learned/references/review-lessons.md |
| L003 | 2026-10-20 | review | List deleted files apart from the slice files, and write the record of round N before round N+1 names it. | codex, BLOCKED, missing file, deleted, review record | folded → .agents/skills/lessons-learned/references/review-lessons.md |
| L004 | 2026-10-20 | review | Treat BLOCKED with zero findings as unread, fix the author-side cause, and run the slice again. | BLOCKED, approval, review, zero findings | folded → .agents/skills/lessons-learned/references/review-lessons.md |
| L005 | 2026-10-20 | docs | Before you change a rule, grep its id and key phrase repo-wide, and change every hit together. | S01, T02, FS01, checklist, rule change, grep | folded → .agents/skills/lessons-learned/references/review-lessons.md |
| L006 | 2026-10-20 | review | After a fix, review again only the slice with the changed files; record slice, round, and commit. | approval, commit, slice, round, re-review | folded → .agents/skills/lessons-learned/references/review-lessons.md |
| L007 | 2026-10-20 | process | Before the security gate, map every business rule to a test name; a rule with no test is not implemented. | business rule, BR, test map, coverage, plan | folded → .agents/skills/feature-plan/SKILL.md |
| L008 | 2026-10-20 | shell | For a multi-line or quoted edit, write a small Python script with an exact-match assert instead of sed. | sed, macOS, heredoc, backtick, python, edit | folded → docs/ai-development-flow.md |
| L009 | 2026-10-20 | process | When the test comes after the code, break the code once and see the test fail. | RED, mutation, test after code, TDD, ledger | folded → docs/conventions/testing-policy.md |
| L010 | 2026-10-20 | frontend | Never use a title attribute as a tooltip in features or routes; use CSS truncation or shadcn Tooltip. | title, tooltip, DS-N02, verify-greps, native control | folded → .agents/skills/frontend-ui/SKILL.md |
| L011 | 2026-10-20 | shell | To wait for a file or a process, run one background command with an until loop; never chain sleep calls. | sleep, blocked, until, background, wait, codex | folded → docs/ai-development-flow.md |
| L012 | 2026-10-20 | review | Propose effort high for a cross-model review that reports every finding in one reply; then verify only the fix diff. | review loop, rounds, effort, all findings, verification | folded → .agents/skills/lessons-learned/references/review-lessons.md |
| L013 | 2026-10-20 | process | Commit a skill or agent-doc edit, then start a new agent session before you use it. | skill, stale, session, reload, worker, reviewer | folded → AGENTS.md |
| L014 | 2026-10-20 | database | Declare every index that Prisma can express in schema.prisma, and read each migration.sql for DROP INDEX. | DROP INDEX, migrate dev, drift, partial unique, trigram, schema.prisma | folded → .agents/skills/backend-database/SKILL.md |
| L015 | 2026-10-20 | frontend | In a browser check, wait for a visible element or a URL, never for networkidle. | networkidle, playwright, vite, browser_session, timeout | folded → .agents/skills/frontend-testing/references/patterns.md |
| L016 | 2026-10-20 | tooling | Give `codex exec` its prompt from a file on stdin, as the transports reviewer row shows; never leave stdin open. | codex, stdin, hang, background, review | folded → .agents/skills/lessons-learned/references/review-lessons.md |
| L017 | 2026-10-20 | frontend | Never call toLocaleString() or Intl.NumberFormat() without a locale; use formatNumber or formatQuantity from lib/utils. | toLocaleString, Intl.NumberFormat, locale, id-ID, thousands, separator, formatNumber | folded → .agents/skills/frontend-ui/SKILL.md |
| L018 | 2026-10-20 | frontend | Before you report a UI change, compare the screenshot with the mockup the user chose, cell by cell. | screenshot, mockup, header | folded → .agents/skills/frontend-verify/SKILL.md |
| L019 | 2026-10-20 | shell | Run plain git commit; never pass -c core.hooksPath. The repo has no Git hooks. | git, commit, hooksPath, permission, denied, hooks | folded → .agents/skills/start-feature/SKILL.md |
| L020 | 2026-10-21 | review | Before you launch a reviewer, ask the user for its CLI, model, and effort; propose defaults. | reviewer, model, effort, provider, codex, ask | folded → .agents/prompt-review.md |
| L021 | 2026-10-22 | database | Write migration tests against the real migrated tables, never against tables the test creates itself. | migration, test, schema, roles, permissions | folded → .agents/skills/backend-database/SKILL.md |
| L022 | 2026-10-22 | review | Check each fix disposition against the approved business rules before dispatch; a conflict goes to the user. | disposition, business-rule, review, BR12, orchestrator | folded → .agents/skills/orchestrator/references/review-loop.md |
| L023 | 2026-10-22 | process | Before a data step, state the exact target database (dev, test, or production) and never assume one. | database, production, dev, env, target | folded → docs/ai-development-flow.md |
| L024 | 2026-10-22 | tooling | Run the API build in a new worktree before the web typecheck; missing dist gives false errors. | typecheck, worktree, dist, rpc, baseline | folded → .agents/skills/orchestrator/references/transports.md |
| L025 | 2026-10-22 | process | Inspect a worker after 15 minutes without commit, file change, or output; relaunch only a proven stall. | worker, stall, heartbeat, agy, background | folded → .agents/skills/orchestrator/SKILL.md |
| L026 | 2026-10-22 | process | Before you sum two stock sources, ask where a received item is booked and how it moves. | stock, paired, FG, RM, tester, anchor, BR8, double count | folded → .agents/skills/feature-design/SKILL.md |
| L027 | 2026-10-22 | frontend | In a jsdom test with a long option list, wait on the option count before a role query by name. | jsdom, findByRole, timeout, vitest, option, slow | folded → .agents/skills/frontend-testing/references/patterns.md |
| L028 | 2026-10-23 | tooling | When a build reads a gitignored env file, list it as a Turbo task input and its vars as env. | turbo, cache, env, vite, build, inputs | folded → .agents/skills/frontend-verify/SKILL.md |
| L029 | 2026-10-23 | backend | Run targeted API tests with the package timeout: `bun test --serial --timeout 60000 <files>`. | bun test, timeout, hook, remote, test database, flaky | folded → .agents/skills/backend-testing/SKILL.md |
| L030 | 2026-10-23 | frontend | When a change removes or disables working behavior, ask the user first or keep the behavior. | regression, trade-off, drag, reorder, feature loss | folded → .agents/skills/frontend-dev-flow/references/rules.md |
| L031 | 2026-10-23 | backend | Never start a second test run on a database and Redis pair while a suite runs there. | bun test, parallel, test database, REDIS_DB, setup, flaky | folded → .agents/skills/feature-execute/SKILL.md |
| L032 | 2026-10-23 | process | Write the lesson in the same commit as its fix, never batched at branch-finish. | lesson, branch-finish, incident, review, finding | folded → .agents/skills/lessons-learned/SKILL.md |
| L033 | 2026-10-23 | process | While fixing, run affected tests and tsc only; run the full gate once, after the last review round. | gate, frontend-verify, backend-verify, test:ui, bounded, slow | folded → docs/conventions/testing-policy.md |
| L034 | 2026-10-23 | backend | Never add a key to a .strict() response schema that a deployed client parses; add a new field elsewhere. | strict, response, schema, H06, old-client, contract | folded → .agents/skills/backend-dev-flow/references/rules.md |
| L035 | 2026-10-23 | frontend | Build an idempotent request body only from user input and fixed values, never from new Date() per render. | idempotency_key, retry, new-Date, payload, FS10, render | folded → .agents/skills/frontend-security-review/SKILL.md |
| L036 | 2026-10-23 | backend | Hold a lock until every racing request waits, then release; prove the test by removing the guard. | race, Promise.all, barrier, lock, T07, mutation | folded → .agents/skills/backend-testing/references/integrity.md |
| L037 | 2026-10-24 | tooling | Write Depends as comma-separated task ids; the board parser expands ranges and warns on other tokens. | mermaid, board, depends, range, lexical, design-board | folded → .agents/skills/feature-plan/SKILL.md |
| L038 | 2026-10-26 | process | In the roster question, offer an executor per track with model, cost cap, and permission flag before the plan. | roster, executor, inline, pipeline, agy, budget, start-feature | folded → .agents/skills/start-feature/SKILL.md |
| L039 | 2026-10-26 | process | Before a worker launch, check each ownership path in its spec with ls; a wrong path blocks a needed fix. | worker, spec, ownership, path, dispatch, orchestrator | folded → .agents/skills/orchestrator/references/worker-spec.md |
| L040 | 2026-10-26 | backend | Lowercase a UUID before you compare or sort it against a value that PostgreSQL returned. | uuid, case, lowercase, idempotency_key, createManyAndReturn, ledger | folded → .agents/skills/backend-database/references/queries.md |
| L041 | 2026-10-26 | backend | When a change relaxes a stored invariant, grep @erp/shared response schemas for the old bound and relax them too. | invariant, negative, min-zero, response, schema, BR19, 502 | folded → .agents/skills/backend-endpoint/SKILL.md |
| L042 | 2026-10-26 | backend | In a race test, start a Prisma query with .then() before you wait for its lock. | PrismaPromise, lazy, executeRaw, race, lockWaiters, timed out | folded → .agents/skills/backend-testing/references/integrity.md |
| L043 | 2026-10-26 | tooling | In a script that imports a service, close Redis and Prisma before exit, and run it with a time limit. | script, hang, redis, closeRedisConnection, timeout, macOS, perl alarm | folded → docs/ai-development-flow.md |
| L044 | 2026-10-26 | tooling | When a script appends to a tracked JSON file, keep its escape style; the diff must only add lines. | postman, json, ensure_ascii, escape, diff, collection | folded → .agents/skills/module-documentation/SKILL.md |
| L045 | 2026-10-26 | backend | After locking ids from an earlier unlocked read, check that every id came back; answer 404 for the missing ones. | FOR UPDATE, deleted, P2003, foreign key, race, read then lock | folded → .agents/skills/backend-database/references/queries.md |
| L046 | 2026-10-26 | docs | Before a guide tells an operator to run an ERP action, read its validators; the step must pass them. | runbook, cutover, guide, validator, correction window, import | folded → .agents/skills/module-documentation/SKILL.md |
| L047 | 2026-10-26 | frontend | For a Radix size variable, use style={{ width: "var(--radix-...)" }} like the shared form components, not w-[--x]. | tailwind 4, popover, radix-popover-trigger-width, arbitrary value, width, css variable | folded → .agents/skills/frontend-ui/SKILL.md |
| L048 | 2026-10-26 | backend | Name an integration record by its business code (outlet code, FG code); lock it while a client uses it. | slug, code, identifier, integration, contract, outlet, sku, user policy | folded → .agents/skills/feature-design/SKILL.md |
| L049 | 2026-10-26 | backend | Never pass a request field straight into a Prisma where; an undefined value drops the filter and matches any row. | prisma, undefined, where, findFirst, filter, rename | folded → .agents/skills/backend-database/references/queries.md |
| L050 | 2026-10-26 | backend | Write test hooks as async functions that await each Prisma call; never return the Prisma query from an arrow. | bun test, beforeEach, afterEach, prisma, thenable, lazy, cleanup | folded → .agents/skills/backend-testing/SKILL.md |
| L051 | 2026-10-26 | backend | Before adding a database-read authorization check, grep the tests for fake actor emails and seed them first. | authorization, actor, email, fixture, approver, legacy tests, is_system, RequestUser | folded → .agents/skills/backend-auth/SKILL.md |
| L052 | 2026-10-27 | process | Ask every user question as a choice with a recommended first option; use the CLI choice tool when present. | question, choice, AskUserQuestion, roster, batch, options, start-feature | folded → docs/ai-development-flow.md |
| L053 | 2026-10-27 | tooling | For a browser check, set VITE_API_URL to the API origin and serve the web on a CORS_ORIGINS port. | proxy, vite, nitro, cors, ipv6, browser, VITE_API_URL, login | folded → .agents/skills/frontend-testing/SKILL.md |
| L054 | 2026-10-27 | frontend | Mark a limited-permission UIT case browser-not-run when only a super-admin session ran; the bypass proves nothing. | uit, browser, super-admin, is_system, bypass, precondition, evidence, permission | folded → .agents/skills/frontend-testing/SKILL.md |
| L055 | 2026-10-27 | process | Before a plan, grep tests outside the module for each renamed label or removed symbol; give each hit an owner. | ownership, plan, test, label, sidebar, forecast, removal, fixture | folded → .agents/skills/feature-plan/SKILL.md |
| L056 | 2026-10-27 | process | Run merges and fast-forwards in the orchestrator before a worker launch; a worker spec never asks for git merge. | worker, spec, git, merge, permission, allowedTools, claude | folded → .agents/skills/orchestrator/references/worker-spec.md |
| L057 | 2026-10-28 | frontend | Print in a noopener host tab; never script-print a document.write popup that shares the ERP tab's browsing context group. | print, popup, window.open, noopener, document.write, freeze, low-spec, print-host | folded → .agents/skills/print-report/SKILL.md |
| L058 | 2026-10-28 | tooling | Give the dev API dummy S3 settings before a browser check on a restored production dump; /me presigns avatars. | browser, s3, presign, avatar, me, 500, restore, dump, login | folded → .agents/skills/frontend-testing/SKILL.md |
| L059 | 2026-10-28 | frontend | Resolve a cross-tab handoff only on the receiver's receipt; a BroadcastChannel postMessage proves no delivery. | broadcastchannel, postMessage, receipt, handoff, print-host, timeout, race | folded → .agents/skills/print-report/references/frontend.md |
| L060 | 2026-10-28 | frontend | Give every sidebar item whose url redirects to another path an activeOn rule for the target path. | sidebar, active, aria-current, redirect, activeOn, menu, route, purchase | folded → .agents/skills/frontend-ui/SKILL.md |
| L061 | 2026-10-28 | database | Before you add a lock, grep every writer of that table and fit all of them into one order. | lock, deadlock, D14, writer, order, advisory, review | folded → .agents/skills/backend-database/SKILL.md |
| L062 | 2026-10-28 | process | Keep per-endpoint error tables and per-AC test lists in the plan; module docs name rules and contracts. | design, review, loop, rounds, module-docs, plan, detail, error-table | folded → .agents/skills/feature-design/SKILL.md |
| L063 | 2026-11-02 | tooling | While a full API suite runs, start no other `bun test` in `apps/api` except an `ARCH_ONLY=1` run. | bun test, preload, resetDatabase, flushRedis, serial, full suite, test database | folded → .agents/skills/backend-testing/SKILL.md |
| L064 | 2026-11-02 | tooling | Pin every dependency specifier in `package.json` to a version; never commit `latest`. | bun.lock, frozen-lockfile, latest, CI, sop-gate, drift, dependency, pin | folded → .agents/skills/backend-verify/SKILL.md |
| L065 | 2026-11-02 | tooling | While CI cannot run, also run the arch gate without env files and the migration suite before a PR. | CI, billing, sop-gate, backend-migration, ARCH_ONLY, env, postgres 16, SQLSTATE, drift | folded → .agents/skills/branch-finish/SKILL.md |
| L066 | 2026-11-02 | database | Pin `prisma`, `@prisma/client`, and `@prisma/adapter-pg` to one exact version; upgrade them on their own. | prisma, upgrade, P2002, meta, driverAdapterError, constraint, isPrismaUniqueErrorOn, audit | folded → .agents/skills/backend-database/SKILL.md |
| L067 | 2026-11-03 | tooling | Run the local apps/api gate with NODE_OPTIONS=--max-old-space-size=8192; the default heap aborts typecheck. | typecheck, OOM, SIGABRT, max-old-space-size, NODE_OPTIONS, gate, heap | folded → AGENTS.md |
| L068 | 2026-11-03 | review | Open every AGY reviewer spec with a rule that forbids shell tools; a denied command ends the run empty. | agy, headless, jetski, reviewer, shell, auto-denied, no output, plan | folded → .agents/prompt-review.md |
| L069 | 2026-11-03 | tooling | Never run another suite beside the full API test; arch N1 times out under parallel load. | N1, check:arch, timeout, arch, parallel, approved-suffix, full-suite | folded → .agents/skills/backend-verify/SKILL.md |
| L070 | 2026-11-03 | review | Run AGY reviewers with plan mode, sandbox restrictions, and a no-shell prompt after verifying write refusal. | agy, reviewer, plan, sandbox, run_command, read-only | active |
| L071 | 2026-11-03 | tooling | Give a headless worker database URLs without a query string; zsh globs the ? and the exact allow rule fails. | zsh, glob, DATABASE_URL, allowedTools, worker, prisma, migrate | active |
| L072 | 2026-11-03 | database | Run migrate dev --create-only once per phase; create a data-only migration folder by hand, never by a second call. | migrate, create-only, checksum, drift, data-only, migration | active |
| L073 | 2026-11-04 | frontend | When a master list splits per permission key, update every frontend picker and filter that reads it. | supplier, fragrance, picker, permission, 403, rbac, master | active |
| L074 | 2026-11-05 | frontend | After you change the hooks a component calls, run every test file that renders it, in any folder. | vi.mock, hook, test:ui, scoped, QueryClient, stale-mock | active |
| L075 | 2026-11-05 | tooling | In a ts-morph convention rule, resolve types and symbols through the type checker, never by source text. | ts-morph, check-conventions, R011, alias, type checker, TransactionClient, symbol | active |
| L076 | 2026-11-05 | frontend | Reject selection callbacks after a dialog starts closing, even while its exit animation retains the content. | dialog, animation, selection, navigation, duplicate, radix | active |
| L077 | 2026-11-05 | docs | Reconcile verification summaries against the latest observed implementation before requesting code review. | evidence, verification, status, history, summary, review | active |
| L078 | 2026-11-04 | frontend | Disable intent preloading for searchable navigation results when selection alone should load destination data. | menu, search, preload, router, navigation | active |
| L079 | 2026-11-04 | tooling | Use a supported child runtime for each package script; Bun's launcher does not override executable shebangs. | bun, shebang, runtime, prisma, build, vitest | active |
| L080 | 2026-11-04 | frontend | Set the command root and list labels through their label props; verify accessible names with real primitives. | cmdk, accessibility, label, command | active |
| L081 | 2026-11-05 | backend | In a test, restore every fixture field that a prefix cleanup uses to find its rows, in finally. | cleanup, prefix, fixture, barcode, afterEach, P2003, cascade, bun test | active |
| L082 | 2026-11-05 | database | Before you list callers of a Prisma compound unique key, confirm the model of each call; key names repeat. | rm_id_month_year, compound key, findUnique, callers, blast radius, discovery, prisma | active |
| L083 | 2026-11-05 | review | For a DESIGN or PLAN review, propose codex gpt-6.1-sol; gpt-6-luna reported findings in small batches. | reviewer, model, gpt-6.1-sol, gpt-6-luna, rounds, trickle, design review, roster | active |
| L084 | 2026-11-05 | backend | Take HTTP status codes from the backend rule catalog; ERROR_HANDLING.md:39 contradicts it on 400 versus 422. | 400, 422, ERROR_HANDLING, H05, ValidationError, BadRequestError, status code, validate | active |
| L085 | 2026-11-06 | tooling | In a non-interactive session, write migration.sql with prisma migrate diff against the fully migrated track database. | migrate dev, create-only, non-interactive, migrate diff, from-config-datasource, orchestrator, O4 | active |
| L086 | 2026-11-06 | tooling | Run every Prisma CLI command from apps/api; from the repo root bunx resolves another Prisma version. | prisma, bunx, COMMAND_MOVED, migration status, apps/api, worker, cwd | active |
| L087 | 2026-11-06 | process | In O7, send a worker-code verify failure to its owner; the orchestrator never edits worker code. | orchestrator, O7, baseline, fix, dispatch, worker, independent-review | active |
| L088 | 2026-11-06 | shell | For parallel launches with xargs, call a runner script with -n 1; macOS xargs -I fails on a long command. | xargs, macOS, parallel, codex, launch, runner | active |
| L089 | 2026-11-06 | process | An fe worker runs verify-greps in its track checks; the greps also cover test files for FD05. | verify-greps, FD05, fetchQuery, worker, track-checks, fix | active |
| L090 | 2026-11-06 | tooling | Put the NODE_OPTIONS gate command on the worker allowlist; an env prefix does not match Bash(bun run *). | worker, allowlist, NODE_OPTIONS, gate, heap, permission | active |
| L091 | 2026-11-06 | database | In a worktree, migrate the .env.test database with env DATABASE_URL; test:setup always targets flamboyan_test. | test:setup, worktree, test database, migrate deploy, DATABASE_URL, flamboyan_test | active |
| L092 | 2026-11-06 | tooling | Probe a Codex worker commit in a linked worktree; workspace-write keeps .git read-only even with --add-dir. | codex, sandbox, workspace-write, git, commit, index.lock, worktree, add-dir | active |
| L093 | 2026-11-06 | review | Propose claude:opus for the fe executor; a gpt-6-luna worker stopped itself in T7 without a commit. | luna, codex, executor, worker, fe, stopped, roster, failed | active |
| L094 | 2026-11-09 | process | Copy each worker report summary into the plan ledger at once; /tmp scratch does not survive a restart. | tmp, restart, reboot, scratch, report, ledger, worker, pipeline | active |
