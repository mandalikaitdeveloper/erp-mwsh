# Lessons learned

Mistakes and incidents that must not repeat, one rule each. Written by the `lessons-learned`
skill; read before work starts (`feature-context-load`, the dev-flow preflights, `bug-fix`, and
every cross-model review). Each lesson also lives where the next agent meets it: a skill step, a
rule row, a template, or a check. This index is the map.

L001 to L011 come from the RUST-TURBO lessons and keep only the rules that apply to this stack.
Each entry names its source.

Find: `bun .agents/skills/lessons-learned/scripts/lessons.ts find <keyword> ...`
Check: `bun .agents/skills/lessons-learned/scripts/lessons.ts check`

## Index

| ID | Date | Area | Rule | Keywords | Status |
|---|---|---|---|---|---|
| L001 | 2026-10-20 | database | Keep an element of a reference schema only when the feature reads it, normalize what you keep, and record each decision in data.md. | reference, schema, normalization, copy, data.md | active |
| L002 | 2026-10-20 | review | Split a cross-model review into slices of at most 30 files, and tell the reviewer to read one file per command in parts of 150 lines. | codex, BLOCKED, truncated, slice, review prompt | active |
| L003 | 2026-10-20 | review | List deleted files apart from the slice files, and write the record of round N before round N+1 names it. | codex, BLOCKED, missing file, deleted, review record | active |
| L004 | 2026-10-20 | review | Treat BLOCKED with zero findings as unread, fix the author-side cause, and run the slice again. | BLOCKED, approval, review, zero findings | active |
| L005 | 2026-10-20 | docs | Before you change a rule, grep its id and key phrase across .agents, AGENTS.md, docs/conventions, and docs/testing, and change every hit in one commit. | S01, T02, FS01, checklist, rule change, grep | active |
| L006 | 2026-10-20 | review | After a fix, review the slice that holds the changed files again; keep the other approvals and write the slice, round, and commit table. | approval, commit, slice, round, re-review | active |
| L007 | 2026-10-20 | process | Before the security gate, map every business rule to a test name; a rule with no test is not implemented. | business rule, BR, test map, coverage, plan | active |
| L008 | 2026-10-20 | shell | For a multi-line or quoted edit, write a small Python script with an exact-match assert instead of sed. | sed, macOS, heredoc, backtick, python, edit | active |
| L009 | 2026-10-20 | process | When the test comes after the code, break the code on purpose once, see the test fail, then restore it, and say so in the ledger. | RED, mutation, test after code, TDD, ledger | active |
| L010 | 2026-10-20 | frontend | Do not add a title attribute for a tooltip in src/features or src/app; truncate with CSS or use the shadcn Tooltip (DS-N02). | title, tooltip, DS-N02, verify-greps, native control | active |
| L011 | 2026-10-20 | shell | To wait for a file or a process, run one background command with an until loop; never chain sleep calls. | sleep, blocked, until, background, wait, codex | active |
| L012 | 2026-10-20 | review | Run a cross-model review at effort high that reports every finding in one reply; then verify only the fix diff. | review loop, rounds, effort, all findings, verification | active |
| L013 | 2026-10-20 | process | After an edit to a skill or an agent doc, commit it and start a new agent session before you use the changed text. | skill, stale, session, reload, worker, reviewer | active |
| L014 | 2026-10-20 | database | Declare every index of a migration in schema.prisma, and read each generated migration.sql for an unintended DROP INDEX. | DROP INDEX, migrate dev, drift, partial unique, trigram, schema.prisma | active |
| L015 | 2026-10-20 | frontend | In a browser check, wait for a visible element or a URL, never for networkidle. | networkidle, playwright, vite, browser_session, timeout | active |
| L016 | 2026-10-20 | tooling | Give `codex exec` its prompt from a file on stdin, as the transports reviewer row shows; never leave stdin open. | codex, stdin, hang, background, review | active |
