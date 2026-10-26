---
name: lessons-learned
description: 'Record a lesson after a mistake or incident (failed Verification, blocked command, review finding, user correction), find lessons before work starts, close out every execution, and fold lessons into skills. Use for "pelajaran", "lessons", "sudah pernah kejadian", "jangan", "fold lessons". Not for product decisions.'
---

# Lessons Learned

A lesson is a mistake or incident that must not repeat, written as one rule the next agent can
apply. Lessons live in `docs/lessons/`, so every agent and model family reads them. Agent
memory does not count (`docs/conventions/discovery.md` §3).

Script: `bun .agents/skills/lessons-learned/scripts/lessons.ts <command>` (`lessons.ts` below).

## When to write one

Write a lesson in the same session, as soon as the cause is known, before the next task, when:

- a Verification or gate fails for a reason the plan did not foresee (`prisma migrate dev`
  proposed a `DROP INDEX` for an index only migration SQL declared);
- a command errors, is blocked, or needs a retry (`sed -i` on macOS; `codex exec` waited on stdin);
- a reviewer of another model finds a real gap, or answers BLOCKED;
- a security gate or a browser check finds a defect;
- the user corrects the agent ("kenapa diulang", "jangan");
- the agent lost more than a few minutes that a note would have saved.

Write it now, in the commit of its fix, not batched at `branch-finish` (L032).

No lesson for: a typo fixed in one step, a product decision (module docs or an ADR), a reviewer
finding the author rejected with evidence, or a fact the code already states.

## How to write one

A read-only reviewer (`.agents/prompt-review.md` rule 2) runs only `find` and `check`. It
reports the lesson it would write as a finding; the author writes it.

1. Find the rule first, then the symptom: `lessons.ts find <keyword> ...`. On a hit, improve
   that lesson or its guard. Do not add a twin.
2. Create the entry:
   `lessons.ts new --slug <kebab> --title "<t>" --area <area> --source <source> --rule "<one sentence>" --keywords a,b,c`
   Areas: `backend`, `frontend`, `database`, `security`, `review`, `process`, `shell`, `tooling`, `docs`.
   Sources: `execution`, `review`, `verify`, `security`, `browser`, `user`.
3. Fill the five sections (`references/template.md`): Symptom, Cause, Rule, Guard, Evidence.
   Replace every `TODO`. Write the rule as one command sentence of at most 20 words. The guard
   names what stops a repeat (test, lint, skill or rule line, script check). "none yet" is
   allowed and is itself a follow-up.
4. Move the rule to where the next agent reads it at the moment of the mistake: a skill step, a
   `rules.md` row, a template, or a `verify-greps` pattern. The lesson file keeps the story and
   points there.
5. Author only: run `lessons.ts check || exit 1` in the same command as `git commit`, so a
   failed check stops the commit. Commit the lesson with its fix
   (`docs(lessons): L0NN <title>` when it is alone).

## Close-out after every execution

Every execution ends with this step, also on the Fast path. The repo has no hooks (flow §8.2),
so these callers run it: `backend-verify` and `frontend-verify` (Report), `feature-execute`
step 6, `bug-fix` §8, and `branch-finish` §3.

1. List the session's incidents (the triggers in "When to write one"). Give each a lesson or a
   reason for none.
2. Run `lessons.ts check`. Errors block "done".
3. End the report with one line: `Lessons: L0NN[, L0NN] | none — <reason>`.
4. When `check` warns that the fold threshold is passed, add: `Fold due: N active lessons`.
   Do not fold on a feature or bugfix branch; the fold gets its own `docs/` branch and review.

## When to read them

- `feature-context-load` step 5 and the `backend-dev-flow` / `frontend-dev-flow` preflight:
  `find` with the layer and module keywords. Read the hits before the first edit.
- `bug-fix` §4: `find` with the error text and symptom words before the first hypothesis.
- Before a cross-model review round: `find review` and read `references/review-lessons.md`, to
  avoid the known causes of `BLOCKED`.
- `branch-finish` §3: `check` passes, and each branch incident has a lesson or a "no lesson"
  note in the plan ledger.

## Fold: move lessons into the skills, then delete them

The fold moves each rule into the skill step where the mistake happens and deletes the lesson
file. Git history keeps the story; the index row keeps the id.

Start when `check` warns (more than `FOLD_THRESHOLD` = 15 active lessons) or the user asks.
Use its own branch `docs/lessons-fold-YYYY-MM-DD` (job type `docs`, flow §2.0).

1. Run `lessons.ts audit`. It prints each active lesson, its guard, and the files that cite its id.
2. Read each entry file, then decide:
   - **Fold**: one owner file is clear, and the lesson's branch is not still open.
   - **Keep**: its branch or review is still open, or no owner file fits yet.
   - **Retire**: the tool or the rule changed and the lesson is now wrong.
3. Find the owner: the file the agent reads at the moment of the mistake.
   - `backend`, `database`, `security` (API): a backend layer skill or a row in `backend-dev-flow/references/rules.md`.
   - `frontend`, `security` (web): a frontend layer skill or a row in `frontend-dev-flow/references/rules.md`.
   - `review`: `references/review-lessons.md` or `.agents/prompt-review.md`.
   - `process`, `docs`: the phase skill (`feature-plan`, `feature-execute`, ...) or `docs/ai-development-flow.md`.
   - `shell`, `tooling`: the skill that runs the command, else `docs/ai-development-flow.md` §8.

4. Group the lessons by owner. Merge two lessons that say the same thing into one rule. Write
   the rule as a command line of the owner file, with a short reason. The line must stand
   alone. Compare the line with the lesson rule word by word: keep every condition, such as
   "in the same commit". Count the words of each new line (max 20 for an instruction).
5. Show the fold table to the user and stop for approval. Delete nothing before it:

   | Lesson | Decision | Owner file → section | New or changed line |
   |---|---|---|---|

6. After approval, per folded lesson:
   - Write the line into the owner file. End it with the lesson id, for example `(L0NN)`.
   - Run `git rm docs/lessons/L0NN-<slug>.md` (one file per command; never a recursive delete).
   - Set its index `Status` to `folded → <owner file>`, a repo-relative path. Keep the row.
7. Run `check || exit 1` with the commit. `check` fails on a folded row when its entry
   file still exists. It also fails when the owner file is missing or does not cite the id.
8. Send the branch to the cross-model reviewer: it changes skills (flow §2.0).

The folded row stays: `new` never reuses an id, and old citations in `docs/reviews/` and
`docs/plans/` still resolve. `find` prints `→ read <owner file>` for a folded hit. Do not
rewrite historical records to remove an id.

## Retire

When a tool or rule change makes a lesson wrong: set its index `Status` to `retired`, add a
`Retired:` line under the title with the reason and the date, and keep the file. A retired
lesson does not count toward the fold threshold.

## Files

- `docs/lessons/README.md`: the index (id, date, area, rule, keywords, status `active`, `retired`, or `folded → <file>`).
- `docs/lessons/L0NN-<slug>.md`: one active or retired lesson.
- `references/template.md`: what each section must say, with a worked example.
- `references/review-lessons.md`: the review lessons every review prompt must honor.
- `scripts/lessons.ts`: `new`, `find`, `audit`, `check`. `check` warns past the fold threshold.
  It fails on a folded row with a file left, no owner file, or an owner file without its id. It
  also fails on an index or section gap, a `TODO`, a rule over 20 words, or a long sentence. Tests:
  `bun test ./.agents/skills/lessons-learned/scripts/lessons.test.ts`.
