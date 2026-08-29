import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { listGeneralLocalCandidates } from "../../../../../modules/application/purchase/po/candidates/general-local/general-local.service.js";

const prefix = "rm-general-local-svc-";
const actor = "general-local-candidates@test.local";
const clean = async () => {
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: { slug: { startsWith: prefix } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: prefix } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: prefix } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: prefix } } });
};
beforeEach(async () => {
  await clean();
  const rm = await prisma.rawMaterial.create({ data: { id: `${prefix}rm`, slug: `${prefix}rm`, name: "Local RM", is_others: false, updated_by: actor } });
  const supplier = await prisma.supplier.create({ data: { code: "GLO-SVC", slug: `${prefix}supplier`, name: "Local Supplier", source: "LOCAL", currency: "IDR", is_fragrance: false, updated_by: actor } });
  await prisma.supplierMaterial.create({ data: { raw_material_id: rm.id, supplier_id: supplier.id, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: true } });
  await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month: 8, year: 2026, quantity: 5, status: "APPROVED", approved_by: actor, approved_at: new Date(), created_by: actor } });
});
afterEach(clean);
describe("general local candidates service", () => {
  test("includes non-fragrance local suppliers", async () => {
    const rows = await listGeneralLocalCandidates({ month: 8, year: 2026 });
    expect(rows).toContainEqual(expect.objectContaining({ rm_slug: `${prefix}rm`, source: "LOCAL" }));
  });

  test("excludes fragrance, import, and another period", async () => {
    const cases = [["fragrance", true, "LOCAL", 8, 2026], ["import", false, "IMPORT", 8, 2026], ["wrong-period", false, "LOCAL", 9, 2026]] as const;
    for (const [key, isFragrance, source, month, year] of cases) {
      const rm = await prisma.rawMaterial.create({ data: { id: `${prefix}${key}`, slug: `${prefix}${key}`, name: key, is_others: false, updated_by: actor } });
      const supplier = await prisma.supplier.create({ data: { code: `GLO-${key}`.slice(0, 15), slug: `${prefix}${key}-supplier`, name: key, source, currency: source === "IMPORT" ? "USD" : "IDR", is_fragrance: isFragrance, updated_by: actor } });
      await prisma.supplierMaterial.create({ data: { raw_material_id: rm.id, supplier_id: supplier.id, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: true } });
      await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month, year, quantity: 1, status: "APPROVED", approved_by: actor, approved_at: new Date(), created_by: actor } });
    }
    const rows = await listGeneralLocalCandidates({ month: 8, year: 2026 });
    expect(rows.map((row) => row.rm_slug)).toEqual([`${prefix}rm`]);
  });
});
