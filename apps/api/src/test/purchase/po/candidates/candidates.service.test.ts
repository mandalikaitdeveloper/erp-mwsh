import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import {
  addToDraft,
  listCandidates,
  listSuppliers,
  mapCandidateAdvisoryLockError,
} from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../../types/index.js";

const prefix = "rm-candidates-svc-";
const actorEmail = "candidates-service@test.local";
const actorWith = (...perms: string[]): RequestUser => ({
  id: `${prefix}actor`, role: "staff", perms, email: actorEmail, is_system: false,
});
const systemActor: RequestUser = { ...actorWith(), is_system: true };

const clean = async (): Promise<void> => {
  await prisma.purchaseOrderItem.deleteMany({ where: { rm: { slug: { startsWith: prefix } } } });
  await prisma.purchaseOrder.deleteMany({ where: { supplier: { slug: { startsWith: prefix } } } });
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: { slug: { startsWith: prefix } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: prefix } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: prefix } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: prefix } } });
};

const createCandidate = async (
  key: string,
  isFragrance: boolean,
  source: "LOCAL" | "IMPORT",
  month = 8,
  year = 2026,
): Promise<void> => {
  const rm = await prisma.rawMaterial.create({
    data: { id: `${prefix}${key}`, slug: `${prefix}${key}`, name: key, is_others: false, updated_by: actorEmail },
  });
  const supplier = await prisma.supplier.create({
    data: {
      code: `CSV-${key}`.slice(0, 15), slug: `${prefix}supplier-${key}`, name: key,
      source, currency: source === "IMPORT" ? "USD" : "IDR", is_fragrance: isFragrance, updated_by: actorEmail,
    },
  });
  await prisma.supplierMaterial.create({
    data: { raw_material_id: rm.id, supplier_id: supplier.id, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: true },
  });
  await prisma.rMWorkOrder.create({
    data: { rm_id: rm.id, month, year, quantity: 1, status: "APPROVED", approved_by: actorEmail, approved_at: new Date(), created_by: actorEmail },
  });
};

beforeEach(async () => {
  await clean();
  await createCandidate("fragrance-local", true, "LOCAL");
  await createCandidate("fragrance-import", true, "IMPORT");
  await createCandidate("general-local", false, "LOCAL");
  await createCandidate("general-import", false, "IMPORT");
  await createCandidate("wrong-period", false, "LOCAL", 7, 2026);
});
afterEach(clean);

describe("purchase PO candidate service", () => {
  test("category buckets are mutually exclusive, complete, and period-scoped", async () => {
    const period = { month: 8, year: 2026 };
    const [fragrance, local, imported] = await Promise.all([
      listCandidates("FRAGRANCE", period, actorWith(PERMISSIONS.purchase.fragranceRead)),
      listCandidates("LOCAL", period, actorWith(PERMISSIONS.purchase.localRead)),
      listCandidates("IMPORT", period, actorWith(PERMISSIONS.purchase.importRead)),
    ]);
    const owned = (rows: Array<{ rm_slug: string }>) => rows.map((row) => row.rm_slug).filter((slug) => slug.startsWith(prefix)).sort();
    const bucketSlugs = [...owned(fragrance), ...owned(local), ...owned(imported)];

    expect(owned(fragrance)).toEqual([`${prefix}fragrance-import`, `${prefix}fragrance-local`].sort());
    expect(owned(local)).toEqual([`${prefix}general-local`]);
    expect(owned(imported)).toEqual([`${prefix}general-import`]);
    expect(bucketSlugs).toHaveLength(4);
    expect(new Set(bucketSlugs).size).toBe(bucketSlugs.length);
  });

  test("excludes an RM already present on an active PO regardless of PO period", async () => {
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: `${prefix}fragrance-import` } });
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${prefix}supplier-fragrance-import` } });
    await prisma.purchaseOrder.create({
      data: {
        slug: `${prefix}active-po`, supplier_id: supplier.id, source: "MANUAL", status: "DRAFT",
        currency: "USD", exchange_rate: 1, exchange_rate_date: new Date("2026-09-01"),
        po_date: new Date("2026-09-01"), total_amount: 1, total_amount_idr: 1,
        created_by: actorEmail, updated_by: actorEmail,
        items: { create: { slug: `${prefix}active-item`, rm_id: rm.id, rm_name_snapshot: rm.name, ordered_qty: 1, manual_qty: 1, unit_price: 1 } },
      },
    });

    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(rows.map((row) => row.rm_slug)).not.toContain(rm.slug);
  });

  test("listCandidates denies a non-system actor without the exact category read permission", async () => {
    await expect(listCandidates(
      "FRAGRANCE",
      { month: 8, year: 2026 },
      actorWith(PERMISSIONS.purchase.localRead),
    )).rejects.toMatchObject({
      statusCode: 403,
      message: `Permission required: ${PERMISSIONS.purchase.fragranceRead}`,
    });
  });

  test("listCandidates preserves the system bypass", async () => {
    const rows = await listCandidates("IMPORT", { month: 8, year: 2026 }, systemActor);
    expect(rows.map((row) => row.rm_slug)).toContain(`${prefix}general-import`);
  });

  test("listSuppliers denies a non-system actor without the exact category read permission", async () => {
    await expect(listSuppliers(
      "LOCAL",
      `${prefix}general-local`,
      actorWith(PERMISSIONS.purchase.importRead),
    )).rejects.toMatchObject({
      statusCode: 403,
      message: `Permission required: ${PERMISSIONS.purchase.localRead}`,
    });
  });

  test("listSuppliers preserves the system bypass", async () => {
    const result = await listSuppliers("LOCAL", `${prefix}general-local`, systemActor);
    expect(result.rm_slug).toBe(`${prefix}general-local`);
  });

  test("addToDraft checks exact category write permission before candidate data lookup", async () => {
    await expect(addToDraft(
      "FRAGRANCE",
      `${prefix}missing`,
      { supplier_slug: `${prefix}supplier-missing`, qty: 1, unit_price: 1, currency: "IDR" },
      actorWith(PERMISSIONS.purchase.localWrite),
      actorEmail,
    )).rejects.toMatchObject({
      statusCode: 403,
      message: `Permission required: ${PERMISSIONS.purchase.fragranceWrite}`,
    });
  });

  test("maps only an expired interactive transaction to a 409 lock conflict", () => {
    const expired = new Prisma.PrismaClientKnownRequestError(
      "Transaction API error: A query cannot be executed on an expired transaction.",
      { code: "P2028", clientVersion: Prisma.prismaVersion.client, meta: { operation: "query", timeout: 30_000, timeTaken: 30_001 } },
    );

    expect(() => mapCandidateAdvisoryLockError(expired)).toThrow(expect.objectContaining({
      statusCode: 409,
      code: "PURCHASE_PO_CANDIDATE_LOCK_TIMEOUT",
    }));
  });

  test("rethrows unrelated Prisma transaction errors unchanged", () => {
    const unrelated = new Prisma.PrismaClientKnownRequestError(
      "Transaction API error: Transaction already closed.",
      { code: "P2028", clientVersion: Prisma.prismaVersion.client },
    );

    expect(() => mapCandidateAdvisoryLockError(unrelated)).toThrow(unrelated);
  });
});
