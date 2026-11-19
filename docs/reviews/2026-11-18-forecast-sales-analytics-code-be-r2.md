# Review — forecast sales analytics — CODE be r2

Reviewed commit: c222aec0b (delta `c6f4c7697..c222aec0b`)
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`
Verdict: APPROVED (0 high, 0 medium, 1 low)
Verification by the orchestrator before the round: `bun run --cwd apps/api test src/test/forecast/sales-analytics/` 64 pass, 0 fail on c222aec0b.

## Reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] Round 2 delta (`c6f4c7697..c222aec0b`) resolves all accepted Round 1 findings (`src` F1–F4, `src` F5 part 2, `test` F1–F4) and introduces no new defects. Only the known low-severity `src` F5 part 1 remains open (raw U+FEFF at `sales-analytics.report.service.ts:144`), with identical UTF-8 bytes on the wire and no open high or medium findings.

Findings:
- id: F1
  severity: low
  rule: S18
  path: apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.report.service.ts:144
  evidence: Confirmed open from Round 1 (`src` F5 part 1): `reportCsv` still embeds a literal invisible U+FEFF character in ``return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");`` instead of the explicit `\uFEFF` escape. Runtime UTF-8 output (`EF BB BF` BOM prefix) is byte-identical; only source readability and editor safety are affected.
  fix: Replace the literal U+FEFF character with `\uFEFF` (for example via a hex-aware script or `String.fromCharCode(0xfeff)`) when convenient.

Coverage:
- Round 1 findings checked against `/tmp/forecast-sales-analytics/code-be-r2.delta.diff` (lines 1-360) and target files:
  - `src` F1 (`D10`): Fixed in `sales-analytics.service.ts:5,295` (`list` now calls `GetPagination(query.page, query.take)` from `apps/api/src/lib/utils/pagination.ts:1-9`).
  - `src` F2 (`S22`, `E04`): Fixed in `sales-analytics.service.ts:297-300` (`list` calls `countScope` and short-circuits when `skip >= count` to `{ rows: [], total: count }` without passing oversized page bounds to `::bigint` in `readFgRows`); covered by `sales-analytics.service.test.ts:333-342` (`Number.MAX_SAFE_INTEGER`).
  - `src` F3 (`G11`): Fixed by extracting `groupFgRows` (`sales-analytics.service.ts:185-208`, 24 lines; `readFgRows` is now 33 lines at `:211-243`) and `monthKeyOf`/`fgCells`/`totalCells` (`sales-analytics.report.service.ts:61-89`, max 13 lines; `reportRows` is now 27 lines at `:97-123`).
  - `src` F4 (`G14`): Fixed with `@throws` JSDoc on `reportRows` (`sales-analytics.report.service.ts:91-96`), `reportCsv` (`:132-135`), `list` (`sales-analytics.service.ts:287-290`), and `summary` (`:321-324`).
  - `src` F5 (`S18`): Part 2 fixed (`resolveChannelIds` returns `null` for `codes.length === 0` at `sales-analytics.service.ts:91`, and `issuanceRangeSql` emits `AND FALSE` for `channelIds.length === 0` at `:126-128`, avoiding `Prisma.join([])`); Part 1 remains open as `F1` (`low`) above.
  - `test` F1 (`BR12`, `T01`): Fixed in `sales-analytics.report.test.ts:104-117` (seeds third in-tab FG `FSA-H3` with 100 qty, selects `[h1.slug, h2.slug]` in ascending order with `sort_by: "fg_code", sort_order: "desc"`, and asserts `["FSA-H2", "FSA-H1"]`, `total === 2`, and `total_row.total_quantity === 137`).
  - `test` F2 (`BR12`, `S15`): Fixed in `sales-analytics.route-guard.test.ts:21-27` (asserts `maxRequests: 30` and `interval: 60` inside `limitReports`).
  - `test` F3 (`BR6`): Fixed in `sales-analytics.service.test.ts:107-123` (selects two of three channels `X` and `Y` while excluding `Z`, asserting `150` on both `list` and `summary`).
  - `test` F4 (`S18`): Fixed in `sales-analytics.report.test.ts:166-176` (asserts negative MoM `-5` is written unquoted as `FSA-N1,-5\r\n`, not `'-5`).
- Files actually read:
  - `docs/reviews/2026-11-17-forecast-sales-analytics-code-be-r1.md` (lines 1-148)
  - `/tmp/forecast-sales-analytics/code-be-r2.delta.diff` (lines 1-360)
  - `apps/api/src/lib/utils/pagination.ts` (lines 1-9)
  - `.agents/skills/backend-dev-flow/references/rules.md` (lines 1-197)
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.report.service.ts` (lines 1-145)
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.service.ts` (lines 1-333)
  - `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` (lines 1-150)
  - `apps/api/src/test/forecast/sales-analytics/sales-analytics.report.test.ts` (lines 1-210)
  - `apps/api/src/test/forecast/sales-analytics/sales-analytics.route-guard.test.ts` (lines 1-37)
  - `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts` (lines 90-140, 315-343)

Limitations:
- Per the read-only file-view tool rule, no shell commands were executed (`bun test`, `bun run typecheck`, `check:conventions`, `check:arch`, `check:security`, `check-parity`), so runtime execution of the added/updated tests and static gates at `c222aec0b` was not observed directly.
- Review focused on the Round 2 delta (`c6f4c7697..c222aec0b`) and directly affected context lines; unchanged files from Round 1 were not re-read in full.
```

## Dispositions

- F1 (low, src F5 part 1 of r1) — accepted risk. The worker edit tools normalize U+FEFF, so the escape could not be written; bytes on the wire are identical (`EF BB BF`). Candidate lesson: write a BOM as `\uFEFF` from the start; a raw character cannot be fixed by the agent edit tools.

The CODE review loop of track be is closed at r2. Track be is ready for O7.
