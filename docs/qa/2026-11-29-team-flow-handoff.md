# QA: team flow hand-off

Date: 2026-11-29 · Branch: `docs/team-flow-handoff` · Plan: [2026-11-29-team-flow-handoff](../plans/2026-11-29-team-flow-handoff.md)
Modules: `-` (platform change; design [ADR 0021](../architecture/0021-team-flow-handoff.md))
Head commit: `44af798ab` · Team mode: team · QA holder: Mikael Aditya N
Result: PASS · Sign-off: Mikael Aditya N, 2026-11-29

## Environment

- No API, web app, or database: the change is workflow docs and one skill script.
- Black box: a desk check of each AC scenario against the rule text at the head commit, and
  `bun test ./.agents/skills/github-tracking/scripts/` for the script cases.
- Tools: `rg`, `bun run test:scripts` (297 pass, 0 fail), `bun run typecheck:scripts`,
  `bun run check:workflow` (0 error), `bun run check:plan-gate`.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Team, Standard; Mikael holds SA and ARC; Ready stop passes; apply the SA → ARC rule | Boundary question with continue and stop | `feature-discovery` step 7 asks the boundary question at SA → ARC | PASS | `.agents/skills/feature-discovery/SKILL.md:135`, `docs/team.md:150-161` |
| BB2 | AC2 | negative | Epheyy holds only SA; Ready stop passes | No question; hand-off | The question applies only when the holder holds the next position | PASS | `docs/team.md:152-153` |
| BB3 | AC3 | boundary | Solo mode; any phase ends | No question | "Solo mode asks nothing" | PASS | `docs/team.md:154` |
| BB4 | AC4 | main | Mikael answers "stop" after the contract lock | PRD row first, push, GitHub hand-off, end | Four ordered steps; PRD row first | PASS | `docs/team.md:172-177` |
| BB5 | AC5 | main | Team; Fast fix in `apps/web/**` only; Kujangga starts | Kujangga writes the plan mini | Plan mini author: the holder of every touched path | PASS | `docs/team.md:202-208`, `.agents/skills/feature-plan/SKILL.md:19-20` |
| BB6 | AC6 | negative | Fast fix in `apps/web/**` and `apps/api/**`; Kujangga starts | `ARC` writes the plan mini | Row "Paths of two holders" → `ARC` | PASS | `docs/team.md:204-208` |
| BB7 | AC6b | main | The two-holder plan mini is approved | Each task gets the owner of its paths | "`ARC` gives each task … the `Owner` position of its paths" | PASS | `docs/team.md:210-211` |
| BB8 | AC6c | negative | Two-track Fast fix also changes `packages/shared/**` | Escalate to Standard | Row "Any Standard trigger" → escalate | PASS | `docs/team.md:208`, `docs/ai-development-flow.md:175-177` |
| BB9 | AC6d | main | FE holders Kujangga and Mikael; Mikael at the Plan stop | Holder choice for `fe` | Fast and Bug ask the holder choice at the Plan stop, once per track | PASS | `docs/team.md:186-187`, `.agents/skills/feature-plan/SKILL.md:44` |
| BB10 | AC6e | main | `FE=Kujangga` chosen | Mikael runs only `be`; hand-off names Kujangga | The chosen holder is named in the hand-off; the session runs only its kept positions | PASS | `docs/team.md:182-185` |
| BB11 | AC6f | main | Full; Mikael holds BE and FE; contract lock ends | Four options incl. parallel | Second question block: parallel, be, fe, stop | PASS | `docs/team.md:163-170` |
| BB12 | AC6g | negative | Full; no contract SHA; Mikael asks to start `fe` | Refusal naming the missing SHA | Parallel table, Standard/Full row | PASS | `docs/team.md:194-197` |
| BB13 | AC6h | main | Fast plan mini with `be` and `fe`; Mikael holds both | Parallel workers offered after the Plan stop | Parallel table, Fast/Bug row | PASS | `docs/team.md:197-198` |
| BB14 | AC7 | negative | GitHub step fails after the PRD commit | Failure reported; PRD row kept | "A failed GitHub step is reported. The PRD row stays." | PASS | `docs/team.md:389-391`, `.agents/skills/github-tracking/SKILL.md:18` |
| BB15 | AC8 | main | Full; roster with five holders; step 4 ends | Milestone and five phase issues with assignees | Step 4 `ya` creates the milestone and phase issues with assignees | PASS | `.agents/skills/start-feature/SKILL.md:236`, `.agents/skills/github-tracking/SKILL.md:45` |
| BB16 | AC8b | boundary | Fast job; answer `tidak` / `ya` to tracking | No issue / one issue, no milestone | Plan stop row: on `ya` only, `issue create` without `--milestone` | PASS | `.agents/skills/github-tracking/SKILL.md:46` |
| BB17 | AC9 | main | SA hand-off | SA phase issue closed; comment on the ARC issue names the ARC holder | Hand-off row: close the phase issue, comment with the next holder's login | PASS | `.agents/skills/github-tracking/SKILL.md:49`, `docs/team.md:389-391` |
| BB18 | AC10 | main | `issue assign --number 9 --logins kujangga` | POST `.../issues/9/assignees` with `["kujangga"]` | Test passes | PASS | `gh.test.ts` → "issue assign (BR8, AC10)" → "posts the logins to the assignees path of the issue" |
| BB19 | AC11 | negative | `issue comment --number 9` without `--body-file` | Usage error, no API call | Test passes; an empty file also fails | PASS | `gh.test.ts` → "issue comment (BR7, BR8, AC11)" → "a missing --body-file fails before any API call" |
| BB20 | AC12 | main | Full; Kujangga is the FE holder; step 4 ends | `fe executor` stays `PENDING`; Kujangga asks it at phase start | Step 4 asks only `Positions` and `GitHub tracking`; each holder asks its own fields | PASS | `docs/team.md:213-221`, `.agents/skills/start-feature/SKILL.md:182-184` |
| BB21 | AC13 | negative | `fe executor` is `PENDING`; an `fe` task would start | Blocked | Executor rule keeps `PENDING` as a block | PASS | `docs/ai-development-flow.md:306-312`, `.agents/skills/feature-execute/SKILL.md:30` |
| BB22 | AC14 | boundary | Bug job run by Mikael alone | Whole roster at the start | "A single-holder job asks the whole roster at the start" | PASS | `docs/team.md:215-216`, `docs/ai-development-flow.md:308` |
| BB23 | AC15 | main | Full; `QA=Ragel`; ARC records hand-off reaches Ragel | Ragel asks the CODE branch and QA final reviewers | Roster table, QA row | PASS | `docs/team.md:221-228` |
| BB24 | AC16 | main | Kujangga answers the `fe` executor | Field committed in the first `fe` commit | Each holder commits its fields at its phase start | PASS | `docs/team.md:216-218`, `.agents/skills/feature-plan/templates/plan.md:83` |
| BB25 | AC17 | main | Epheyy answers the discovery executor | Named in the SA hand-off note; `ARC` copies it | `SA executor` in the hand-off note | PASS | `.agents/skills/feature-design/SKILL.md:41` |
| BB26 | AC18 | negative | `FE=Kujangga`, `BE=Mikael`; step 4 | No cross-track pipeline question; Kujangga runs workers for `fe` only | Orchestrator only when one holder holds every track | PASS | `docs/team.md:199-200`, `.agents/skills/orchestrator/references/roster.md:72` |
| BB27 | AC19 | main | Mikael holds every track of a Full job; step 4 | Run shape asked as today | Single-holder job: the whole roster, run shape included | PASS | `.agents/skills/start-feature/SKILL.md:184` |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `docs/team.md:150-170` | team + Standard/Full asks; solo, Fast, Bug do not | desk check BB1–BB3 | PASS | twins cite it: flow `:331-332`, `feature-execute:54`, `start-feature:71` |
| WB2 | BR2 | `docs/team.md:172-177` | stop → PRD, push, GitHub, end | desk check BB4 | PASS | |
| WB3 | BR3 | `docs/team.md:202-208`; `feature-plan` SKILL.md:19-20 | one holder → that holder | desk check BB5 | PASS | old "the plan mini included" removed from `feature-plan` |
| WB4 | BR4 | `docs/team.md:204-211`; flow `:175-177`, `:308-312`; `feature-plan` SKILL.md:32-33 | two holders → `ARC`, two tracks; trigger → escalate; solo keeps one track | desk check BB6–BB8 | PASS | N3 twins all scoped |
| WB5 | BR5 | `.agents/skills/github-tracking/SKILL.md:18`; `docs/team.md:389-391` | PRD first; failure reported | desk check BB14 | PASS | |
| WB6 | BR6 | `github-tracking` SKILL.md:45-46; `gh.ts` issue create | Standard/Full milestone + phase issues; Fast/Bug issue on `ya` without milestone | `gh.test.ts` → "issue create (BR6, BR8)" (3 tests), "labels (BR6)" | PASS | |
| WB7 | BR7 | `github-tracking` SKILL.md:49; `gh.ts` issue comment | close + comment with the next holder's login | `gh.test.ts` → "issue comment (BR7, BR8, AC11)" (3 tests) | PASS | |
| WB8 | BR8 | `.agents/skills/github-tracking/scripts/gh.ts` | assign, comment, assignees; missing or empty body fails before the API | `gh.test.ts` → "issue assign (BR8, AC10)" (3 tests), "issue comment" (3 tests) | PASS | |
| WB9 | BR9 | `docs/team.md:213-228`; `start-feature` SKILL.md:182-184; flow `:97-98` | step 4 asks only `Positions` and tracking; holders ask at phase start | desk check BB20, BB23 | PASS | |
| WB10 | BR10 | `docs/team.md:215-216`; flow `:308` | single-holder job → whole roster at start | desk check BB22, BB27 | PASS | |
| WB11 | BR11 | `docs/team.md:216-218`; `templates/plan.md:83`; `feature-design` SKILL.md:41 | `PENDING` until the holder commits; SA via the hand-off note | desk check BB24, BB25 | PASS | |
| WB12 | BR12 | `docs/team.md:199-200`; `orchestrator/references/roster.md:72` | orchestrator only with one holder of every track | desk check BB26, BB27 | PASS | |
| WB13 | BR13 | `docs/team.md:179-198` | holder choice; parallel option; start points | desk check BB9–BB13 | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| docs | n/a — no production source under `apps/` or `packages/`; `gh.ts` prints no token (`check:security` runs at `branch-finish`) | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna high`, round 1 `REVISE` (F1), round 2 `APPROVED`;
records `docs/reviews/2026-11-29-team-flow-handoff-code-branch-r1.md` and `-r2.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | CODE r1 F1 | Three skill gates still asked the whole roster before the phase in team mode | ARC | fixed in `44af798ab` |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N, 2026-11-29. Lessons: L350 (from Q1).
