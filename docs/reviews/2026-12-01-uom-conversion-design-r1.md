# DESIGN review r1 — unit conversion

Reviewed SHA: 019ab4370 · Reviewer: codex:gpt-6-luna, effort high (Orca worker, dispatch ctx_136931e58ade, detached review worktree) · Author: claude:opus-5-5 · Date: 2026-12-01
Target: docs/modules/master/unit-conversion/ (README, ui, api, data, flow)

## Reply (verbatim, translated headings kept)

Verdict: REVISE
Summary: The reviewer read the design docs, the relevant source, the SOP rules, and the UI rules. It reports a wrong AC5 number, and asks to align the item contract and the import path with the source.

Findings:
- id: F1
  severity: high
  path: docs/modules/master/unit-conversion/README.md:151
  evidence: PCS KTL = 1/768 KG, so 562500 PCS KTL to KG = 562500×5000/(150×100×256) = 24,414.0625 KG, not 732.421875. flow.md:48 repeats it.
  fix: Change AC5 and flow.md to 24,414.0625.
- id: F2
  severity: medium
  rule: H06
  path: docs/modules/master/unit-conversion/api.md:23-27
  evidence: The item request is said to gain `unit_conversion_id`, but `packages/shared/src/item/item.schema.ts:40-90` has no such field and its request schemas are `.strict()`; `ResponseItemSchema` (106-133) has no `unit_conversion`.
  fix: Mark it as the planned contract of the contract lock.
- id: F3
  severity: medium
  path: docs/modules/master/unit-conversion/README.md:39-44
  evidence: Codebase findings do not name the item import code path that must apply BR14, while api.md makes a unit change in the import a row error.
  fix: Add the item import file and location to Codebase findings.
- id: F4
  severity: low
  path: docs/modules/master/unit-conversion/data.md:60-67
  evidence: The composite FK target (id, base_unit_id) needs an extra unique. The docs say the FK is hand-written and Prisma has a scalar relation, but do not say how the migration and client avoid a duplicate FK.
  fix: Document the SQL constraint and the Prisma relation approach.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; the five target docs; backend and frontend rule catalogs; docs/DESIGN.md; Prisma Unit, Item, ItemCategory; unit delete; shared schemas; security allowlist; list-window helpers; reset order; AC examples and SOP decisions.
Limitations: No tests or gates; no migration exists yet.

## Dispositions (author)

- F1 — rejected. 562,500 × 5,000 / (150 × 100 × 256) = 2,812,500,000 / 3,840,000 = 732.421875 (recomputed with `python3`, 2026-12-01). The finding's own formula gives the documented value; 24,414.0625 is an arithmetic slip of the reviewer. AC5 and flow.md stay.
- F2 — accepted. api.md now says the item fields are planned for the contract lock and cites `item.schema.ts:40-133` and `.strict()`.
- F3 — accepted. README Codebase findings name `item/import/bulk/bulk.upsert.ts:168-193`, `item/import/import-classify.shared.ts`, and `item/shared/item.shared.ts:292-300`. flow.md puts the BR14 import check in the classification step, because an FK error in the raw chunk upsert would fail the whole chunk.
- F4 — accepted, with a changed approach. A probe (`prisma validate`, Prisma CLI 7.9.1) accepts the optional composite relation `(unit_conversion_id, unit_id) → (id, base_unit_id)`. data.md now declares it in `schema.prisma`, not as hand-written SQL, so `migrate diff` never proposes to drop it. Lesson L394.

## Candidate lessons

- L394 (F4): probe Prisma before a design plans a hand-written FK.
