# Plan: lessons fold 2026-12-16

Date: 2026-12-16 · Branch: `docs/lessons-fold-2026-12-16` (flow §2.0) · Tier: Fast · Job: docs
Modules: `purchase` (status rows only)

## Brief

- Goal: `lessons.ts check` warns at 174 active lessons; the fold threshold is 15. The S4 status rows on `staging` are stale after #951.
- Expected result: 172 lessons live as lines in their owner files, their entry files are deleted, and their index rows say `folded → <owner file>`. L424 and L529 stay active.
- S4 status: `docs/prd/README.md` row "Item slice S4" says `implemented`; `docs/modules/purchase/po-qc-items/README.md` BR47–BR49 say `implemented`.
- Non-goals: no rule changes beyond the fold lines. No product behavior change.

## Design

The fold follows `lessons-learned` → Fold. `lessons.ts audit` listed 174 active lessons on `staging` (`34b9e3894`).
L298 check: the only open PR that touches `docs/lessons/` (#699) changes the index only, no entry file.
The user approved the fold table on 2026-12-16: 172 Fold, 2 Keep, 0 Retire.
Keep: L529 is a purchase PO domain rule; its owner is `docs/modules/purchase/po/`, not a skill. L424 has no owner section for script tests yet.
Twelve lessons already have their line in the owner file (L388–L392, L394–L397, L434, L504, L524).
Apply notes: L413 and L552 share one `feature-discovery` line; folded lines over the sentence limit are split; the L479 fold also changes the ledger merge sentence of flow §7.

| Owner file | Lessons |
|---|---|
| `.agents/skills/backend-database/SKILL.md` | L389, L457, L460, L468, L476, L483, L514, L548 |
| `.agents/skills/backend-database/references/performance.md` | L484 |
| `.agents/skills/backend-database/references/queries.md` | L395 |
| `.agents/skills/backend-database/references/schema-design.md` | L463, L466 |
| `.agents/skills/backend-dev-flow/references/rules/api.md` | L416 |
| `.agents/skills/backend-dev-flow/references/rules/security.md` | L402, L404 |
| `.agents/skills/backend-dev-flow/references/rules/testing.md` | L473 |
| `.agents/skills/backend-endpoint/SKILL.md` | L414, L464, L469, L518, L544 |
| `.agents/skills/backend-testing/SKILL.md` | L407, L410, L411, L412, L417, L422, L432, L441, L447, L462, L474, L480, L481, L494, L500, L536, L537, L543, L558 |
| `.agents/skills/backend-testing/references/integrity.md` | L524 |
| `.agents/skills/backend-verify/SKILL.md` | L540 |
| `.agents/skills/branch-finish/SKILL.md` | L421 |
| `.agents/skills/bug-fix/SKILL.md` | L521, L530 |
| `.agents/skills/export-csv/SKILL.md` | L392 |
| `.agents/skills/export-csv/references/table-report-core.md` | L440 |
| `.agents/skills/feature-design/SKILL.md` | L394, L452, L455, L458, L505, L510, L516, L525, L546, L549 |
| `.agents/skills/feature-discovery/SKILL.md` | L413, L439, L503, L528, L552 |
| `.agents/skills/feature-discovery/references/coverage.md` | L459 |
| `.agents/skills/feature-execute/SKILL.md` | L493 |
| `.agents/skills/feature-plan/SKILL.md` | L396, L397, L400, L406, L446, L470, L471, L475, L477, L487, L490, L495, L522, L527, L542 |
| `.agents/skills/feature-plan/references/plan-checks.md` | L420, L438, L501, L509, L559 |
| `.agents/skills/feature-plan/templates/plan.md` | L479 |
| `.agents/skills/frontend-api-client/references/client.md` | L465, L472, L541, L547 |
| `.agents/skills/frontend-design/SKILL.md` | L398, L456 |
| `.agents/skills/frontend-design/references/actions-and-messages.md` | L553 |
| `.agents/skills/frontend-dev-flow/references/react.md` | L507, L545 |
| `.agents/skills/frontend-forms/SKILL.md` | L556 |
| `.agents/skills/frontend-forms/references/server-errors-and-dialogs.md` | L461, L496, L511, L512 |
| `.agents/skills/frontend-route/SKILL.md` | L502 |
| `.agents/skills/frontend-route/references/errors-and-pending.md` | L478 |
| `.agents/skills/frontend-testing/SKILL.md` | L428, L429, L453, L538, L550, L562 |
| `.agents/skills/frontend-ui/SKILL.md` | L388, L450 |
| `.agents/skills/frontend-ui/references/data-table.md` | L430, L539, L554 |
| `.agents/skills/frontend-ui/references/design-tokens.md` | L442 |
| `.agents/skills/frontend-verify/SKILL.md` | L534 |
| `.agents/skills/github-tracking/SKILL.md` | L426 |
| `.agents/skills/import-pipeline/SKILL.md` | L515 |
| `.agents/skills/import-pipeline/references/backend.md` | L405 |
| `.agents/skills/lessons-learned/references/review-lessons.md` | L403, L427, L444, L499, L504, L513 |
| `.agents/skills/module-documentation/SKILL.md` | L445 |
| `.agents/skills/module-documentation/templates/api.md` | L482 |
| `.agents/skills/orchestrator/SKILL.md` | L409, L418, L492, L560 |
| `.agents/skills/orchestrator/references/review-loop.md` | L437, L448, L485, L557 |
| `.agents/skills/orchestrator/references/roster.md` | L401 |
| `.agents/skills/orchestrator/references/transports.md` | L391, L423, L443, L449, L451, L467, L519, L526 |
| `.agents/skills/orchestrator/references/worker-spec.md` | L390, L399, L408, L415, L436, L486, L491, L497, L532, L533, L551, L561 |
| `.agents/skills/orchestrator/references/worktree-env.md` | L488, L489, L531, L555 |
| `.agents/skills/start-feature/SKILL.md` | L454 |
| `docs/ai-development-flow.md` | L433, L434, L435, L498, L506, L523, L563 |
| `docs/conventions/check-conventions.md` | L520 |
| `docs/conventions/discovery.md` | L535 |
| `docs/qa/README.md` | L508, L517 |
| `docs/testing/ci.md` | L425, L431 |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | SA | docs | `docs/prd/README.md`; `docs/modules/purchase/po-qc-items/README.md` | `module-documentation` | Row "Item slice S4" says `implemented`; BR47–BR49 say `implemented` | – |
| T2 | docs | ARC | docs | owner files of the Design table; the 172 entry files (deleted); `docs/lessons/README.md` | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` exit 0 with 2 active; every owner file cites its id | – |
| T3 | docs | ARC | hand-off | this plan (Ledger, Record); `docs/reviews/2026-12-16-lessons-fold-design-r*.md` | `none (hand-off)` | DESIGN review APPROVED on the final commit (`.agents/prompt-review.md`); ledger row `self-review ARC`; push and PR only on the user's go-ahead | T1, T2 |

## Execution Context

- Plan approved: user, 2026-12-16 (fold table approval, `lessons-learned` → Fold step 5; flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: codex:gpt-6-luna high (DESIGN review, another model family, parallel slices)
- Review cap: 3
- Finish: `branch-finish` end stop; push and PR only on the user's go-ahead
- Team mode: team
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| execute | T1 | claude:opus-5.5 | c8b1622b6 → cf0d13db7 | status rows edited by exact-text replace | 0 | PRD row "Item slice S4" `implemented` (#930, #951, three QA reports); BR47–BR49 `implemented` |
| execute | T2 | claude:opus-5.5 + 12 read-only/apply subagents (claude:opus-5.5) | cf0d13db7 → 7b4f74833 | `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; `bun run check:workflow`; `bun run check:plan-gate` | 0 / 0 / 0 | 172 rows folded, every owner cites its id; `lessons: ok (2 active, 554 folded, 7 retired)`. Incident: the table cells used `<br>` as a line break and the replace script wrote it literally into 10 lines; fixed before the commit (one-step slip, no lesson) |
| review r1 | T3 | codex:gpt-6-luna high | 3e0304dfb | Orca workers, 4 parallel slices (run `run_9330798bbcf5`) | 0 | s4 APPROVED; s1, s2, s3 REVISE: 7 findings (1 medium content L557, 6 Markdown artifacts), all accepted: `docs/reviews/2026-12-16-lessons-fold-design-r1.md` |
| fix | T3 | claude:opus-5.5 | 3e0304dfb → 5b3837005 | exact-text fixes; `lessons.ts check` | 0 | `lessons: ok`; no doubled or escaped backtick in added lines |
| review r2 | T3 | codex:gpt-6-luna high | 657438b42 | Orca workers, delta slices s1, s2, s3 | 0 | APPROVED (s1, s2, s3; s4 in r1): `docs/reviews/2026-12-16-lessons-fold-design-r2.md` |
| self-review ARC | T3 | claude:opus-5.5 | 657438b42 | plan mini checklist (`feature-plan`); `check:plan-gate`, `check:workflow`, `lessons.ts check` | 0 | see the Record |

## Record

QA report: n/a — documentation-only change, no endpoint, screen, or form change.

Verify: documentation-only change, so no build or tests run (`AGENTS.md` → Testing policy).

Lessons: none new. The `<br>` artifact and the review findings were one-step slips in folded lines, fixed in this branch.
