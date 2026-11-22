# CODE review be r2 — warehouse transfer scope and supply (contract + be)

- Reviewed commit: `b92b2fe22`. Verdict: APPROVED. 2 low (SB2-F1, SB2-F2), fixed in `6120d6443`.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`). Author: `claude:sonnet`.

## Reply

Verdict: APPROVED
Summary: All five round 1 findings (SB1-F1 through SB1-F5) and security F4 are properly fixed in commit `b92b2fe22` with matching tests: BR6 role-change rejections resolve real Warehouse names instead of leaking UUIDs, `supplyActivityLines` packs removals before additions without bare labels or budget overruns, plain Warehouse updates skip relation reads, stale-lock retries and BR7 have direct tests, and `applyWarehouseUpdate` uses a `LockScope` union with focused helpers. Two low-severity edge cases remain in the delta; neither blocks approval.

Findings:
- id: SB2-F1
  severity: low
  rule: -
  path: apps/api/src/modules/application/warehouse/warehouse.service.ts:363-369
  evidence: `assertRemainingSupply` runs `const unknown = kept.ids.filter((id) => !byId.has(id))` and `await tx.warehouse.findMany({ where: { id: { in: unknown } }, select: { id: true, name: true } })` unconditionally before checking `next.role !== "STANDARD"` (line 366) or `next.removedTypes.length === 0` (line 369). On every single-side relation save (`PUT /api/app/warehouse/:slug` with only `supplied_from_warehouse_slugs` or only `supplies_to_warehouse_slugs`) where the unchanged side holds at least one partner, `lockIdsFor` uses `"changed-sides"` so `kept.ids` are absent from `byId`, causing an extra DB query on the happy path whose result `extra` is immediately discarded.
  fix: Return early when `next.role === "STANDARD" && next.removedTypes.length === 0`, or move the `unknown`/`extra` query inside the `if (next.role !== "STANDARD" && kept.ids.length + kept.newCount > 0)` branch (every partner in `kept.ids` is already in `byId` when `next.removedTypes.length > 0`).

- id: SB2-F2
  severity: low
  rule: S14
  path: apps/api/src/modules/application/warehouse/warehouse.shared.ts:46-48,65
  evidence: Line 65 executes `rows.map((row, index) => row.text.replace("XX/XX", `${index + 1}/${rows.length}`))` on all rows, including `rows[0]`. `rows[0]` is initialized from `header` (`Warehouse #${slug}: ${name}`), not `continuation`; if a Warehouse `name` contains the literal substring `"XX/XX"`, the first activity log line mutates the Warehouse name to `"1/1"` (or `"1/N"`).
  fix: Skip the placeholder replacement on the header row (`index === 0 ? row.text : row.text.replace("XX/XX", `${index + 1}/${rows.length}`)`).

Coverage:
- Plan: `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`
- Round 1 findings: `/private/tmp/warehouse-transfer/s2/code-be-r2/prev.md`
- Delta: `/private/tmp/warehouse-transfer/s2/code-be-r2/delta.diff`
- Module docs: `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/supply/{README,data,api,flow}.md`
- Security record: `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/reviews/2026-11-22-warehouse-transfer-scope-supply-be-security.md`
- Rules: `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-dev-flow/references/rules.md`
- Source & test files at `b92b2fe22`: `apps/api/src/modules/application/warehouse/warehouse.{controller,shared,service}.ts`, `apps/api/src/lib/activity-logger.ts`, `packages/shared/src/warehouse/warehouse.schema.ts`, `apps/api/src/test/fixtures/race.ts`, `apps/api/src/test/warehouse/warehouse.supply.{activity,service,routes}.test.ts`

Limitations:
- Read-only review with no shell access: did not run `bun test`, `tsc`, `check:conventions`, `check:arch`, `check:parity`, `check:security`, or `prisma migrate status`.
- Transfer scope, migrations, and carry lock files were unchanged since `585228eef` (absent from `delta.diff`) and were not re-read in round 2; their round 1 review results stand.
