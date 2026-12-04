# Item purchase data (S2) — DESIGN review r1

Reviewed commit: e3d57fb59
Reviewer: Codex CLI 0.172.0 on Orca 1.4.279, model gpt-6-luna, effort high (roster, user 2026-11-29)
Author: Claude Code (claude-opus-5-5), SA and ARC = Mikael
Slices: A (README.md, ui.md) dispatch ctx_fd6f7b06cdd5; B (api.md, data.md, flow.md) dispatch ctx_8d21861114c8; run run_803c9d2c6f34
Review worktree: detached at e3d57fb59; `git status --short` empty before and after in the review and build worktrees.

## Slice A reply

Verdict: REVISE
Summary: [Certain] Slices' core requirements and screens align, but fragrance access has conflicting authorization behavior between README and UI/API. The conflict makes it unclear whether editors can save non-supplier fields when supplier rows are unreadable.

Findings:
- id: A1
  severity: medium
  rule: S01
  path: docs/modules/item/purchase/README.md:85
  evidence: BR8 says an edit to an item with a fragrance row is refused with 403; AC15 at line 116 specifically refuses when the actor edits any supplier row. Conversely api.md:42 and :62 scope  and the 403 to supplier changes, and ui.md:36 says the rest of the form can remain editable. Scenario: an RM editor lacks , sees a readable general supplier plus a hidden fragrance row, changes only the item name, and saves. The requirements do not say consistently whether that update succeeds.
  fix: Define BR8 as a supplier-field-only restriction or a whole-item edit restriction, then align API, UI, AC15, and permission matrix with that choice.

Coverage: Read AGENTS.md and product-context; reviewed purchase README and ui in full, purchase api for UI data sources, parent item ui for screen delta and permissions, DESIGN screen patterns, and the three named legacy RM UI files. Checked Codebase findings citations and requirements, screens, AC links, statuses, permissions, and screen/API mappings.
Limitations: Read-only review; did not run tests or gates as instructed.

### Dispositions (slice A)

- A1 (medium): **accepted.** README BR8 refuses only supplier changes, and AC15 says "edits any supplier row". The ambiguous text was `ui.md:36` ("the rest of the form stays editable only when the server allows it"). Fix: ui.md states that the other fields stay editable and the save omits `suppliers`; a permission matrix row for the other fields; api.md error row "body omits `suppliers` → 200, rows stay"; README Codebase findings now say the old RM refused the whole edit (`rm.service.ts:208,214`) and that S2 narrows it to supplier changes, as approved BR8 says. BR8 text unchanged.

## Slice B reply

Verdict: REVISE
Summary: [Certain] S2 docs add fields to existing response contracts while claiming additive compatibility, which conflicts with H06. [Certain] The archive plan is not reflected by the current ItemArchive model and retention copy path.

Findings:
- id: B1
  severity: high
  rule: H06
  path: docs/modules/item/purchase/api.md:3,9-10,40-42
  evidence: The API says every change is additive and a slice 1 client keeps working, but adds plan_purchase, suppliers, and can_edit_suppliers to existing list/detail responses. H06 forbids adding keys to a strict response schema parsed by a deployed client; slice 1's actual schemas are in ../api.md and need a new response contract/field or a documented breaking coordinated migration.
  fix: Resolve compatibility explicitly, update the user-facing contract and web consumers in the same change, and keep deployed strict response parsers compatible.
- id: B2
  severity: medium
  rule: D11
  path: docs/modules/item/purchase/data.md:35; apps/api/prisma/schema.prisma:3822-3843; apps/api/src/modules/application/item/retention/item-retention.service.ts:34-45
  evidence: Data docs promise ItemArchive.plan_purchase retains the setting, but current ItemArchive has no such field and archiveItemBatch copies an explicit column list that omits it. After setting purchase true and retaining a trashed FG, the archived row cannot preserve that value unless both schema and copy SQL change.
  fix: Include the new field in the archive table definition and retention INSERT/SELECT contract, with its migration and verification scope recorded.

Coverage: Reviewed AGENTS.md and product-context.md; purchase api.md, data.md, flow.md in full; README business rules, ACs, abuse cases and Codebase findings; backend rule catalog including D11-D14, H06, S01, S06, S09-S11; specified Prisma, migration, shared schema, unit-price, RM service/write helper, item Others, retention and supplier purge sources.
Limitations: Read-only DESIGN review only; did not run tests or gates as instructed. Parent API/data/flow claims were checked only where the purchase slice references them.
### Dispositions (slice B)

- B1 (high): **rejected with evidence.** H06 (`.agents/skills/backend-dev-flow/references/rules.md:134`) forbids a new key only in a `.strict()` response schema. `ResponseItemSchema` is a plain `z.object(...)` without `.strict()` (`packages/shared/src/item/item.schema.ts:72`), so an old parser strips the new keys. The `.strict()` schemas in that file are request and query schemas (`item.schema.ts:59-69,116,119,129,137`), which get only optional fields. `apps/web` is updated in the same branch (fe track), as H06 requires. Clarifying note added at the top of `api.md`.
- B2 (medium): **accepted as a clarification.** data.md already listed the new `items_archive.plan_purchase` column and flow.md the copy; both now name the explicit INSERT and SELECT column lists of `archiveItemBatch` (`item-retention.service.ts:34-45`) as the place to change. The plan gives it a task.

## Candidate lessons

- None new: A1 is an existing pattern (L327, list each old behavior as a BR or a non-goal); the narrowing is now recorded.
