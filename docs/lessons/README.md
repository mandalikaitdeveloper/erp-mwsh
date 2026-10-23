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

## Index

| ID | Date | Area | Rule | Keywords | Status |
|---|---|---|---|---|---|
| L001 | 2026-10-20 | database | Keep a reference-schema element only when the feature reads it; record each decision in data.md. | reference, schema, normalization, copy, data.md | active |
| L002 | 2026-10-20 | review | Split a cross-model review into slices of at most 30 files, read in parts of 150 lines. | codex, BLOCKED, truncated, slice, review prompt | active |
| L003 | 2026-10-20 | review | List deleted files apart from the slice files, and write the record of round N before round N+1 names it. | codex, BLOCKED, missing file, deleted, review record | active |
| L004 | 2026-10-20 | review | Treat BLOCKED with zero findings as unread, fix the author-side cause, and run the slice again. | BLOCKED, approval, review, zero findings | active |
| L005 | 2026-10-20 | docs | Before you change a rule, grep its id and key phrase repo-wide, and change every hit together. | S01, T02, FS01, checklist, rule change, grep | active |
| L006 | 2026-10-20 | review | After a fix, review again only the slice with the changed files; record slice, round, and commit. | approval, commit, slice, round, re-review | active |
| L007 | 2026-10-20 | process | Before the security gate, map every business rule to a test name; a rule with no test is not implemented. | business rule, BR, test map, coverage, plan | active |
| L008 | 2026-10-20 | shell | For a multi-line or quoted edit, write a small Python script with an exact-match assert instead of sed. | sed, macOS, heredoc, backtick, python, edit | active |
| L009 | 2026-10-20 | process | When the test comes after the code, break the code once and see the test fail. | RED, mutation, test after code, TDD, ledger | active |
| L010 | 2026-10-20 | frontend | Never use a title attribute as a tooltip in features or routes; use CSS truncation or shadcn Tooltip. | title, tooltip, DS-N02, verify-greps, native control | active |
| L011 | 2026-10-20 | shell | To wait for a file or a process, run one background command with an until loop; never chain sleep calls. | sleep, blocked, until, background, wait, codex | active |
| L012 | 2026-10-20 | review | Propose effort high for a cross-model review that reports every finding in one reply; then verify only the fix diff. | review loop, rounds, effort, all findings, verification | active |
| L013 | 2026-10-20 | process | Commit a skill or agent-doc edit, then start a new agent session before you use it. | skill, stale, session, reload, worker, reviewer | active |
| L014 | 2026-10-20 | database | Declare every index that Prisma can express in schema.prisma, and read each migration.sql for DROP INDEX. | DROP INDEX, migrate dev, drift, partial unique, trigram, schema.prisma | active |
| L015 | 2026-10-20 | frontend | In a browser check, wait for a visible element or a URL, never for networkidle. | networkidle, playwright, vite, browser_session, timeout | active |
| L016 | 2026-10-20 | tooling | Give `codex exec` its prompt from a file on stdin, as the transports reviewer row shows; never leave stdin open. | codex, stdin, hang, background, review | active |
| L017 | 2026-10-20 | frontend | Never call toLocaleString() or Intl.NumberFormat() without a locale; use formatNumber or formatQuantity from lib/utils. | toLocaleString, Intl.NumberFormat, locale, id-ID, thousands, separator, formatNumber | active |
| L018 | 2026-10-20 | frontend | Before you report a UI change, compare the screenshot with the mockup the user chose, cell by cell. | screenshot, mockup, header | active |
| L019 | 2026-10-20 | shell | Run plain git commit; never pass -c core.hooksPath. The repo has no Git hooks. | git, commit, hooksPath, permission, denied, hooks | active |
| L020 | 2026-10-21 | review | Before you launch a reviewer, ask the user for its CLI, model, and effort; propose defaults. | reviewer, model, effort, provider, codex, ask | active |
| L021 | 2026-10-22 | database | Write migration tests against the real migrated tables, never against tables the test creates itself. | migration, test, schema, roles, permissions | active |
| L022 | 2026-10-22 | review | Check each fix disposition against the approved business rules before dispatch; a conflict goes to the user. | disposition, business-rule, review, BR12, orchestrator | active |
| L023 | 2026-10-22 | process | Before a data step, state the exact target database (dev, test, or production) and never assume one. | database, production, dev, env, target | active |
| L024 | 2026-10-22 | tooling | Run the API build in a new worktree before the web typecheck; missing dist gives false errors. | typecheck, worktree, dist, rpc, baseline | active |
| L025 | 2026-10-22 | process | Inspect a worker after 15 minutes without commit, file change, or output; relaunch only a proven stall. | worker, stall, heartbeat, agy, background | active |
| L026 | 2026-10-22 | process | Before you sum two stock sources, ask where a received item is booked and how it moves. | stock, paired, FG, RM, tester, anchor, BR8, double count | active |
| L027 | 2026-10-22 | frontend | In a jsdom test with a long option list, wait on the option count before a role query by name. | jsdom, findByRole, timeout, vitest, option, slow | active |
| L028 | 2026-10-23 | tooling | When a build reads a gitignored env file, list it as a Turbo task input and its vars as env. | turbo, cache, env, vite, build, inputs | active |
| L029 | 2026-10-23 | backend | Run targeted API tests with the package timeout: `bun test --serial --timeout 60000 <files>`. | bun test, timeout, hook, remote, test database, flaky | active |
| L030 | 2026-10-23 | frontend | When a change removes or disables working behavior, ask the user first or keep the behavior. | regression, trade-off, drag, reorder, feature loss | active |
| L031 | 2026-10-23 | backend | Never start a second test run on a database and Redis pair while a suite runs there. | bun test, parallel, test database, REDIS_DB, setup, flaky | active |
| L032 | 2026-10-23 | process | Write the lesson in the same commit as its fix, never batched at branch-finish. | lesson, branch-finish, incident, review, finding | active |
| L033 | 2026-10-23 | process | While fixing, run affected tests and tsc only; run the full gate once, after the last review round. | gate, frontend-verify, backend-verify, test:ui, bounded, slow | active |
| L034 | 2026-10-23 | backend | Never add a key to a .strict() response schema that a deployed client parses; add a new field elsewhere. | strict, response, schema, H06, old-client, contract | active |
| L035 | 2026-10-23 | frontend | Build an idempotent request body only from user input and fixed values, never from new Date() per render. | idempotency_key, retry, new-Date, payload, FS10, render | active |
| L036 | 2026-10-23 | backend | Hold a lock until every racing request waits, then release; prove the test by removing the guard. | race, Promise.all, barrier, lock, T07, mutation | active |
