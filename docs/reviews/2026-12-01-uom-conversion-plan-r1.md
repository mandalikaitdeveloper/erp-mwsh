# PLAN review r1 — unit conversion

Reviewed SHA: c8e6e35b4 · Reviewer: codex:gpt-6-luna, effort high (Orca worker, dispatch ctx_5a9b2c8224de, detached review worktree) · Author: claude:opus-5-5 · Date: 2026-12-01
Target: docs/plans/2026-12-01-uom-conversion.md and docs/modules/master/unit-conversion/

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Plan covers all BR1–BR18 and AC1–AC19 at a high level, but its FE task inventory and verification omit existing exact-object request tests affected by the new contract fields. No files were changed and no tests or gates were run.

Findings:
- id: F1
  severity: medium
  rule: L148 / feature-plan checklist
  path: docs/plans/2026-12-01-uom-conversion.md:38, 50-53
  evidence: T4 adds unit_conversion_id to the shared create/update schemas; T17 lists only new conversion tests and two FE component files, while existing strict request assertions are in apps/web/src/test/item/rm/rm-item-form.schema.test.ts:98-110,129-139 and apps/web/src/test/item/fg/builder/builder.utils.test.ts:40-55,62-95. The plan does not name these tests or add them to T17 Verification. These exact-object checks will need expected fields updated and the tests should be included in the verification scope.
  fix: Add the existing RM and FG builder schema test files to T17 ownership and Verification, including their contract assertions.

Coverage: [Certain] Confirmed HEAD c8e6e35b4; read AGENTS.md, CLAUDE.md, product context, team, flow, feature-plan and backend/frontend rule references, the plan and module docs, requested named code paths where relevant, and Vitest/API scoped-run globs. Checked task ownership, test command globs, contract dependency ordering, and BR/AC mappings.
Limitations: [Certain] No tests, gates, or write commands were run per instruction.

## Dispositions (author)

- F1 — accepted. Confirmed `toStrictEqual` at `rm-item-form.schema.test.ts:98` and `toEqual` at `builder.utils.test.ts:42`. T17 now lists `builder.utils.ts`, both test files, and the UI tests that may assert a body; its Verification runs `test:logic` and `test:ui` on `src/test/item` and asserts `unit_conversion_id` in the converters. The fe ownership row covers the T17 files in `apps/web/src/test/item/`.

## Candidate lessons

- PLAN r1 F1: the rule L148 (exact-object assertions) is folded into `feature-plan` → Ownership rules for shared constant objects only. It missed request converters. T21 widens that line (Plan gate: no `.agents/` edit before the start bundle). No new lesson id: the fold rule says improve the existing rule.
