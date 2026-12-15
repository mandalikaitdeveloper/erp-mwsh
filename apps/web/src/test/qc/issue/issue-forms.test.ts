import { describe, expect, test } from "vitest";
import { buildEventItems, buildIssueItems, canReleaseLine, issueGoodCapMessage, loanOverdue, releasableQty, releaseCapMessage } from "@/features/qc/issue/issue-forms";

describe("issueGoodCapMessage (AC43)", () => {
  test("accepts a quantity up to the remaining GOOD and names the line unit above it", () => {
    expect(issueGoodCapMessage(3, 3, "PCS")).toBeNull();
    expect(issueGoodCapMessage(3, null, "PCS")).toBeNull();
    expect(issueGoodCapMessage(3, 4, "PCS")).toBe("Jumlah melebihi sisa GOOD lot (3 PCS)");
    expect(issueGoodCapMessage(2.6, 2.7, null)).toBe("Jumlah melebihi sisa GOOD lot (2,6)");
  });
});

describe("buildIssueItems", () => {
  test("sends rows with a quantity and keeps the lot version and source condition", () => {
    const result = buildIssueItems([
      { lot_slug: "lot-1", expected_lot_version: 3, source_condition: "HOLD", qty: 2 },
      { lot_slug: "lot-2", expected_lot_version: 1, source_condition: "GOOD", qty: null },
      { lot_slug: "lot-1", expected_lot_version: 3, source_condition: "GOOD", qty: 1.5 },
    ]);
    expect(result.items).toEqual([
      { lot_slug: "lot-1", expected_lot_version: 3, source_condition: "HOLD", qty: 2 },
      { lot_slug: "lot-1", expected_lot_version: 3, source_condition: "GOOD", qty: 1.5 },
    ]);
    expect(result.wireRows).toEqual([0, 2]);
  });
});

describe("buildEventItems", () => {
  test("return or settlement rows with a quantity become event_items", () => {
    const result = buildEventItems([
      { issue_item_slug: "item-1", expected_lot_version: 4, qty: null },
      { issue_item_slug: "item-2", expected_lot_version: 2, qty: 3 },
    ]);
    expect(result.items).toEqual([{ issue_item_slug: "item-2", expected_lot_version: 2, qty: 3 }]);
    expect(result.wireRows).toEqual([1]);
  });
});

describe("release helpers (BR48, AC62)", () => {
  test("releasableQty is returned minus released, rounded to 2 decimals, never below 0", () => {
    expect(releasableQty({ returned_qty: 0.6, released_qty: 0.2 })).toBe(0.4);
    expect(releasableQty({ returned_qty: 0.3, released_qty: 0.1 })).toBe(0.2);
    expect(releasableQty({ returned_qty: 0.6 })).toBe(0.6);
    expect(releasableQty({ returned_qty: 0.6, released_qty: 0.6 })).toBe(0);
  });

  test("canReleaseLine needs a LOAN, a live issue, and a quantity left to release", () => {
    const line = { returned_qty: 0.6, released_qty: 0.2 };
    expect(canReleaseLine({ type: "LOAN", status: "POSTED" }, line)).toBe(true);
    expect(canReleaseLine({ type: "CONSUMPTION", status: "POSTED" }, line)).toBe(false);
    expect(canReleaseLine({ type: "LOAN", status: "REVERSED" }, line)).toBe(false);
    expect(canReleaseLine({ type: "LOAN", status: "POSTED" }, { returned_qty: 0.6, released_qty: 0.6 })).toBe(false);
  });

  test("releaseCapMessage names the maximum and the line unit above it", () => {
    expect(releaseCapMessage(0.4, 0.4, "ROLL")).toBeNull();
    expect(releaseCapMessage(0.4, null, "ROLL")).toBeNull();
    expect(releaseCapMessage(0.4, 0.5, "ROLL")).toBe("Jumlah melebihi sisa yang dapat dilepas (0,4 ROLL)");
  });
});

describe("loanOverdue", () => {
  test("a loan with outstanding quantity after its due date is overdue; it is never settled automatically", () => {
    expect(loanOverdue({ type: "LOAN", due_date: "2026-10-18", outstanding_qty: 2 }, "2026-10-19")).toBe(true);
    expect(loanOverdue({ type: "LOAN", due_date: "2026-10-19", outstanding_qty: 2 }, "2026-10-19")).toBe(false);
    expect(loanOverdue({ type: "LOAN", due_date: "2026-10-18", outstanding_qty: 0 }, "2026-10-19")).toBe(false);
    expect(loanOverdue({ type: "LOAN", due_date: null, outstanding_qty: 2 }, "2026-10-19")).toBe(false);
    expect(loanOverdue({ type: "CONSUMPTION", due_date: "2026-10-18", outstanding_qty: 2 }, "2026-10-19")).toBe(false);
  });
});
