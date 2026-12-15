import { describe, expect, it } from "vitest";
import { qcItemIdentity } from "@/features/qc/components/qc-item-identity";

// N12 transition guard (S4-2b): a QC row carries the item identity (BR29) and, on an old row, the deprecated `rm`.
describe("qcItemIdentity", () => {
  it("reads the deprecated rm of an old row as before", () => {
    const row = { rm: { slug: "rm-1", code: "RM01", name: "Alkohol", uom: "KG" }, item: { id: "i", sku: "SKU-1", name: "Lain", type: "RM" }, unit: { id: 1, name: "DRUM" } };

    expect(qcItemIdentity(row)).toEqual({ name: "Alkohol", code: "RM01", uom: "KG" });
  });

  it("keeps a null code and a null uom of the old rm", () => {
    expect(qcItemIdentity({ rm: { slug: "rm-1", code: null, name: "Alkohol", uom: null } })).toEqual({ name: "Alkohol", code: null, uom: null });
  });

  it("reads the SKU, the name, and the line unit of an item row that has no rm", () => {
    const row = { item: { id: "i", sku: "SHR-10", name: "Shrink 10", type: "RM" }, unit: { id: 12, name: "ROLL" } };

    expect(qcItemIdentity(row)).toEqual({ name: "Shrink 10", code: "SHR-10", uom: "ROLL" });
  });

  it("answers an empty name and no code or unit for a row without any identity", () => {
    expect(qcItemIdentity({})).toEqual({ name: "", code: null, uom: null });
  });
});
