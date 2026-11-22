# CODE review be r3 — warehouse transfer scope and supply (contract + be)

- Reviewed commit: `6120d6443`. Verdict: REVISE. 1 medium (SB3-F1: a Prisma mock test and an exported private helper, T04/A05), fixed in `670e921b6`.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`). Author: `claude:sonnet`.

## Reply

Verdict: REVISE
Summary: Both round 2 findings are fixed in commit `6120d6443`: `supplyActivityLines` now separates row prefixes from bodies so Warehouse names containing `"XX/XX"` are never mutated (SB2-F2), and `assertRemainingSupply` returns early for a `STANDARD` Warehouse that removes no type (SB2-F1). However, the delta for SB2-F1 introduces a medium-severity T04/A05 defect by exporting the private transaction helper `assertRemainingSupply` solely to test it with a mocked Prisma `TransactionClient`.

Findings:
- id: SB3-F1
  severity: medium
  rule: T04, A05, G14
  path: apps/api/src/test/warehouse/warehouse.supply.service.test.ts:368-393, apps/api/src/modules/application/warehouse/warehouse.service.ts:356
  evidence: To verify the skipped query from SB2-F1, the delta exports the internal helper `assertRemainingSupply` (`warehouse.service.ts:356`, which takes unexported internal types `NextState` and `LockedWarehouse`, has no JSDoc per G14, and depends on `applyWarehouseUpdate` preconditions such as `assertRequestedPartners` already running) and tests it in `warehouse.supply.service.test.ts:371-392` by passing a mocked Prisma `TransactionClient`: `const tx = { warehouse: { findMany: async (args: unknown) => { reads.push(args); return []; } } } as unknown as Parameters<typeof warehouseService.assertRemainingSupply>[0]`. Rule T04 explicitly forbids mocking Prisma ("MUST use the real test Postgres and Redis; MUST NOT mock Prisma; `spyOn` only external IO"), and A05 keeps internal query helpers module-private. Note also that the comment at line 370 ("fails on any warehouse read") does not match the stub, which returns `[]`.
  fix: Revert `assertRemainingSupply` back to a module-private `const` in `warehouse.service.ts` and remove the fake-`tx` `describe` block in `warehouse.supply.service.test.ts`. Per T09 (`rules/testing.md`), ERP has no statement-count helper yet so query-count avoidance on the early return is guarded by code review; if desired, add a real-Postgres service test exercising a single-side relation save on a `STANDARD` Warehouse whose unchanged side already holds a partner.

Coverage:
- Plan: `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`
- Round 2 findings: `/private/tmp/warehouse-transfer/s2/code-be-r3/prev.md`
- Delta: `/private/tmp/warehouse-transfer/s2/code-be-r3/delta.diff`
- Security record: `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-22-warehouse-transfer-scope-supply-be-security.md`
- Module docs: `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/supply/{README,data,api,flow}.md`
- Rules and skills: `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-dev-flow/references/rules.md`, `rules/{testing,typescript-code,architecture}.md`, `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-testing/SKILL.md`
- Source, config, and tests at `6120d6443`: `apps/api/src/modules/application/warehouse/warehouse.{service,shared,controller}.ts`, `apps/api/src/lib/activity-logger.ts`, `apps/api/src/test/warehouse/warehouse.supply.{service,activity}.test.ts`, `apps/api/tsconfig.json`, `apps/api/scripts/check-conventions.ts`

Limitations:
- Read-only review with no shell access: did not run `bun test`, `tsc`, `check:conventions`, `check:arch`, `check:parity`, `check:security`, or `prisma migrate status`.
- Transfer scope, route check, migrations, and carry lock files were unchanged since `b92b2fe22` (absent from `delta.diff`) and were not re-read in round 3; their prior review results stand.
