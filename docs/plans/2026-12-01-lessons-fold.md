# Plan: lessons fold 2026-12-01

Date: 2026-12-01 · Branch: `docs/lessons-fold-2026-12-01` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: `lessons.ts check` warns at 40 active lessons; the fold threshold is 15.
- Expected result: L348–L387 live as lines in their owner files, their entry files are deleted,
  and their index rows say `folded → <owner file>`.
- Non-goals: no rule changes beyond the fold lines. No lesson stays active.

## Design

The fold follows `lessons-learned` → Fold. `lessons.ts audit` listed 40 active lessons on
`staging` (`e7ff6088d`). The only unmerged remote branch, `feature/item-master`, changes
L174–L178 only (L298 check). The user approved the fold table on 2026-12-01: 40 Fold, 0 Keep,
0 Retire. L352, L354, L363, and L387 already have their line in the owner file. L348 is cited,
but its owner bullet states only the gate details, so the fold adds the rule sentence.

| Lesson | Owner file → section |
|---|---|
| L348 | `.agents/skills/backend-dev-flow/references/rules/api.md` → What the gates see |
| L352 | `.agents/skills/branch-finish/SKILL.md` §2 (line exists) |
| L354, L356, L365 | `.agents/skills/backend-database/references/queries.md` → row locks, query rules |
| L363 | `docs/conventions/discovery.md` §1 (line exists) |
| L387 | `.agents/skills/frontend-testing/references/patterns.md` (line exists) |
| L364, L383 | `.agents/skills/backend-jobs/SKILL.md` → Checklist |
| L357 | `.agents/skills/backend-auth/SKILL.md` → Common mistakes |
| L351 | `.agents/skills/backend-endpoint/SKILL.md` §2 |
| L355 | `.agents/skills/export-csv/SKILL.md` §3 |
| L373 | `.agents/skills/backend-dev-flow/references/rules.md` → R013 row |
| L361, L362, L369, L370, L374, L378 | `.agents/skills/backend-testing/SKILL.md` |
| L353, L358, L367 | `.agents/skills/feature-discovery/SKILL.md` §2, §4, §6 |
| L360, L366, L368, L380 | `.agents/skills/feature-design/SKILL.md` §1, §5, §6 |
| L381 | `.agents/skills/feature-plan/SKILL.md` → Task rules |
| L350 | `.agents/prompt-review.md` → Workflow docs self-check |
| L359 | `.agents/skills/orchestrator/SKILL.md` → Rules |
| L371 | `docs/team.md` → `team:whoami` output table |
| L349, L385 | `docs/testing/ci.md` → Rules |
| L372, L386 | `docs/ai-development-flow.md` §8.1 |
| L375 | `.agents/skills/frontend-design/SKILL.md` → Core rules |
| L382 | `.agents/skills/frontend-forms/SKILL.md` §4 |
| L376, L377 | `.agents/skills/frontend-testing/SKILL.md` → Browser and E2E gate |
| L379 | `docs/qa/README.md` → Black box testing |
| L384 | `docs/qa/template.md` → header |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | owner files of the Design table; `docs/lessons/L348-*.md` … `L387-*.md` (deleted); `docs/lessons/README.md` | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` exit 0 with 0 active; every owner file cites its id | – |
| T2 | docs | ARC | hand-off | this plan (Ledger, Record); `docs/reviews/2026-12-01-lessons-fold-design-r*.md` | `none (hand-off)` | DESIGN review APPROVED on the final commit (`.agents/prompt-review.md`); ledger row `self-review ARC`; push and PR only on the user's go-ahead | T1 |

## Execution Context

- Plan approved: user, 2026-12-01 (fold table approval, `lessons-learned` → Fold step 5; flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: codex:gpt-6-luna medium (DESIGN review, another model family)
- Review cap: 3
- Finish: `branch-finish` end stop; push and PR only on the user's go-ahead
- Team mode: team
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| execute | T1 | claude:opus-5.5 | ccb97e401 → faf518e34 | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | 40 rows folded, every owner cites its id; `lessons: ok` (0 active) |
| review r1 | T2 | codex:gpt-6-luna medium | faf518e34 | `codex exec -s read-only` (3 slices) | 0 | REVISE: A-F1, C-F1, C-F2 medium, B-F1 low, all accepted: `docs/reviews/2026-12-01-lessons-fold-design-r1.md` |
| fix | T2 | claude:opus-5.5 | faf518e34 → 6d7ce54df | restore the L378, L376, L371 conditions; split the L350 sentence | 0 | `lessons: ok` |
| review r2 | T2 | codex:gpt-6-luna medium | 6d7ce54df | `codex exec -s read-only` (delta A, B; full owner diff C) | 0 | APPROVED (A, B, C): `docs/reviews/2026-12-01-lessons-fold-design-r2.md` |
| self-review ARC | T2 | claude:opus-5.5 | 6d7ce54df | plan mini checklist (`feature-plan`); `check:plan-gate`, `check:workflow`, `lessons.ts check` | 0 | see the Record |

## Record

QA report: n/a — documentation-only change, no endpoint, screen, or form change.

Verify: documentation-only change, so no build or tests run (`AGENTS.md` → Testing policy).

Lessons: none new. The four review findings were one-step wording slips in folded lines. The session's own `sed` redaction of an env URL repeated L372; this fold moves L372 into `docs/ai-development-flow.md` §8.1.
