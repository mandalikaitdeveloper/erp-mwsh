# Plan: schema rule revision

Date: 2026-11-29 · Branch: `docs/schema-rule-revision` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: the H01 "Iron Law" forbids a per-operation request schema, but four contracts need one
  (create-only field, required `version` on update, different defaults, idempotency key).
- Expected result: the skills allow a per-operation request schema when its shape differs, and
  still forbid a mechanical derivative. The enum rule names `.extract()` for subsets and the
  `enums.ts` registration. The list rule records the `zPaginated` target as pending.
- Non-goals: no change to `scripts/` gates (next `chore/` branch), no new `zPaginated` helper,
  no migration of the 22 hand-written list schemas, no rename of the 8 existing schemas, no code.

## Design

Audit of 2026-11-29 (this session): 116 BE `*.schema.ts` files re-export only. The Iron Law hits
`packages/shared/src/item/item.schema.ts:59-70`, `forecast/rm/buffer.schema.ts:42`,
`prodev/projection.schema.ts:84`, `warehouse/stock-opname/stock-opname.schema.ts:52,64`. Each has a
real shape difference. With `.partial()`, the required `version` becomes optional. The create
default `is_active=false` also fills an omitted update field. Sources: Google AIP-133, AIP-134 (per-method request), AIP-203
(`IMMUTABLE`), AIP-132 (named list response), Zod 4 API (`.extract()`).
Rule text: a per-operation schema is `Request<F><Action>Schema` + DTO, allowed only with a
shape difference; a schema whose whole initializer is `.partial()`/`.pick()`/`.omit()` of another
exported schema stays forbidden. This extends L155. The 8 existing names stay (TS names are not on
the wire). Files: `backend-dev-flow/references/rules.md` (R005 row, H01), `rules/api.md`,
`anti-patterns.md`, `backend-code-review/SKILL.md` (H01 row), `backend-module/templates/02-error-dto.md`,
`backend-endpoint/references/domain-action-example.md`, `docs/conventions/check-conventions.md` (R005 gap note).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/backend-dev-flow/references/rules/api.md`, `.agents/skills/backend-dev-flow/references/anti-patterns.md`, `.agents/skills/backend-code-review/SKILL.md`, `.agents/skills/backend-module/templates/02-error-dto.md`, `.agents/skills/backend-endpoint/references/domain-action-example.md`, `docs/conventions/check-conventions.md` | `backend-dev-flow` | `rg -n -e "Iron Law" -e "RequestCreate" -e "zPaginated" -e "extract" .agents/skills/backend-dev-flow .agents/skills/backend-code-review .agents/skills/backend-module .agents/skills/backend-endpoint docs/conventions/check-conventions.md` shows the new wording and no old absolute ban; `bun run check:workflow` exit 0 | – |
| T2 | docs | ARC | docs | `docs/lessons/L3NN-<slug>.md`, `docs/lessons/README.md` | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` exit 0 | T1 |
| T3 | docs | ARC | hand-off | this plan (Ledger, Record); GitHub follow-up issues for the gate fix and the `zPaginated` migration | `none (hand-off)` | DESIGN review by the code reviewer on the final commit (`.agents/prompt-review.md`); ledger row `self-review ARC`; stop before push | T1, T2 |

## Execution Context

- Plan approved: user, 2026-11-29 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: codex:gpt-6-luna high (DESIGN review, another model family)
- Review cap: 3
- Finish: stop before push
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| execute | T1 | claude:opus-5.5 | db5da2757 → 66ca71b22 | `rg -n -e "Iron Law" -e "RequestCreate" -e "zPaginated" -e "extract" …`; `bun run check:workflow` | 0 | new wording present; `workflow-check: 0 error`; zod 4.6.7 probe: `.partial()` gave `is_active:false`, `version` optional; `.extract()` example parses |
| execute | T2 | claude:opus-5.5 | 66ca71b22 → d31ff1f5d | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | `lessons: ok`; fold warning: 28 active lessons |
| self-check | T3 | claude:opus-5.5 | d31ff1f5d → e61a9539f | sentence-length and twin-file self-check (`.agents/prompt-review.md`) | 0 | one long sentence split in `backend-code-review` H01 row; twins consistent |
| review r1 | T3 | codex:gpt-6-luna high | e61a9539f | `codex exec -s read-only` | 0 | REVISE, F1 medium + F2 low accepted: `docs/reviews/2026-11-29-schema-rule-revision-design-r1.md` |
| review r2 | T3 | codex:gpt-6-luna high | 6e020c418 | `codex exec -s read-only` (delta) | 0 | APPROVED: `docs/reviews/2026-11-29-schema-rule-revision-design-r2.md` |
| self-review ARC | T3 | claude:opus-5.5 | 6e020c418 | plan mini checklist (`feature-plan`) | 0 | 3 tasks, each with skill and Verification; scope kept to Non-goals; follow-ups filed: #536 (gates), #537 (`zPaginated`), milestone #46 |

## Record

QA report: n/a — documentation-only change, no endpoint, screen, or form change.

Verify: documentation-only and skill-only change, so no build or tests run (`AGENTS.md` → Testing policy).

Lessons: L348 (gate blind after a code move). Review r1 findings: none — one-step wording fixes.
Fold due: 28 active lessons.
