import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { round2 } from "../../lib/money.js";
import { round2 as purchaseRound2 } from "../../modules/application/purchase/internal/purchase-order.shared.js";

// N5: `src/lib/money.ts` holds a copy of the `round2` of the purchase module until T39 turns the purchase copy into a re-export.
// Until then this table proves that both copies give the same value.
const VALUES = [
  "0", "0.004", "0.005", "0.0049999", "0.015", "1.005", "1.0050", "2.675", "-0.005", "-1.005", "-0.004",
  "12.345", "99999999.995", "9007199254740.995", "0.0035", "1234567.89", "10", "0.10",
] as const;

describe("round2 of src/lib/money.ts", () => {
  test.each(VALUES)("gives the value of the purchase round2 for %s", (text) => {
    const value = new Prisma.Decimal(text);

    expect(round2(value).toString()).toBe(purchaseRound2(value).toString());
  });

  test("rounds half up to 2 decimals (the .005 case goes up)", () => {
    expect(round2(new Prisma.Decimal("0.005")).toString()).toBe("0.01");
    expect(round2(new Prisma.Decimal("1.005")).toString()).toBe("1.01");
    expect(round2(new Prisma.Decimal("0.0049999")).toString()).toBe("0");
  });
});
