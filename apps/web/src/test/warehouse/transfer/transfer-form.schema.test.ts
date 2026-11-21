import { describe, expect, it } from "vitest";
import { TransferFormSchema } from "@/features/warehouse/transfer/transfer-form.schema";

const valid = { entity_type: "FG" as const, source_warehouse_slug: "gudang-a", destination_warehouse_slug: "gudang-b", items: [{ item_slug: "item-a", stock_condition: "GOOD" as const, qty: 3 }] };

describe("TransferFormSchema", () => {
  it("converts valid form body and preserves item quantities", () => {
    expect(TransferFormSchema.parse(valid)).toMatchObject({ entity_type: "FG", items: valid.items });
  });
  it("rejects same warehouse, missing lines, and fractional FG quantity", () => {
    expect(TransferFormSchema.safeParse({ ...valid, destination_warehouse_slug: "gudang-a" }).success).toBe(false);
    expect(TransferFormSchema.safeParse({ ...valid, items: [] }).success).toBe(false);
    expect(TransferFormSchema.safeParse({ ...valid, items: [{ ...valid.items[0], qty: 1.5 }] }).success).toBe(false);
  });
});
