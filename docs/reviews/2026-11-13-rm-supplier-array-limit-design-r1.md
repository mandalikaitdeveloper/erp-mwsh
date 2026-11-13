# rm-supplier-array-limit — DESIGN review r1

Reviewed commit: ad97c619
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only` (user choice, 2026-11-13)
Author: Claude Code
Target: `docs/modules/inventory/rm-supplier-limit/`

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] BR5 appears enforceable for concurrent RM updates through the RM row lock. However, the D14 decision overstates which writers take that lock, and its cited lock-order document says otherwise.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: docs/modules/inventory/rm-supplier-limit/README.md:117
  evidence: D14 says every link writer takes the RM row lock first. The cited lock-order section says PO amend locks link rows, not the RM row; the PO draft and amend writers update existing links. The README also names RM sheet sync as a link writer at line 34 and excludes it from the new limit at line 66, but does not establish that it takes the RM lock. Therefore, the stated “every link writer” guarantee is unsupported and conflicts with the cited flow.
  fix: State which writers change link counts and verify that each takes the RM row lock before changing them. Scope the BR5 guarantee and D14 wording to those count-changing writers, or specify the additional serialization needed if the sheet writer changes counts without that lock.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; the three rm-supplier-limit docs; rm-supplier-currency README and Lock order section; the listed shared schemas, RM writer/service/route, FG builder service, validator/errors, and web schemas/components; backend rule IDs S22, S10, H06, D14; frontend rules; DESIGN.md Screen Patterns; discovery §5; module-documentation skill. Checked the index and the added “Accepted risks and follow-ups” section.

Limitations: Did not run tests or gates, as instructed. I did not inspect every raw SQL writer beyond the cited code and documented writer references.

## Dispositions

- F1: accepted. Checked against the code: the writers that insert or delete a link are `syncSuppliers` (RM form, FG builder; RM row lock at `rm-write.shared.ts:110-112`) and the RM import (`bulk.upsert.ts:334`; RM row lock at `bulk.upsert.ts:20-29`). The PO draft sync and the PO amend sync only update a link (`rm-supplier-currency/flow.md` → Lock order). The RM sheet sync only reads links (`rm/sheet/sheet.utils.ts:22`); the README finding that named it and the PO services as link writers was wrong. Fix: Codebase findings, Scope, AB5, SOP decision D14, and Open questions now name the count-changing writers and their lock.
