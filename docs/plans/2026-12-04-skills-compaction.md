# Plan: skills compaction (step 2)

Date: 2026-12-04 · Branch: `docs/skill-guidance-fixes` (flow §2.0; the user chose this branch for step 2) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: the skills hold 175,977 words (`.agents/skills/**/*.md`, measured after step 1). The same
  rules are written in many places, so one change drifts (`docs/reviews/2026-12-04-skills-audit.md` §B).
- Expected result: each rule has one owner file; other files point to it. About 12–15% fewer
  words. No rule is lost, and `check:workflow` stays green.
- Also: the step 1 follow-ups (ledger of `docs/plans/2026-12-04-skill-guidance-fixes.md`, self-review row).
- Also: the lessons fold (47 active lessons). The user chose this branch for it (2026-12-04), not its
  own branch as `lessons-learned` → Fold says.
- Non-goals: new rules, rule changes, changes to code or tests.

## Design

1. Owner first: each duplicated rule keeps its text in one file (audit §B names it). Every other
   copy becomes one pointer line: `<rule ID or topic>: see <file> → <section>`.
2. A pointer replaces a copy only when the copy adds nothing. A copy with a unique condition
   moves that condition into the owner first.
3. History moves out: dated probe notes and anecdotes go to `docs/` records, not to skills (C4, roster).
4. Line-number citations become symbol names (C1).
5. Merge or delete a skill only per the Decisions below. A skill keeps its name and trigger text
   unless a Decision says otherwise.
6. Guard against rule loss: before each commit, list every rule ID (`R0nn`, `[A-Z]{1,2}[0-9]{2}`,
   `DS-xx`, `Lnnn`) cited in the changed files, before and after. A missing ID must still exist in its owner.

## Decisions

Approved by the user at the Plan stop, 2026-12-04.

- Fold: on this branch (user). Revised 2026-12-04: T2 is skipped (user). `origin/staging` already folds or renumbers
  the 46 active `main` lessons L321–L386 (up to L425); a second fold here would conflict on every lesson file at the
  back-merge. The fold reaches `main` with the next staging release.
- C3 `export-csv` + `print-report`: keep both skills. Move their shared contract, service, and
  request-builder text into one reference that both load. A merge would rename a skill that
  plans, `feature-plan`, and `AGENTS.md` cite. [Likely]
- C29 `module-documentation/templates/fe-uit.md`: keep. Four skill files and old plans still cite it. [Certain]
- C17 high-miss tables in the code reviews: trim only rows that repeat a `rules.md` row word for word. [Guessing]

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `.agents/skills/**` (audit §B C1, C2, C4–C28, C30; C3 as a shared reference), `AGENTS.md` (A04 line), `docs/ai-development-flow.md` (§2.1 ledger sentence), `docs/prd/README.md` (solo status text), `.agents/skills/github-tracking/scripts/gh.ts` (comment only), a `docs/` probe log for C4; step 1 follow-ups B11, G14, `backend-verify` frontmatter | `backend-dev-flow`, `frontend-dev-flow`, `feature-plan` | Rule-ID list before and after (Design 6) shows no lost ID; no `.ts:N`, `.tsx:N`, or `.prisma:N` citation left in skills, except the `path:line` format examples of the review report templates; total words below the 175,977 baseline (the 153,000 target was dropped by the user, 2026-12-04: pass 2 without cutting rule content; the target follows the result); `bun run check:workflow` exit 0; `bun test ./.agents/skills/github-tracking/scripts/gh.test.ts` | – |
| T2 | docs | ARC | docs | `docs/lessons/**`, owner files of each folded lesson (`lessons-learned` → Fold) | `lessons-learned` | `lessons.ts audit`; fold table approved by the user; `lessons.ts check` exit 0 with no fold warning; `bun run check:workflow` exit 0 | T1 |
| T3 | docs | ARC | hand-off | plan ledger, `docs/reviews/2026-12-04-skills-compaction-design-<slice>-r<n>.md` | none (hand-off) | DESIGN review (`.agents/prompt-review.md`) of every changed slice on the final commit is `APPROVED`; `self-review ARC` ledger row; stop before push | T2 |

## Execution Context

- Plan approved: user, 2026-12-04 (Plan stop, flow §5); Decisions approved
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session, with forks on disjoint files)
- Code reviewer: codex:gpt-6.2-sol high, DESIGN stage, slices in parallel (user, 2026-12-04)
- Review cap: none, loop until APPROVED (user, 2026-12-04)
- Finish: stop before push
- Team mode: team, from `docs/team.md`
- Positions: SA=n/a; ARC=Mikael; BE=n/a; FE=n/a; QA=n/a

A plan mini has no `Parallel executors`, `Doc reviewer`, `GitHub tracking`, `Base commit`, or
`Environment per track` field. `feature-execute` §1 checks only the fields above.

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 pass 1 | claude:opus-5.5 + 5 forks | 0387f9325 → 554589f06 | `ids.py`; `lessons.ts check`; `check:workflow` | lost=0; ok; 0 | 175,977 → 168,327 words (−4.3%). New shared references: gate-protocol, cross-track-common, table-report-core, worktree-env, plan-checks; probe log `docs/testing/agent-transport-probes.md`. Lesson index rows L189, L191, L195 repointed to their new owners. C2 stopped at 460 lines: the rest is rule content |
| build | T1 pass 2 | claude:opus-5.5 + 5 forks | 554589f06 → (this commit) | `ids.py`; `lessons.ts check`; `check:workflow`; `gh.test.ts` | lost=0; ok; 0; 3 pass | 168,330 words. Line-number sweep: 0 citations left except two report-format examples; two stale test names fixed (`backend-auth`, `frontend-auth`). Verify `Lessons:` text one owner; S01 and list-mode restatements → pointers; sheet-sync and file-upload plan rows follow L111 (adds words). Backend has no compaction left without cutting rule content |
| skip | T2 | claude:opus-5.5 | c198e4fae | `lessons.ts audit`; `git ls-tree origin/staging docs/lessons/` | – | Fold draft: 0 fold, 47 keep (L298: an open branch changes the files). Staging has 36 active lessons and no L321–L386 files. User skipped T2. `L387` here collided with `L387`/`L388` of PR #722; renumbered to L390 at the merge of `main` |
| review | T3 | codex:gpt-6.2-sol high | 9826d9023 r1 | DESIGN review, 13 slices in parallel | REVISE x13 | `docs/reviews/2026-12-04-skills-compaction-design-c*-r1.md`: 129 findings, about 121 accepted (lost conditions restored in owner files, pointers fixed), the rest rejected with evidence. 14 lesson index rows repointed. Own slip: the step 2 sweep cited the wrong permission-scopes test; forks A and D corrected it |
| review | T3 | codex:gpt-6.2-sol high | ae2a8a740 r2 | DESIGN delta review, 13 slices | REVISE x13 | `docs/reviews/2026-12-04-skills-compaction-design-c*-r2.md`: 63 findings, all accepted (one partly: the browser procedure stays in `frontend-testing`, the owner of its lessons) |
| review | T3 | codex:gpt-6.2-sol high | 2269f8bd9 r3 | DESIGN delta review, 13 slices | APPROVED c2b, c3a, c4a; REVISE 10 | `docs/reviews/2026-12-04-skills-compaction-design-c*-r3.md`: 38 findings, all accepted (lows of approved slices included) |
| review | T3 | codex:gpt-6.2-sol high | 06bfcea92 r4 | DESIGN delta review, 11 slices (c2b unchanged since its approval) | APPROVED c3a, c3b, c4a, c4b, c7b, c8; REVISE c1, c5, c6, c7a, c9 | `docs/reviews/2026-12-04-skills-compaction-design-c*-r4.md`: 11 medium and 11 low findings, all accepted and fixed (lows of approved slices included) |
| review | T3 | codex:gpt-6.2-sol high | fa3679758 r5 | DESIGN delta review, 10 slices | APPROVED c1, c3a, c3b, c4a, c4b, c6, c8, c9; REVISE c5, c7a | `docs/reviews/2026-12-04-skills-compaction-design-c*-r5.md`: 3 medium and 10 low, all accepted and fixed inline |
| review | T3 | codex:gpt-6.2-sol high | 12d549298 r6 | DESIGN delta review, 7 slices | APPROVED c1, c3a, c6, c8; REVISE c5, c7a, c9 | `docs/reviews/2026-12-04-skills-compaction-design-c*-r6.md`: 7 findings fixed inline; the migration path in a cross-track contract task now has one owner (`cross-track-common.md`) |
| review | T3 | codex:gpt-6.2-sol high | 10c0ffdd3 r7 | DESIGN delta review, c5 c7a c9 | APPROVED c7a; REVISE c5, c9 | `docs/reviews/2026-12-04-skills-compaction-design-c*-r7.md`: 3 findings fixed inline |
| review | T3 | codex:gpt-6.2-sol high | ea48b331c r8 | DESIGN delta review, c5 c8 | APPROVED c5; REVISE c8 | `docs/reviews/2026-12-04-skills-compaction-design-c*-r8.md`: 1 medium and 1 low fixed inline |
| review | T3 | codex:gpt-6.2-sol high | b3aa1a1a5 r9 | DESIGN delta review, c5 c8 c9 (c9 with the `branch-finish` delta) | APPROVED x3 | `docs/reviews/2026-12-04-skills-compaction-design-c*-r9.md`: two low wording findings fixed; c5 and c8 re-checked in r10 |
| review | T3 | codex:gpt-6.2-sol high | e6c59b2e9 r10 | DESIGN delta review, c5 c8 | APPROVED x2 | `docs/reviews/2026-12-04-skills-compaction-design-c*-r10.md`: one low wording fix in c5; c5 re-checked in r11 |
| review | T3 | codex:gpt-6.2-sol high | a5f67af5e r11 | DESIGN delta review, c5 | APPROVED | `docs/reviews/2026-12-04-skills-compaction-design-c5-r11.md`, no findings |
| review | T3 | codex:gpt-6.2-sol high | 5a86502e0 c2a r4 | DESIGN delta review, c2a with the J02 delta of `rules/jobs.md` (its r3 findings were fixed there) | REVISE | `docs/reviews/2026-12-04-skills-compaction-design-c2ax-r4.md`: 1 medium, 1 low fixed |
| review | T3 | codex:gpt-6.2-sol high | 8166000f6 c2a r5 | DESIGN delta review, c2a with `rules/jobs.md` | APPROVED | All slices APPROVED, each bound to its commit, with no slice file changed after its approval. Cross-slice fixes were re-reviewed in an extended slice: c2a with `rules/jobs.md` (r5), c9 with `branch-finish` (r9) |
| self-review ARC | T3 | claude:opus-5.5 | 8166000f6 | feature-plan checklist (plan mini); `ids.py`; `lessons.ts check`; `check:workflow`; `gh.test.ts` | lost=0; ok; 0; pass | 169,306 words (baseline 175,977, −3.8%). 576 rule IDs kept. `L387` of this branch became L390 at the merge of `main` (PR #722 merged first; `lessons-learned` → Merge two branches) |
| merge | finish | claude:opus-5.5 | ba6ed8a58 + origin/main | `git merge origin/main`; `lessons.ts merge-check`; `lessons.ts check` | conflict in `docs/lessons/README.md`; merge-check 2 flags; check ok | Main brought L387–L389 (PR #722 and others). This branch's L387 became L390 (file, title, index row, plan citations). merge-check flags L115 and L135: their index rows, owner `plan-checks.md`, and citations exist; this branch reworded their rule text in compaction round 3, and the tool compares rule text verbatim. No lesson is lost. No skill file changed in the merge |

## Record

Documentation-only change: no build and no tests (testing policy), except the `gh.ts` test. `gh.test.ts`: pass. `check:workflow`: 0 error. `lessons.ts check`: ok.

QA report: n/a — skill and agent-doc text only, no endpoint, screen, or form change

Lessons: none new. The wrong permission-scopes test cited in pass 2 was a one-step slip that review caught (ledger r1); L433 (L390 on `main`) already covers checking a claim against the code before an edit.

Fold due: 47 active lessons (T2 skipped; the fold reaches `main` with the staging release)
