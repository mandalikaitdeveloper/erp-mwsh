# Forecast FG → Recipes → RM calculation review

Date: 2026-10-06. Scope: source review and pure calculation tests; no business formula changed.
Legacy reference: `/Users/mikaeladityan/Documents/DEVELOPMENT/mandalika`.

Follow-up: user approved correction at 21:09. The P1 allocation defect below is
now repaired; this section preserves the original audit evidence. See
[fix verification](2026-10-06-forecast-allocation-fix-verification.md).

## Confirmed finding — P1: FG opening stock is allocated differently from BOM and Legacy

`apps/api/src/modules/application/forecast/internal/forecast.stock-allocation.utils.ts:33-40`
subtracts first-month demand from opening stock, then allocates the remainder starting at the first month again. When opening stock covers the first month, this overstates operational demand. Its comment claims Legacy parity, but the referenced Legacy checkout now allocates the full opening stock once, chronologically (`api/src/module/application/forecast/forecast.service.ts:603`).

For gross demand `[100, 100]`:

| Opening FG stock | Current FG monthly result | BOM / current Legacy result |
| --- | --- | --- |
| 0 | 100, 100 | 100, 100 |
| 50 | 50, 100 | 50, 100 |
| 100 | 100, 100 | 0, 100 |
| 150 | 50, 100 | 0, 50 |
| 200 | 0, 100 | 0, 0 |

At stock 150, FG reports first-month Need Produce = 0 but first-month operational forecast = 50. BOM uses `allocateBomForecast` and correctly yields `[0, 50]`; FG-active RM consumes this BOM projection. Thus the pages disagree even with identical gross inputs and stock.

Related effects from the same root cause:

- Stock coverage uses surplus rather than full opening stock (`forecast.stock-allocation.utils.ts:43-49`), understating coverage.
- PERCENTAGE Safety uses the faulty allocation (`forecast.percentage.engine.ts:209-242`). For two gross months of 100, stock 150, two-month Safety window and 10%, current Safety is 7.5; chronological allocation gives 2.5.
- Existing stock-allocation tests encode the old behavior. Passing tests do not establish parity with the current Legacy checkout.

Recommended repair: share one chronological allocation primitive, keep BOM's explicit rounding at its conversion boundary, and derive first-month Need Produce and coverage from the same allocation. Update regression expectations and the superseded stock-allocation design. Preserve gross persistence, frozen-period constraints and independent RM engine behavior.

The BOM spec's superseding correction dated 2026-10-06 explicitly deferred this cross-module allocation discrepancy for separate audit. Do not revert BOM to match the defective FG helper.

## Confirmed parity difference — FG Safety lifecycle

Current FG PERCENTAGE Safety is stored at run time using a configured sliding window. The response mapper returns stored `safety_stock_quantity`, while operational forecast is projected against opening stock at read time.

Current Legacy GET recalculates Safety using average operational demand over the requested horizon and its Safety percentage (`forecast.service.ts:2294-2318`). Therefore changing stock or display horizon can produce different Safety behavior across systems.

This is a policy difference from the existing PERCENTAGE design, not a second proven arithmetic defect. Resolve whether Safety must remain a run snapshot or follow current displayed demand before changing it. BOM Safety deliberately uses actual sales instead; it must not be replaced merely to make the two Safety values equal.

## Calculation trace and retained behavior

| Stage | Current calculation / source | Assessment |
| --- | --- | --- |
| FG PERCENTAGE gross | Group pool, compounded monthly growth, EDAR split; Atomizer uses Main Bottle pool; Single uses own average | Traced; preserves current engine design |
| FG MODEL gross | Model result plus applicable MAE-based Safety/manual ratios | Traced; distinct engine from Legacy percentage calculation |
| FG operational demand | Gross less opening FG stock | Defective helper identified above |
| BOM operational FG input | Canonical gross, chronological FG stock allocation once, nearest-integer result | Matches current Legacy allocation |
| BOM RM conversion | Floor each line of rounded FG quantity × recipe quantity × optional size, then sum | Intentional Legacy grouped-list parity |
| BOM Safety | Round latest-three-month actual average × Safety percentage, then BOM conversion | Intentional; Others fallback 25% |
| Shared RM aggregation | Sum all eligible FG contributions before deducting RM stock and PO | Correct ordering |
| FG-active RM source | Shared BOM projection, including net FG needs | Does not depend on an independent RM forecast run |
| FG-inactive RM source | Existing independent RM forecast using issuance already exploded through BOM | Preserved |
| Effective monthly need | Manual override when present, otherwise source; zero override valid | Correct |
| Total Need | Sum effective months within row horizon | Correct |
| Two-month comparison | Sum first two selected-period months | Informational comparison; not extra demand |
| Net Stock | RM stock − effective Safety | Correct |
| Recommendation | max(0, Total Need + Safety − RM stock − Open PO) | Safety, stock and PO applied once |
| Open PO | Outstanding ordered/partially received quantity, net cancellations/receipts/missing/reversals | Current implementation retained as requested |
| Supplier grouping | Exactly one valid preferred supplier; fragrance → FFO, otherwise import/local | Matches approved supplier-priority rule |
| UI rounded quantities | Display rounding; underlying planning retains precision | Does not change purchase arithmetic |

Important intentional limitations:

- BOM accepts only active, nondeleted FG. Missing forecast/history becomes zero; size-based lines with missing size produce zero. These follow the superseding Legacy-parity specification.
- Per-line flooring can discard fractional component needs before aggregation. This is the approved Legacy rule, not floating-point error.
- BOM material `stock_gap` excludes Safety/Open PO and is not interchangeable with purchase recommendation.
- Open PO total is not delivery-date-phased against monthly demand. This is retained current behavior, not proof of on-time stock availability.
- MODEL Safety uplift and BOM actual-based Safety have different purposes/formulas. Their combined business policy was not changed by this audit.
- Legacy BOM list floors contributions while some detail paths round. Current shared projection intentionally follows the grouped-list rule.

## Verification and limits

Executed from `apps/api`:

```sh
ARCH_ONLY=1 NODE_ENV=test bun test \
  src/test/forecast/forecast.stock-allocation.test.ts \
  src/test/forecast/forecast.percentage.engine.test.ts \
  src/test/forecast/forecast.mapper.test.ts \
  src/test/forecast/recipe/recipe-bom.utils.test.ts \
  src/test/forecast/rm/rm-planning.utils.test.ts
```

Result: **65 passed, 0 failed, 215 assertions**. Direct calls to the actual helpers reproduced the allocation examples above.

No production database mutation, same-SKU live Legacy comparison, browser verification or full CI run. These results establish a reproducible pure-calculation defect, not exhaustive correctness of all runtime data paths.

Sidebar follow-up verification: navigation, permission and palette tests **42 passed**;
`apps/web` `bun run check` passed (conventions, 9 architecture tests, TypeScript);
`bun run build` passed. Browser verification remains excluded by user preference.

## Follow-up

- [x] Unify FG chronological stock allocation and correct coverage/regression tests.
- [ ] Decide FG Safety snapshot versus dynamic Legacy read semantics.
- [x] After repair, verify consistent FG/BOM/recommendation quantities with identical periods and stocks; existing shared-RM aggregation tests also pass.
- [x] Sidebar label follows active mode: FG active → `Rekomendasi`; inactive → `Forecast RM`.
