# Plan: skills compaction (step 2)

Date: 2026-12-04 · Branch: `docs/skill-guidance-fixes` (flow §2.0; the user chose this branch for step 2) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: the skills hold 175,977 words (`.agents/skills/**/*.md`, measured after step 1). The same
  rules are written in many places, so one change drifts (`docs/reviews/2026-12-04-skills-audit.md` §B).
- Expected result: each rule has one owner file; other files point to it. About 12–15% fewer
  words. No rule is lost, and `check:workflow` stays green.
- Also: the step 1 follow-ups (ledger of `docs/plans/2026-12-04-skill-guidance-fixes.md`, self-review row).
- Non-goals: new rules, rule changes, the lessons fold (47 active lessons; own branch per
  `lessons-learned` → Fold), changes to code or tests.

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

Proposed; the Plan stop approves or revises them.

- C3 `export-csv` + `print-report`: keep both skills. Move their shared contract, service, and
  request-builder text into one reference that both load. A merge would rename a skill that
  plans, `feature-plan`, and `AGENTS.md` cite. [Likely]
- C29 `module-documentation/templates/fe-uit.md`: keep. Four skill files and old plans still cite it. [Certain]
- C17 high-miss tables in the code reviews: trim only rows that repeat a `rules.md` row word for word. [Guessing]

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `.agents/skills/backend-*/**`, `.agents/skills/{import-pipeline,export-csv,print-report,sheet-sync,file-upload}/**`, `.agents/skills/frontend-{testing,security-review,code-review,verify}/**` (audit §B C2, C5, C7, C11, C12, C13, C16, C17, C19, C23–C28; follow-ups B11, G14, `backend-verify` frontmatter) | `backend-dev-flow`, `lessons-learned` | Rule-ID list before and after (Design 6) shows no lost ID; word count of these folders drops; `bun run check:workflow` exit 0 | – |
| T2 | docs | ARC | docs | `.agents/skills/frontend-{dev-flow,api-client,route,forms,design,ui,auth}/**`, workflow skills, `AGENTS.md` (A04 line), `docs/ai-development-flow.md` (§2.1 ledger sentence), `docs/prd/README.md` (solo status text), `.agents/skills/github-tracking/scripts/gh.ts` (comment only), `docs/` probe log for C4 (audit §B C1, C4, C6, C8, C9, C10, C14, C15, C18, C20, C21, C22, C26, C30) | `frontend-dev-flow`, `feature-plan`, `lessons-learned` | Rule-ID list before and after shows no lost ID; no `\.(ts or tsx or prisma):[0-9]` citation left in skills; total words at most 153,000; `bun run check:workflow` exit 0; `bun test ./.agents/skills/github-tracking/scripts/gh.test.ts` | T1 |
| T3 | docs | ARC | hand-off | plan ledger, `docs/reviews/2026-12-04-skills-compaction-design-<slice>-r<n>.md` | none (hand-off) | DESIGN review (`.agents/prompt-review.md`) of every changed slice on the final commit is `APPROVED`; `self-review ARC` ledger row; stop before push | T2 |

## Execution Context

- Plan approved: PENDING
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: PENDING
- Code reviewer: PENDING (another model family; DESIGN stage, flow §2.0)
- Review cap: PENDING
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

## Record

Documentation-only change: no build and no tests (testing policy), except the `gh.ts` test.

QA report: n/a — skill and agent-doc text only, no endpoint, screen, or form change

Lessons: <L0NN | none — reason>
