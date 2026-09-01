import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { listFragranceCandidates } from "../../../../../modules/application/purchase/po/candidates/fragrance/fragrance.service.js";

const prefix = "rm-fragrance-svc-";
const actor = "fragrance-candidates@test.local";
const clean = async () => {
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: { slug: { startsWith: prefix } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: prefix } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: prefix } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: prefix } } });
};

beforeEach(async () => {
  await clean();
  const rm = await prisma.rawMaterial.create({ data: { id: `${prefix}rm`, slug: `${prefix}rm`, name: "Fragrance RM", is_others: false, updated_by: actor } });
  const supplier = await prisma.supplier.create({ data: { code: "FRG-SVC", slug: `${prefix}supplier`, name: "Imported Fragrance", source: "IMPORT", currency: "USD", is_fragrance: true, updated_by: actor } });
  await prisma.supplierMaterial.create({ data: { raw_material_id: rm.id, supplier_id: supplier.id, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: true } });
  await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month: 8, year: 2026, quantity: 5, status: "APPROVED", approved_by: actor, approved_at: new Date(), created_by: actor } });
});
afterEach(clean);

describe("fragrance candidates service", () => {
  test("includes fragrance suppliers regardless of source", async () => {
    const rows = await listFragranceCandidates({ month: 8, year: 2026 });
    expect(rows).toContainEqual(expect.objectContaining({ rm_slug: `${prefix}rm`, source: "IMPORT" }));
  });

  test("excludes non-fragrance suppliers and work orders from another period", async () => {
    const cases = [
      ["non-fragrance", false, "LOCAL", 8, 2026],
      ["wrong-period", true, "LOCAL", 7, 2026],
    ] as const;
    for (const [key, isFragrance, source, month, year] of cases) {
      const rm = await prisma.rawMaterial.create({ data: { id: `${prefix}${key}`, slug: `${prefix}${key}`, name: key, is_others: false, updated_by: actor } });
      const supplier = await prisma.supplier.create({ data: { code: `FRG-${key}`.slice(0, 15), slug: `${prefix}${key}-supplier`, name: key, source, currency: "IDR", is_fragrance: isFragrance, updated_by: actor } });
      await prisma.supplierMaterial.create({ data: { raw_material_id: rm.id, supplier_id: supplier.id, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: true } });
      await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month, year, quantity: 1, status: "APPROVED", approved_by: actor, approved_at: new Date(), created_by: actor } });
    }
    const rows = await listFragranceCandidates({ month: 8, year: 2026 });
    expect(rows.map((row) => row.rm_slug)).toEqual([`${prefix}rm`]);
  });
});
