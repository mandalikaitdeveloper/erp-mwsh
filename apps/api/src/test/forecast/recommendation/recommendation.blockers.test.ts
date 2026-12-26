import { describe, expect, test } from "bun:test";
import { itemRowCauseOf } from "../../../modules/application/forecast/recommendation/recommendation.blockers.shared.js";

// T27 (be-core): the item row cause of SUPPLIER_MISSING (BR5, AC5). The partial unique index
// `item_suppliers_one_preferred_per_item` allows one preferred row per item, so a row of data never holds two active
// preferred suppliers. The rule still names that case (api.md → RECOMMENDATION_ITEM_ROW_CAUSE), and this pure test is the
// only place that can reach it.
describe("itemRowCauseOf: the count of active preferred suppliers decides the cause", () => {
  test("Given no active preferred supplier, then the cause is NO_PREFERRED_SUPPLIER", () => {
    expect(itemRowCauseOf(0)).toBe("NO_PREFERRED_SUPPLIER");
  });

  test("Given two active preferred suppliers, then the cause is MULTIPLE_PREFERRED_SUPPLIERS", () => {
    expect(itemRowCauseOf(2)).toBe("MULTIPLE_PREFERRED_SUPPLIERS");
    expect(itemRowCauseOf(3)).toBe("MULTIPLE_PREFERRED_SUPPLIERS");
  });

  test("Given exactly one active preferred supplier, then the item has no cause", () => {
    expect(itemRowCauseOf(1)).toBeNull();
  });
});
