import { expect, it } from "vitest";
import { transferEndName } from "@/features/warehouse/transfer/transfer.labels";

const warehouse = { slug: "gfg-sby", name: "Pusat SBY" };

it("names a Warehouse end by its name alone", () => {
  expect(transferEndName({ kind: "WAREHOUSE", ...warehouse }, warehouse)).toBe("Pusat SBY");
});

it("adds the label (Outlet) after the name of an outlet end (BR77)", () => {
  expect(transferEndName({ kind: "OUTLET", slug: "otl-tp", name: "Outlet Tunjungan Plaza" }, warehouse)).toBe("Outlet Tunjungan Plaza (Outlet)");
});

it("falls back to the Warehouse reference when the response has no location end", () => {
  expect(transferEndName(undefined, warehouse)).toBe("Pusat SBY");
});
