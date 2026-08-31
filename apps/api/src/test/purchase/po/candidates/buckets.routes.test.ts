import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { z } from "zod";
import { ResponsePurchaseRmCandidateSchema } from "@erp/shared/purchase/po/candidates.schema";

const prefix = "rm-buckets-route-";
const actor = "candidate-buckets-route@test.local";
let fragranceToken = "";
let generalToken = "";
let emptyToken = "";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const BucketEnvelopeSchema = z.object({
  status: z.literal("success"),
  data: ResponsePurchaseRmCandidateSchema.array(),
});
const clean = async () => {
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: { slug: { startsWith: prefix } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: prefix } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: prefix } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: prefix } } });
};
beforeAll(async () => {
  fragranceToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:candidates:fragrance:read"], is_system: false, email: actor });
  generalToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:candidates:general:read"], is_system: false, email: actor });
  emptyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: actor });
});
beforeEach(async () => {
  await clean();
  for (const [key, isFragrance, source] of [["fragrance", true, "LOCAL"], ["local", false, "LOCAL"], ["import", false, "IMPORT"]] as const) {
    const rm = await prisma.rawMaterial.create({ data: { id: `${prefix}${key}`, slug: `${prefix}${key}`, name: key, is_others: false, updated_by: actor } });
    const supplier = await prisma.supplier.create({ data: { code: `BKT-${key}`, slug: `${prefix}supplier-${key}`, name: key, source, currency: source === "IMPORT" ? "USD" : "IDR", is_fragrance: isFragrance, updated_by: actor } });
    await prisma.supplierMaterial.create({ data: { raw_material_id: rm.id, supplier_id: supplier.id, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: true } });
    await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month: 8, year: 2026, quantity: 1, status: "APPROVED", approved_by: actor, approved_at: new Date(), created_by: actor } });
  }
});
afterEach(clean);

describe("candidate bucket permissions", () => {
  test("fragrance permission returns only fragrance rows", async () => {
    const response = await app.request("/api/app/purchase/po/candidates/fragrance?month=8&year=2026", { headers: auth(fragranceToken) });
    expect(response.status).toBe(200);
    expect(BucketEnvelopeSchema.parse(await response.json()).data.map((row) => row.rm_slug)).toEqual([`${prefix}fragrance`]);
  });

  test("general permission returns the local and import rows", async () => {
    const local = await app.request("/api/app/purchase/po/candidates/general/local?month=8&year=2026", { headers: auth(generalToken) });
    const imported = await app.request("/api/app/purchase/po/candidates/general/import?month=8&year=2026", { headers: auth(generalToken) });
    expect(local.status).toBe(200);
    expect(imported.status).toBe(200);
    const localBody = BucketEnvelopeSchema.parse(await local.json());
    const importedBody = BucketEnvelopeSchema.parse(await imported.json());
    expect(localBody.data.map((row) => row.rm_slug)).toEqual([`${prefix}local`]);
    expect(importedBody.data.map((row) => row.rm_slug)).toEqual([`${prefix}import`]);
  });
  for (const path of [
    "/api/app/purchase/po/candidates/fragrance",
    "/api/app/purchase/po/candidates/general/local",
    "/api/app/purchase/po/candidates/general/import",
  ]) {
    test(`${path}: returns 401 without a token`, async () => {
      expect((await app.request(path)).status).toBe(401);
    });
  }
  test("returns 403 for missing permission and for general access to fragrance", async () => {
    expect((await app.request("/api/app/purchase/po/candidates/fragrance", { headers: auth(emptyToken) })).status).toBe(403);
    expect((await app.request("/api/app/purchase/po/candidates/fragrance", { headers: auth(generalToken) })).status).toBe(403);
    expect((await app.request("/api/app/purchase/po/candidates/general/local", { headers: auth(fragranceToken) })).status).toBe(403);
  });
});
