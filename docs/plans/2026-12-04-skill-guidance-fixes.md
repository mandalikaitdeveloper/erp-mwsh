# Plan: fix wrong guidance in the skills (step 1 of the skills compaction)

Date: 2026-12-04 · Branch: `docs/skill-guidance-fixes` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: more than 25 places in `.agents/skills/` no longer match the code or contradict
  another skill (`docs/reviews/2026-12-04-skills-audit.md` §A). Agents follow that text.
- Expected result: every item of audit §A is fixed, or it is recorded as kept with a reason.
  No skill names a symbol, path, or line that does not exist.
- Non-goals: compaction, merges, moves to new references (audit §B, step 2 on its own branch).
  No change to code, scripts, `AGENTS.md`, or `docs/ai-development-flow.md`.

## Design

1. Source of truth, in this order: the code, then `AGENTS.md` and flow, then `docs/DESIGN.md`.
   A skill that disagrees with them changes. Each item ID of audit §A maps to one edit.
2. A stale line number changes to the symbol name (`assertTestEnvironment`, not `:18-24`).
   Only the cited spots change in this step; the repo-wide line-number sweep is C1 (step 2).
3. A fixed "known bug" or "known gap" paragraph is deleted, not reworded.
4. Policy items (F2 `maxPages`, F10 dialog footer order, W1 Fast ledger, B9 self-action
   status) follow the user's answer at the Plan stop. Recorded under `## Decisions`.
5. Items with an owner rule (G4, G15, W4, W5) follow the flow text. Where the flow is
   silent, take the stricter rule and record it in the ledger row.
6. G13: keep the hidden native file input; no shadcn file input exists. Edit import-pipeline only.
7. Edits stay surgical: change the wrong sentence, do not restructure the section.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `.agents/skills/backend-*/**`, `.agents/skills/{import-pipeline,export-csv,print-report,sheet-sync,file-upload}/**`, `.agents/skills/frontend-{testing,security-review,code-review,verify}/**` (audit §A1 B1–B12, §A2 G1–G15) | `backend-dev-flow`, `lessons-learned` | `rg -n -e nextDocumentNumber -e SENSITIVE_KEY -e 'runs serially' -e 'fe-security.md' -e 'features/forecast/components/print-host' .agents/skills` gives 0 hits; each B and G ID has a ledger note (fixed or kept + reason); `bun run check:workflow` exit 0 | – |
| T2 | docs | ARC | docs | `.agents/skills/frontend-{dev-flow,api-client,route,forms,design,ui,auth}/**`, workflow skills (`start-feature`, `feature-*`, `branch-finish`, `orchestrator`, `lessons-learned`, `module-documentation`, `github-tracking`) (audit §A3 F1–F13, §A4 W1–W13) | `frontend-dev-flow`, `feature-plan` | `rg -n -e 'rm-picker.queries' -e FormulaHeader -e listPageCount -e 'test-environment.ts:1' -e 'not recorded yet' .agents/skills` gives 0 hits; each F and W ID has a ledger note; `bun run check:workflow` exit 0 | T1 |
| T3 | docs | ARC | hand-off | plan ledger, `docs/reviews/2026-12-04-skill-guidance-fixes-design-r<n>.md` | none (hand-off) | DESIGN review (`.agents/prompt-review.md`) by the Code reviewer on the final commit is `APPROVED`; `self-review ARC` ledger row; stop before push | T2 |

## Decisions

Approved by the user at the Plan stop, 2026-12-04.

- F2 `maxPages`: optional. Set it when the list keeps many pages in memory (stock opname: 10).
  The PO lists set none. Skills describe both and stop saying "required" or "set none". [Guessing]
- F10 dialog footer: follow the code, `[Batal] [<primary>]` with the primary on the right.
  Change `actions-and-messages.md`, `object-and-form.md`, and `ux-writing.md`. [Likely]
- W1 Fast ledger: keep the `## Ledger` in the plan mini. Fast plans already record
  `self-review ARC` there. Record the flow §2.1 sentence as a step 2 item; this branch does not edit the flow. [Likely]
- B9 self-action: 403. The actor lacks the right to act on own record, as `rules/api.md` H05
  says. Fix the `rules/security.md:230` example. [Guessing]

## Execution Context

- Plan approved: user, 2026-12-04 (Plan stop, flow §5); the four Decisions approved as proposed
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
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
| build | T1 | claude:opus-5.5 | 5fe05ccb2 → 6c03cf077 | `rg` T1 tokens; `bun run check:workflow` | rg: 3 hits, workflow 0 | Fixed B1–B7, B9 (403 rule, QC handover 400 noted as present code), B10 (lazy queue rule and template), B12; G1–G13. B8: checker row D1 fixed to match the arch test. Kept: B11 (sort keys, minor; step 2 C16), G14 (minor), G15 (fixed in round 1: the FE gate runs after each task passes its `Verification`, as flow §3 and `feature-execute` §4). G4: `Status: PASS` when every finding has a flow §7 disposition (accepted and fixed, or rejected with evidence); the Fast continuation rule of flow §2.1 stays a separate sentence. The 3 rg hits name the FE evidence file to write (`*-fe-security.md`); the lookup in `frontend-code-review` is fixed. The Verification grep was too wide |
| build | T2 | claude:opus-5.5 | 6c03cf077 → 3e4a6ed41 | `rg` T2 tokens; `bun run check:workflow` | rg: 0 hits, workflow 0 | Fixed F1–F7, F8 (2 of 4: `FormulaHeader`, `listPageCount` exist, audit corrected), F9 (line number dropped), F10, F11, F12, F13; W2–W13. W1: plan mini keeps `## Ledger` (Decision); flow §2.1 sentence is a step 2 item. W4: Standard DESIGN+PLAN keeps cap 2 (flow silent). W9: rule 6 is item 6 of the reviewer prompt; the reference now says so |
| self-check | T3 | claude:opus-5.5 | 3e4a6ed41 → (this commit) | prompt-review → Workflow docs self-check (sentence length, twin files) | 1 long sentence, 1 twin conflict | Split the `app-and-state.md` sentence. Twin conflict: `apps/api` `test` takes a path and runs a scoped serial run (`scripts/test-parallel.ts` `planTestRun`); T1 G12 had picked raw `bun test`. All plan rows now use `bun run --cwd apps/api test <path>` |
| review | T3 | codex:gpt-6.2-sol high | 0e02f0024 r1 | DESIGN review, 7 slices in parallel | REVISE x7 | `docs/reviews/2026-12-04-skill-guidance-fixes-design-s<1-7>-r1.md`. Fixed by four Claude forks on disjoint files and the parent. Rejected parts are out of scope: `AGENTS.md` A04 summary, `backend-verify` frontmatter, `gh.ts` comment, `docs/prd/README.md` status text (step 2 follow-ups) |
| review | T3 | codex:gpt-6.2-sol high | d3037ba24 r2 | DESIGN delta review, 7 slices | APPROVED s6, s7; REVISE s1–s5 | `docs/reviews/2026-12-04-skill-guidance-fixes-design-s<1-7>-r2.md`. All 32 findings accepted and fixed by four forks |
| review | T3 | codex:gpt-6.2-sol high | 180bee307 r3 | DESIGN delta review, 7 slices | APPROVED s4, s6, s7; REVISE s1, s2, s3, s5 | `docs/reviews/2026-12-04-skill-guidance-fixes-design-s<1-7>-r3.md`. All 18 findings accepted and fixed; S03, S21, and `resolveAuthToken` text cut to a short rule plus a symbol pointer |
| review | T3 | codex:gpt-6.2-sol high | 566dbd661 r4 | DESIGN delta review, 6 slices (s7 unchanged since its APPROVED) | APPROVED s2, s4, s6; REVISE s1, s3, s5 | `docs/reviews/2026-12-04-skill-guidance-fixes-design-s<1-6>-r4.md`. Three medium findings fixed inline with the reviewer wording |
| review | T3 | codex:gpt-6.2-sol high | aaa8285ed r5 | DESIGN delta review, s1 s3 s5 | APPROVED s1, s5; REVISE s3 | `docs/reviews/2026-12-04-skill-guidance-fixes-design-s<1,3,5>-r5.md`. One medium fixed inline |
| review | T3 | codex:gpt-6.2-sol high | 727e4803c r6 | DESIGN delta review, s3 | REVISE | `docs/reviews/2026-12-04-skill-guidance-fixes-design-s3-r6.md`. Two mediums fixed inline |
| review | T3 | codex:gpt-6.2-sol high | 36037e4bf r7 | DESIGN delta review, s3 | APPROVED | All 7 slices APPROVED, each bound to its commit, with no slice file changed after its approval: s7 at 180bee307, s2 s4 s6 at 566dbd661, s1 s5 at aaa8285ed, s3 at 36037e4bf |
| self-review ARC | T3 | claude:opus-5.5 | 36037e4bf | feature-plan checklist (plan mini); `bun run check:workflow`; `lessons.ts check` | 0, 0 | Every audit §A item is fixed or kept with a reason in the ledger. Step 2 follow-ups: `AGENTS.md` A04 summary of `config/prisma` imports; `docs/prd/README.md` solo `implemented` text; `gh.ts` "split mode" comment; `backend-verify` frontmatter length; flow §2.1 "no ledger table" sentence (W1); B11 sort-key lists; G14 typecheck filters |

## Record

Documentation-only change: no build and no tests (testing policy). `bun run check:workflow`: 0 error. `lessons.ts check`: ok (warns 47 active lessons; fold is its own branch).

QA report: n/a — skill text only, no endpoint, screen, or form change

Lessons: L433 (L390 on `main`). The G12 slip (raw `bun test` chosen over the scoped script) was a one-step slip found by the twin check: no lesson.

Fold due: 47 active lessons
