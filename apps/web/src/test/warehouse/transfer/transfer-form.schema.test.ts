import { describe, expect, it } from "vitest";
import { toTransferRequest, TransferFormSchema, transferFormSchemaForRoute, transferRouteMessage, TRANSFER_ROUTE_NONE_MESSAGE, TRANSFER_ROUTE_REVERSE_MESSAGE } from "@/features/warehouse/transfer/transfer-form.schema";

const valid = { entity_type: "FG" as const, source_warehouse_slug: "gudang-a", destination_warehouse_slug: "gudang-b", items: [{ item_id: "00000000-0000-4000-8000-000000000001", stock_condition: "GOOD" as const, qty: 3 }] };

describe("TransferFormSchema", () => {
  it("requires an explicit entity type", () => {
    expect(TransferFormSchema.safeParse({ ...valid, entity_type: undefined }).success).toBe(false);
  });
  it("converts valid form body and preserves item quantities", () => {
    expect(TransferFormSchema.parse(valid)).toMatchObject({ entity_type: "FG", items: valid.items });
  });
  it("reports same warehouse and fractional Finish Good errors at exact paths", () => {
    const sameWarehouse = TransferFormSchema.safeParse({ ...valid, destination_warehouse_slug: "gudang-a" });
    expect(sameWarehouse.success).toBe(false);
    if (!sameWarehouse.success) expect(sameWarehouse.error.issues).toContainEqual(expect.objectContaining({ path: ["destination_warehouse_slug"], message: "Gudang asal dan tujuan harus berbeda" }));
    const fractional = TransferFormSchema.safeParse({ ...valid, items: [{ ...valid.items[0], qty: 1.5 }] });
    expect(fractional.success).toBe(false);
    if (!fractional.success) expect(fractional.error.issues).toContainEqual(expect.objectContaining({ path: ["items", 0, "qty"], message: "Jumlah Finish Good harus bilangan bulat" }));
  });

  it("uses shared line rules, notes trimming, and typed request conversion", () => {
    const duplicate = TransferFormSchema.safeParse({ ...valid, items: [valid.items[0], valid.items[0]] });
    expect(duplicate.success).toBe(false);
    if (!duplicate.success) expect(duplicate.error.issues).toContainEqual(expect.objectContaining({ path: ["items", 1], message: "Baris tidak boleh duplikat" }));
    expect(TransferFormSchema.parse({ ...valid, notes: `  ${"n".repeat(501)}  ` }).notes).toHaveLength(501);
    expect(toTransferRequest({ ...valid, notes: "  catatan  " })).toMatchObject({ ...valid, notes: "catatan" });
  });

  it("rejects more than 100 lines, invalid stock condition, and out-of-range quantities", () => {
    const emptyItems = TransferFormSchema.safeParse({ ...valid, items: [] });
    expect(emptyItems.success).toBe(false);
    if (!emptyItems.success) expect(emptyItems.error.issues).toContainEqual(expect.objectContaining({ path: ["items"], message: "Minimal 1 baris" }));
    const tooMany = TransferFormSchema.safeParse({ ...valid, items: Array.from({ length: 101 }, (_, index) => ({ ...valid.items[0], item_id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}` })) });
    expect(tooMany.success).toBe(false);
    if (!tooMany.success) expect(tooMany.error.issues).toContainEqual(expect.objectContaining({ path: ["items"], message: "Maksimal 100 baris" }));
    const invalidCondition = TransferFormSchema.safeParse({ ...valid, items: [{ ...valid.items[0], stock_condition: "HOLD" }] });
    expect(invalidCondition.success).toBe(false);
    if (!invalidCondition.success) expect(invalidCondition.error.issues).toContainEqual(expect.objectContaining({ path: ["items", 0, "stock_condition"], message: "Kondisi ini tidak bisa ditransfer" }));
    const zero = TransferFormSchema.safeParse({ ...valid, items: [{ ...valid.items[0], qty: 0 }] });
    expect(zero.success).toBe(false);
    if (!zero.success) expect(zero.error.issues).toContainEqual(expect.objectContaining({ path: ["items", 0, "qty"], message: "Too small: expected number to be >=0.01" }));
  });

  it("accepts fractional RM quantities and rejects empty required slugs", () => {
    expect(TransferFormSchema.safeParse({ ...valid, entity_type: "RM", items: [{ ...valid.items[0], stock_condition: "GOOD", qty: 1.25 }] }).success).toBe(true);
    const emptyDestination = TransferFormSchema.safeParse({ ...valid, destination_warehouse_slug: "" });
    expect(emptyDestination.success).toBe(false);
    if (!emptyDestination.success) expect(emptyDestination.error.issues).toContainEqual(expect.objectContaining({ path: ["destination_warehouse_slug"], message: "Pilih gudang tujuan" }));
    const emptySlug = TransferFormSchema.safeParse({ ...valid, source_warehouse_slug: " " });
    expect(emptySlug.success).toBe(false);
    if (!emptySlug.success) expect(emptySlug.error.issues).toContainEqual(expect.objectContaining({ path: ["source_warehouse_slug"], message: "Pilih gudang asal" }));
  });

  it("accepts 2000-character trimmed notes and rejects notes above shared limit", () => {
    const maximum = TransferFormSchema.safeParse({ ...valid, notes: ` ${"n".repeat(2000)} ` });
    expect(maximum.success).toBe(true);
    const tooLong = TransferFormSchema.safeParse({ ...valid, notes: "n".repeat(2001) });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) expect(tooLong.error.issues).toContainEqual(expect.objectContaining({ path: ["notes"], message: "Catatan maksimal 2.000 karakter" }));
  });

  it("refuses a Good line only for a destination on the REVERSE route (BR71)", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    const mixed = { ...valid, items: [{ item_id: id, stock_condition: "REJECT" as const, qty: 1 }, { item_id: id, stock_condition: "GOOD" as const, qty: 1 }] };
    const reverse = transferFormSchemaForRoute("REVERSE").safeParse(mixed);
    expect(reverse.success).toBe(false);
    if (!reverse.success) expect(reverse.error.issues).toEqual([expect.objectContaining({ path: ["destination_warehouse_slug"], message: "Gudang tujuan tidak dipasok dari gudang asal" })]);
    expect(transferFormSchemaForRoute("REVERSE").safeParse({ ...valid, items: [mixed.items[0]] }).success).toBe(true);
    expect(transferFormSchemaForRoute("SUPPLY").safeParse(mixed).success).toBe(true);
    expect(transferFormSchemaForRoute(undefined).safeParse(mixed).success).toBe(true);
  });

  it("picks the BR71 route message by the lines: a Good line present or REJECT and RETURN only", () => {
    expect(transferRouteMessage([{ stock_condition: "REJECT" }, {}])).toBe(TRANSFER_ROUTE_REVERSE_MESSAGE);
    expect(transferRouteMessage([{ stock_condition: "REJECT" }, { stock_condition: "RETURN" }])).toBe(TRANSFER_ROUTE_NONE_MESSAGE);
    expect(TRANSFER_ROUTE_NONE_MESSAGE).toBe("Gudang tujuan tidak memiliki rute pasokan dengan gudang asal");
  });
});

describe("TransferFormSchema with an outlet destination (BR77, AC148)", () => {
  const outlet = { ...valid, destination_warehouse_slug: "otl-tp", destination_outlet_slug: "otl-tp" };

  it("sends destination_outlet_slug and drops destination_warehouse_slug", () => {
    const request = toTransferRequest(outlet);
    expect(request).toMatchObject({ entity_type: "FG", source_warehouse_slug: "gudang-a", destination_outlet_slug: "otl-tp", items: valid.items });
    expect(request).not.toHaveProperty("destination_warehouse_slug");
  });

  it("keeps a Gudang destination as destination_warehouse_slug without an outlet key", () => {
    const request = toTransferRequest(valid);
    expect(request).toMatchObject({ destination_warehouse_slug: "gudang-b" });
    expect(request).not.toHaveProperty("destination_outlet_slug");
  });

  it("refuses a Reject or Return line to an outlet with the form message on the lines (AC148)", () => {
    for (const stock_condition of ["REJECT", "RETURN"] as const) {
      const result = TransferFormSchema.safeParse({ ...outlet, items: [{ ...valid.items[0], stock_condition }] });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({ path: ["items"], message: "Kondisi ini tidak bisa ditransfer ke atau dari outlet" }));
    }
  });

  it("refuses an outlet destination on an RM document", () => {
    const result = TransferFormSchema.safeParse({ ...outlet, entity_type: "RM" });
    expect(result.success).toBe(false);
  });
});
