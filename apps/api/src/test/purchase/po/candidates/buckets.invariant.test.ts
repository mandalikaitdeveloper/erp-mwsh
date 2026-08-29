import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { listFragranceCandidates } from "../../../../modules/application/purchase/po/candidates/fragrance/fragrance.service.js";
import { listGeneralLocalCandidates } from "../../../../modules/application/purchase/po/candidates/general-local/general-local.service.js";
import { listGeneralImportCandidates } from "../../../../modules/application/purchase/po/candidates/general-import/general-import.service.js";

const prefix = "rm-inv-";
const actor = "inv@test.local";
const clean = async () => {
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: { slug: { startsWith: prefix } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: prefix } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: prefix } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: prefix } } });
};
beforeEach(async () => {
  await clean();
  for (const [key, isFragrance, source] of [["fragrance-local", true, "LOCAL"], ["fragrance-import", true, "IMPORT"], ["general-local", false, "LOCAL"], ["general-import", false, "IMPORT"]] as const) {
    const rm = await prisma.rawMaterial.create({ data: { id: `${prefix}${key}`, slug: `${prefix}${key}`, name: key, is_others: false, updated_by: actor } });
    const supplier = await prisma.supplier.create({ data: { code: `INV-${key}`.slice(0, 15), slug: `${prefix}supplier-${key}`, name: key, source, currency: source === "IMPORT" ? "USD" : "IDR", is_fragrance: isFragrance, updated_by: actor } });
    await prisma.supplierMaterial.create({ data: { raw_material_id: rm.id, supplier_id: supplier.id, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: true } });
    await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month: 8, year: 2026, quantity: 1, status: "APPROVED", approved_by: actor, approved_at: new Date(), created_by: actor } });
  }
});
afterEach(clean);
describe("candidate bucket invariant", () => {
  test("three bucket rows equal legacy candidates for the same period", async () => {
    const period = { month: 8, year: 2026 };
    const [legacy, fragrance, local, imported] = await Promise.all([listCandidates(period), listFragranceCandidates(period), listGeneralLocalCandidates(period), listGeneralImportCandidates(period)]);
    const owned = (rows: { rm_slug: string }[]) => rows.filter((row) => row.rm_slug.startsWith(prefix)).map((row) => row.rm_slug).sort();
    const bucketSlugs = [...owned(fragrance), ...owned(local), ...owned(imported)];
    const legacySlugs = owned(legacy);
    expect(owned(fragrance)).toEqual([`${prefix}fragrance-import`, `${prefix}fragrance-local`].sort());
    expect(owned(local)).toEqual([`${prefix}general-local`]);
    expect(owned(imported)).toEqual([`${prefix}general-import`]);
    expect(bucketSlugs).toHaveLength(legacySlugs.length);
    expect(new Set(bucketSlugs).size).toBe(bucketSlugs.length);
    expect(bucketSlugs.sort()).toEqual(legacySlugs);
    expect(new Set(legacySlugs).size).toBe(legacySlugs.length);
  });
});
