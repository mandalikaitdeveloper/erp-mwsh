# Security review: rounding primitives guard (track be)

Task: T10 · Branch: `refactor/rounding-primitives-guard-be` · Base: `origin/main` (9af948f83)
Reviewed: `git diff 2cd4bdbd1..HEAD -- apps packages` (T6 e0ae167e6, T7 19e0221fd, T8 cca127e99, T9 3660fccab)
Plan: [2026-11-25-rounding-primitives-guard](../plans/2026-11-25-rounding-primitives-guard.md), tasks T6–T9
Rules: S12, D07, D13, S01, H01, S22, D09, E04, S08

Scope: apps/api (`scripts/conventions/r013-decimal-rounding.ts`, `scripts/conventions/index.ts`, `src/modules/application/inventory/rm/stock/stock.service.ts`, `src/modules/application/master/exchange-rate/exchange-rate.utils.ts` (deleted), tests under `src/test/conventions`, `src/test/inventory/rm/stock`, `src/test/purchase/po`, `src/test/master/exchange-rate` (deleted)) and packages/shared/src (`lib/decimal.ts`, `lib/unit-price.ts`, and the schema files that use `hasMaxDecimals`). 27 files, 545 insertions, 87 deletions.
Skill: backend-security-review
Findings: F1 (medium, 🟡, fixed in `c37f8d529`): R013 missed five forms of a rounding call: `Math["round"]`, `globalThis.Math.round`, `(Math).round`, `Number.prototype.toFixed.call(x, 2)`, and `toFixed` on an `any` receiver. No high finding remains. [Pasti] for the probe result. [Likely] for the real impact, because no such form exists in the diff.
Remediation: F1 is fixed in `c37f8d529`. Test first: 5 RED, then 21 GREEN in `r013.test.ts`. Observation O1 (low) needs no fix in this branch.
Re-review: Step 1, `bun run --cwd apps/api test src/test/forecast/ src/test/lib/`: exit 0, 1945 pass, 0 fail, 7538 expect() calls, 133 files. Step 2, `git diff --stat origin/main -- apps/api/src/test/forecast`: empty, exit 0. Step 3, `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0; check:conventions 0 error, 0 warn; check:arch 62 pass, 0 fail; `tsc --noEmit` exit 0. Extra run, `src/test/conventions/ src/test/inventory/rm/stock/ src/test/purchase/po/po.rounding.test.ts`: exit 0, 133 pass, 0 fail. Extra probe of R013 detection, scratch script `/tmp/rounding-primitives-guard/probe-r013.ts`: the baseline reports 1; the five forms in F1 report 0.
F1 re-review (continuation, fix `c37f8d529`): R013 test file `src/test/conventions/r013.test.ts`: 21 pass, 0 fail (RED before the fix: 5 fail, `/tmp/rounding-primitives-guard/t10fix-red.out`; GREEN after: `/tmp/rounding-primitives-guard/t10fix-green.out`). Probe after the fix, `/tmp/rounding-primitives-guard/probe-r013.ts`: every form reports 1 (`/tmp/rounding-primitives-guard/t10fix-probe.out`). `check:conventions --rule R013`: 0 error. `check:conventions`: 0 error, 0 warn. `gate`: exit 0; arch 62 pass, 0 fail; `tsc --noEmit` exit 0.
Status: PASS

`Status: PASS` follows the skill rule: no 🔴 (high) finding remains. The 🟡 finding has a disposition.

## Routes reviewed

No route changed. `git diff --name-only 2cd4bdbd1..HEAD` lists no `*.route.ts` and no controller file. The routes of the touched modules keep their code. A sibling route with a missing gate would be a finding from before this branch, not from this diff; it was not re-audited here.

The stock list and summary handlers (`inventory/rm/stock`) are reads. They do not write.

## Business rule coverage

| Rule | Evidence |
|---|---|
| BR1 | R013 gate on `purchase/` exit 0 (Step 3). Decimal `round2` at `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:232`. The five forms of F1 are now covered by the F1 tests in `r013.test.ts`. |
| BR2 | `apps/api/src/test/conventions/r013.test.ts` (AC4 and AC5 cases, scope and allowlist). Extra run: pass. |
| BR3 | AC8 run (Step 1): 1945 pass, 0 fail. `po.rounding.test.ts` (round2 half cent): pass in the extra run. |
| BR4 | `r013.test.ts` AC9 case: Decimal arithmetic and `Decimal#toFixed` are not reported. Extra run: pass. |
| BR5 | `r013.test.ts` AC1, AC2, AC6, AB1, AB2 cases. Extra run: pass. The five forms of F1 are now covered by the F1 tests in `r013.test.ts`. |
| BR6 | `R013_SCOPES` at `r013-decimal-rounding.ts:47`. Gate output: 0 errors. |
| BR7 | Review. D07 text. The `lib/planning` `Math.round` is outside the R013 scope (`r013.test.ts` AC11 case). |
| BR8 | `apps/api/src/test/inventory/rm/stock/stock.service.test.ts` (AC13 and AC14 cases). Extra run: pass. Code: `stock.service.ts:187-209`. |
| BR9 | Grep: no `convertToIdr` and no `roundUnitPrice` export in `packages/shared`, `apps/web/src`, or `apps/api/src`. Only the local Decimal `roundUnitPrice` at `purchase-order.shared.ts:235` remains. API typecheck exit 0 (Step 3). |
| BR10 | Review of the schema diff (section "Points a to d"). Shared test run (AC16) belongs to the T9 gate. It was not re-run in this launch. |
| BR11 | Review. Docs. No code path. |

## Points a to d

### a. T7: RM stock response (`apps/api/src/modules/application/inventory/rm/stock/stock.service.ts`)

- The Decimal sums: `ZERO` at `:187`, `emptyBalances` at `:188-189`, `addBalance` at `:56-66` (Decimal `add`). [Pasti]
- One wire conversion: `toWireQty` at `:194`, called by `toWireBalances` at `:195-201`. The list uses it at `:242-260`; the summary uses it at `:291`. [Pasti]
- Negative zero: `toWireQty` returns `Number(value.toFixed(2)) + 0` at `:194`. The `+ 0` turns `-0` into `0`. [Pasti]
- Shape: the list keys (`slug`, `barcode`, `name`, `total`, `locations`, `updated_at`, and the five balance keys) are the same. The summary keys (`period_month`, `total_qty`, and the five balance keys) are the same. [Likely, read from the diff]
- Input type: the raw query types `qty` as `Prisma.Decimal` at `:304-308`. The DB column is `Decimal(18,2)` (`apps/api/prisma/schema.prisma:1419`). The sum of 2-decimal values is exact, so `toFixed(2)` only formats it. [Likely]
- Observation O1 (low, not in the diff): `loadLastBalances` at `:206-207` still returns `Number(row.physical_qty)`. This path did not change. The SUM is exact, so no drift appears. It is not a finding for this task.

### b. T8: deleted code and the `UnitPriceSchema` set

- No importer of `convertToIdr` or the float `roundUnitPrice` remains (Points, BR9). [Pasti]
- `UnitPriceSchema` at `packages/shared/src/lib/unit-price.ts:8-9` has the same min (0), max (1,000,000,000), and finite check. Its refine is `hasMaxDecimals(4)` (`packages/shared/src/lib/decimal.ts:3-4`), which is `Number(value.toFixed(4)) === value`. The old refine was the same expression. The message is the same: "Maksimal 4 angka desimal". [Pasti]
- The web typecheck was not run in this launch. [Likely safe: no `apps/web` import was found.]

### c. T9: schema decimals and messages

Each `hasMaxDecimals(n)` below keeps the decimals and message of the old refine. Only the refine call changed in these files.

| Schema | Line | Decimals | Message |
|---|---|---|---|
| `forecast/recipe/recipe.schema.ts` | :13 | 6 | Kuantitas maksimal 6 angka desimal |
| `forecast/discontinue/discontinue.schema.ts` | :88 | 6 | Kuantitas maksimal 6 angka desimal |
| `forecast/rm/anchor-group.schema.ts` | :16, :31, :46 | 6, 9, 2 | Yield, Berat, Safety (same text as before) |
| `forecast/rm/buffer.schema.ts` | :33 | 2 | Persentase maksimal 2 angka desimal |
| `inventory/fg/builder/builder.schema.ts` | :17 | 6 | Kuantitas maksimal 6 angka desimal |
| `inventory/stock-condition/stock-condition.schema.ts` | :34 | 2 | Maksimal 2 angka desimal |
| `lib/unit-price.ts` | :9 | 4 | Maksimal 4 angka desimal |
| `purchase/po/po.schema.ts` | :24, :27, :30, :47, :56, :64 | 2, 6, 2, 2, 2, 2 | Same text as before |
| `qc/incoming/incoming.schema.ts` | :38 | 2 | Maksimal 2 angka desimal |
| `warehouse/stock-opname/stock-opname.schema.ts` | :120 | 2 | Maksimal 2 angka desimal |

- The compat snapshots are unchanged. `git diff --stat origin/main..HEAD -- packages/shared/src/purchase/po/compat-main packages/shared/src/purchase/po/compat-pre-discount` is empty. [Pasti]
- `percentage.schema.ts` is unchanged. It is not in the diff stat. [Pasti]
- The bounds (`min`, `max`, `gt`, `int`) did not change. Only the refine lines changed. [Pasti, from the diff]

### d. T6: R013 cannot pass silently

- An allowlist entry passes only when it matches a file and a member, and its reason is not empty: `r013-decimal-rounding.ts:145-147`. [Pasti]
- An entry with an empty reason is an error: `:151-154`. A stale entry, with no matching reference, is an error: `:155-159`. [Pasti]
- The allowlist has one entry, `tracking.shared.ts` / `round` (`:41-44`). The file has one rounding call, at `apps/api/src/modules/application/purchase/tracking/tracking.shared.ts:48`. [Pasti]
- Observation O1 (low): an entry covers every reference of that member in the file, not one line. A second `Math.round` in `tracking.shared.ts` would pass without a report. This follows the R002 design. AB4 (the code review) is the guard. No fix in this branch.
- Finding F1 (medium): the reference search misses five forms (probe, Step 3 extra). The search reads only `PropertyAccessExpression`, `BindingElement`, and `toFixed` calls on a number type (`r013-decimal-rounding.ts:74-108`). `isGlobalMath` accepts only a plain identifier (`:54-60`). [Pasti for the probe result]
  - `Math["round"](x)`: an element access. Not reported. Probe: 0.
  - `globalThis.Math.round(x)`: the receiver is not an identifier. Not reported. Probe: 0.
  - `(Math).round(x)`: the receiver is parenthesized. Not reported. Probe: 0.
  - `Number.prototype.toFixed.call(x, 2)`: the callee is `.call`. Not reported. Probe: 0.
  - `v.toFixed(2)` with `v: any`: the receiver type is not a number. Not reported. Probe: 0.
  - Baseline `Math.round(x)`: reported. Probe: 1.
  - Risk: a developer writes one of these forms in purchase money code. R013 reports nothing. BR5 says a reference to `Math.round` is an error. The code review must catch it.
  - Fixed in `c37f8d529`. A failing test came first for each form. The fix handles a literal element access, parentheses and `!`, `globalThis.Math`, `Number.prototype.toFixed` through `.call` and `.apply`, and an `any` receiver. `Decimal#toFixed` stays unreported (negative test).
  - Fixed in `c37f8d529`, handled by: unwrap (parentheses and `!`) for `(Math).round`; `globalThis.Math` for `globalThis.Math.round`; element access with a string literal for `Math["round"]`; `Number.prototype.toFixed` through `.call` and `.apply`; the `any` receiver for `toFixed`.
- AB3 (float arithmetic without a rounding call): no `Number(decimal) * rate` in the changed purchase files. The review row names the limit. [Likely]

## Checklist

| Section | Result |
|---|---|
| 0. Business rules | Each BR has a test or a review row (table above). |
| 1. Authorization (S01, S05) | N/A for this diff: no route, controller, or auth file changed. |
| 2. SQL (D04, D05, D09) | The changed statements are unchanged in text (`stock.service.ts:304-308`). Tagged templates only. No loop query added. No `take` changed. |
| 3. Input (H02, H03, S06) | Refine lines only. No field added. Bounds unchanged (Point c). |
| 4. Data exposure (H04, E04, S03) | Response keys unchanged (Point a). No new log or message text. |
| 5. Configuration (S04, S07, S08) | N/A: no `package.json`, `.env*`, or CORS change in the diff. `check:audit` is N/A (no dependency change). |
| 6. Jobs and integrations (J04, J06, C04) | N/A: no worker, queue, or outbound call in the diff. |
| 7. Organization scope (S09) | N/A: no boundary added. |
| 8. Fraud and integrity (S10 to S19, D12 to D14) | Stock list and summary are reads. No write path changed. Money: float helpers removed (T8), Decimal used. No migration. No `CHECK` change. No state transition changed, so no race test is needed here. |
| 9. Identity, outbound, cost, surface (S20 to S26) | N/A for S20, S21, S23, S24, S25, S26: no credential, outbound call, third-party response, debug route, or redirect in the diff. S22: no new query, no new `take`, no new transaction. |

## Coverage (owasp.md)

| Line | Result |
|---|---|
| Idempotency | N/A: no stock, money, or document POST changed. |
| Race conditions | N/A: no write path changed. |
| N+1 | Not found: no loop query added. |
| A01 Broken access control / API1, API5 | N/A: no route changed. |
| A02 Misconfiguration / API8 | Not found: no config, CORS, or header change. |
| A03 Supply chain | N/A: no dependency change. |
| A04 Cryptography | N/A: no crypto code in the diff. |
| A05 Injection / API10 | Not found: no SQL text changed. |
| A06 Insecure design / API6 | Not found for this diff. The detection gap is fixed in `c37f8d529` (a guard gap, not an exploit). |
| A07 Authentication / API2 | N/A: no auth change. |
| A08 Data integrity | Not found: money reads use Decimal; the float money helpers are removed. |
| A09 Logging | Not found: no log change. |
| A10 Exceptional conditions | Not found: no error path added. |
| API3 Object properties | Not found: response keys unchanged (H01). |
| API4 Resource consumption | Not found: no new query or list bound. |
| API7 SSRF | N/A: no outbound call. |
| API9 Inventory | N/A: no endpoint added or removed. |

## Abuse-case walk

No mutating endpoint changed. The schema refine changes reach mutating inputs (recipe, FG builder, anchor group, buffer, stock opname tolerance, PO lines, QC quantities). For those inputs, the walk is:

| Question | Answer |
|---|---|
| 1. Tampered price, amount, actor, status | N/A: no request field added. |
| 2. Repeat or parallel request | N/A: no write path changed. |
| 3. Low-privilege actor | N/A: no route change. |
| 4. Other scope | N/A: no route change. |
| 5. Negative, zero, or huge quantity | Bounds unchanged (Point c). Still 422 or 400 with no state change. |
| 6. Posted record | N/A: no write path changed. |
| 7. Formula or malicious file | N/A: no file or CSV path changed. |

## Commands run

| Command | Exit | Result |
|---|---|---|
| `bun run --cwd apps/api test src/test/forecast/ src/test/lib/` | 0 | 1945 pass, 0 fail, 7538 expect() calls, 133 files |
| `git diff --stat origin/main -- apps/api/src/test/forecast` | 0 | empty |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | 0 | conventions 0 error, 0 warn; arch 62 pass, 0 fail; tsc exit 0 |
| `bun run --cwd apps/api test src/test/conventions/ src/test/inventory/rm/stock/ src/test/purchase/po/po.rounding.test.ts` | 0 | 133 pass, 0 fail (extra) |
| Probe of R013 (scratch script) | 0 | F1 (extra) |
| `bun run --cwd apps/api test src/test/conventions/r013.test.ts` (RED, before the fix) | 1 | 16 pass, 5 fail (F1 tests) |
| `bun run --cwd apps/api test src/test/conventions/r013.test.ts` (GREEN, after the fix) | 0 | 21 pass, 0 fail |
| `bun /tmp/rounding-primitives-guard/probe-r013.ts` (after the fix) | 0 | every form reports 1 |
| `bun run --cwd apps/api check:conventions --rule R013` | 0 | 0 error, 0 warn |
| `bun run --cwd apps/api check:conventions` | 0 | 0 error, 0 warn |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | 0 | arch 62 pass, 0 fail; tsc exit 0 |

`bun run check:security` was not run. The orchestrator runs it at O7.
