---
name: lessons-learned
description: Records a lesson every time an agent in this repo makes a mistake or meets an incident, and re-reads the lessons before the same kind of work starts. Use it when a Verification fails, a test is red for an unexpected reason, a command errors or is blocked, a shell or script trick fails, a reviewer of another model family (Codex, AGY, Claude) reports a finding or answers BLOCKED, a security gate finds a gap, a browser check finds a defect, or the user corrects the agent ("jangan", "salah", "kenapa diulang", "sudah pernah"). Also use it at the start of a task to find earlier lessons ("pelajaran", "insiden", "catatan kesalahan", "lessons", "sudah pernah kejadian"). Not for product decisions (those go to docs/modules or ADRs) or for facts the code already shows.
---

# Lessons Learned

A lesson is a mistake or incident that must not repeat, written as one rule the next agent can
apply. Lessons live in the repo at `docs/lessons/`, so every agent and every model family reads
the same list. Agent memory is private to one agent and one machine and does not count
(`docs/conventions/discovery.md` §3).

Why a separate place: a fix in code stops one bug. A lesson stops the class of mistake, also in
the next module, the next worktree, and the next reviewer round. A review file in `docs/reviews/`
records what happened once; a lesson records what to do every time.

## When to write one

Write a lesson at the moment the cause is known, in the same session, before the next task:

| Trigger | Example |
|---|---|
| A Verification or gate fails for a reason the plan did not foresee | `prisma migrate dev` proposed a `DROP INDEX` for an index that only migration SQL declared |
| A command errors, is blocked, or needs a retry | `sed -i` on macOS rejects an option; a heredoc broke on a backtick; a `sleep` chain was blocked; `codex exec` waited on stdin |
| A reviewer of another model finds a real gap, or answers BLOCKED | a rule written in one place but not in the checklists that cite it; 114 files in one review |
| A security gate or a browser check finds a defect | an English API message reached the UI; a native `title` tooltip slipped past the grep |
| The user corrects the agent | "referensi bukan untuk disalin"; "review jangan berputar 14 ronde" |
| The agent spent more than a few minutes on something a note would have prevented | a browser check that waited for `networkidle` on a page with a live connection |

Do not write a lesson for: a plain typo fixed in one step, a product decision (module docs or an
ADR own it), a finding the reviewer invented and the author rejected with evidence, or a fact the
code already states.

## How to write one

`new` and the edits below write to `docs/lessons/`. A read-only reviewer (`.agents/prompt-review.md`
rule 2) runs only `find` and `check`; it reports the lesson it would write as a finding, and the
author writes it.

1. Find the rule first, then the symptom: `bun .agents/skills/lessons-learned/scripts/lessons.ts find <keyword> ...`.
   A hit means the rule exists. Then improve that lesson or its guard instead of adding a twin.
2. Create the entry:
   `bun .agents/skills/lessons-learned/scripts/lessons.ts new --slug <kebab> --title "<t>" --area <area> --source <source> --rule "<one sentence>" --keywords a,b,c`
   Areas: `backend`, `frontend`, `database`, `security`, `review`, `process`, `shell`, `tooling`, `docs`.
   Sources: `execution`, `review`, `verify`, `security`, `browser`, `user`.
3. Fill the five sections (`references/template.md` explains each): Symptom, Cause, Rule, Guard,
   Evidence. Replace every `TODO`. Keep the rule to one sentence of at most 25 words, in command
   form. The guard names what now stops a repeat: a test, a lint, a line in a skill or rule, a
   script check. "none yet" is allowed and is itself a follow-up.
4. Move the rule into the place the next agent reads at the moment of the mistake: a skill
   step, a rule row in `rules.md`, a template, or a `verify-greps` pattern. The lesson file keeps
   the story and points to that place. A lesson that only sits in `docs/lessons/` is half done.
5. Run `bun .agents/skills/lessons-learned/scripts/lessons.ts check`. Commit the lesson with the
   fix it belongs to (`docs(lessons): L0NN <title>` when it is alone).

## When to read them

- `feature-context-load` step 5 and `backend-dev-flow` / `frontend-dev-flow` preflight: run
  `find` with the layer and the module keywords (for example `find prisma migration`,
  `find vitest form`). Read the hits before the first edit.
- `bug-fix` §4: `find` with the error text and the symptom words before the first hypothesis.
- Before a cross-model review round: `find review` and read `references/review-lessons.md`, so the
  prompt avoids the known causes of a `BLOCKED` reply.
- `branch-finish` §3: `check` passes, and every incident of the branch has a lesson or an explicit
  "no lesson" note in the plan ledger.

## Retire, do not delete

A lesson becomes wrong when the tool or the rule changes. Set its index `Status` to `retired`, add
a `Retired:` line under the title with the reason and the date, and keep the file. A deleted lesson
comes back as a repeated mistake.

## Files

| File | Holds |
|---|---|
| `docs/lessons/README.md` | The index: one row per lesson (id, date, area, rule, keywords, status) |
| `docs/lessons/L0NN-<slug>.md` | One lesson: symptom, cause, rule, guard, evidence |
| `references/template.md` | What each section must say, with one worked example |
| `references/review-lessons.md` | The lessons about cross-model review that every review prompt must honor |
| `scripts/lessons.ts` | `new`, `find`, `check`. Tests in `scripts/lessons.test.ts` (`bun test ./.agents/skills/lessons-learned/scripts/lessons.test.ts`) |
