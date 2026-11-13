# Workflow documentation review

Reviewed commit: f64ebc182e52041e0271cc7e583cf4f4eb2b1b48
Reviewer: Claude Code 2.1.311, Sonnet, high
Stage: DESIGN
Issue: #290

## Read-only probe

The new session exposed only Read, Grep, and Glob. Write and Bash were unavailable.
No probe file existed after the run.

## Reviewer reply

Verdict: APPROVED

Summary: Commit f64ebc18 fixes the recovery rows in `.agents/skills/backend-verify/SKILL.md` as issue #290 asks. The command in the rows matches the three repo sources: flow §6.4, `start-feature`, and `package.json`. I found no high or medium finding, only two low ones. Approval applies to f64ebc18 only.

Findings:

1. **Low** — `.agents/skills/backend-verify/SKILL.md:74`. The citation `(D01, L091)` follows "Never edit an applied migration". L091 is the lesson about `test:setup` targeting `flamboyan_test`, not about editing migrations. The reader may link the lesson to the wrong clause.
   - Evidence: `docs/lessons/README.md:121` defines L091 as "In a worktree, migrate the .env.test database with env DATABASE_URL; test:setup always targets flamboyan_test."
   - Fix: Move L091 to the worktree sentence. For example: "…`bunx prisma migrate deploy` from `apps/api` (L091). Only the main checkout uses `bun run test:setup` for tests. Never edit an applied migration (D01)."

2. **Low** — `.agents/skills/backend-verify/SKILL.md:94-97`. The warning "never run it from a worktree" and the placeholder explanation come after the table, but the table rows hold the instruction. The writing standard puts a warning before the instruction it covers. Row 74 also has no "check the target URL first" step, while row 88 has one. The note repeats part of the row text.
   - Fix: Add a short sentence before the table, or at the start of the notes, that gives the warning. Add "Check the target URL first" to row 74 so both rows match.

Coverage:
- Read the diff and the complete `SKILL.md`.
- Compared the new commands with `apps/api/package.json:29`. `test:setup` hard-codes `flamboyan_test` and also runs `prisma generate`.
- Compared them with `apps/api/prisma.config.ts:3,13`. The config loads only `.env`, so the inline `DATABASE_URL` is needed and correct.
- Compared them with `docs/ai-development-flow.md:274`. The "Prisma CLI" row matches the `SKILL.md:97` reference.
- Compared them with `.agents/skills/start-feature/SKILL.md:98-110`. This is the same instruction, and `prisma generate` is covered in its step 3, so omitting it in the recovery rows is fine.
- Checked the L091 entry in `docs/lessons/README.md:121`.
- Checked for contradictions inside `SKILL.md`, missing references, wrong commands, unclear placeholders, and workflow loops. I found no contradiction in the file.
- Scope matches issue #290: only the recovery rows changed, with no lesson fold.

Limitations:
- I did not read in full `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `.agents/prompt-review.md`, or `review-lessons.md`. The project instructions were already in context, and I read only the targeted parts of the other files. This is a documentation-only change, so no builds or tests ran.
- Other files still recommend `test:setup` for the test database without a worktree caveat. They are `backend-database/SKILL.md:30`, `backend-database/references/offline-troubleshooting.md:20,23`, `backend-dev-flow/references/rules/data.md:19`, `backend-testing/SKILL.md:74`, and `docs/testing/README.md:49`. They are outside the scope of #290, so they are not findings. Consider a separate follow-up issue.
- I did not check the `backend-verify.ts` script output for the same text.

## Dispositions

- F1 (low): Deferred. The table and following note state the L091 worktree rule explicitly. No command ambiguity remains.
- F2 (low): Deferred. Both commands name their targets. The following note explains the worktree restriction and placeholder.
- No high or medium finding remains. Approval covers the source commit above.
- Reviewer reading limitations remain as reported.
- Other skill references remain outside issue #290.

## Verification

- Documentation only: no build, tests, or database commands ran.
- git diff --check: passed.
- lessons.ts check: passed; 17 active lessons exceed the threshold of 15.
- Lessons: L091 reused; no new incident rule required.
