# PLAN review part B r1 — po-arrival-document-open-po

- Reviewed commit: 1231bba1d
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Plan T29–T43 and N5–N7 cover the requested BR, AC, and abuse case mappings. Four medium findings remain: ownership gaps, no planned migration contract test, an ambiguity in FG stock postings, and missing screenshot delivery details.

Findings:
- id: F1
  severity: medium
  rule: flow §6.3
  path: docs/plans/2026-12-10-po-arrival-document-open-po.md:72
  evidence: T29 names `packages/shared/src/enums.ts`, but the contract ownership row at line 131 does not allow that file. FE tasks T36–T39 name tests under `apps/web/src/test/`, while line 133 limits FE test ownership to files from T13–T17.
  fix: Add the enum file and part B frontend test paths to the relevant ownership rows.

- id: F2
  severity: medium
  rule: testing-policy.md §Scope
  path: docs/plans/2026-12-10-po-arrival-document-open-po.md:72
  evidence: T29 adds a migration and runs `test:migration`, but lists no migration test or expected assertions for the new enum, destination columns, CHECK, or FK. The ownership table also assigns no owner to a new part B migration test. The policy requires migration contract tests.
  fix: Name the migration test and its assertions in a task, then authorize its path in the ownership table.

- id: F3
  severity: medium
  rule: D12, T07
  path: docs/plans/2026-12-10-po-arrival-document-open-po.md:123
  evidence: N7 says DIRECT “moves the stock posting location only.” The module data says a Kertas Tester item with an FG destination posts the paired FG entity at receipt (data.md:87). T33 covers count, decision, correction, and issue, but AC34–AC36 exercise only RM-1. Existing QC postings use `entity_type: "RM"` and `lot.rm_id` (incoming.service.ts:1561–1563; issue.service.ts:272–273), so location-only wording leaves FG posting behavior unclear.
  fix: Define the FG entity mapping for all DIRECT QC postings and add verification cases for count, REJECT, and goods issue on a Kertas Tester destination.

- id: F4
  severity: medium
  rule: AGENTS.md screenshot rule
  path: docs/plans/2026-12-10-po-arrival-document-open-po.md:81
  evidence: T38–T39 request visual evidence, and N6 names before/after sources, but neither requires side-by-side screenshots attached to the PR, matching data/state/viewport, or separate evidence for each affected layout. AGENTS.md:322–326 requires those details for UI/UX redesigns.
  fix: Add the required screenshot pairing, viewport, layout, and PR attachment details to the visual verification.

Coverage: Read AGENTS.md, both backend and frontend rule catalogs, docs/DESIGN.md, the part B diff, module docs, T29–T43, N5–N7, ownership rows, runner configs, and relevant QC/warehouse/forecast callers. Checked BR12–BR22, AC29–AC39, AB7–AB9 task verification mappings and lookup callers.  
Limitations: Did not run tests, as instructed. Could not verify future implementation behavior dynamically.
## Dispositions

All findings accepted and fixed in 38f9ee257 (F1 ownership: enums.ts and part B web tests; F2 migration test qc-direct-receipt in T30 with test:migration; F3 FG entity for every DIRECT posting, AC40 in T33; F4 screenshot pairs per N6).
