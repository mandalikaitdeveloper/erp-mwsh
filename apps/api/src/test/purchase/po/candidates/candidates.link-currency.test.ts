import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { addToDraft, listCandidates, listSuppliers } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";

const prefix = "rm-cand-cur-";
const actorEmail = "candidates-currency@test.local";
const systemActor: RequestUser = { id: `${prefix}actor`, role: "staff", perms: [], email: actorEmail, is_system: true };
const SUPPLIER_SLUG = `${prefix}supplier`;
const USD_RM = `${prefix}usd`;
const IDR_RM = `${prefix}idr`;

const clean = async (): Promise<void> => {
  await prisma.purchaseCandidateDraftRequest.deleteMany({ where: { po: { supplier: { slug: SUPPLIER_SLUG } } } });
  await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier: { slug: SUPPLIER_SLUG } } } });
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { rm: { slug: { startsWith: prefix } } } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { rm: { slug: { startsWith: prefix } } } });
  await prisma.purchaseOrder.deleteMany({ where: { supplier: { slug: SUPPLIER_SLUG } } });
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: { slug: { startsWith: prefix } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: prefix } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: prefix } } });
  await prisma.supplier.deleteMany({ where: { slug: SUPPLIER_SLUG } });
};

afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
  await clean();
  // An IDR supplier quotes one RM in USD and another in IDR.
  const supplier = await prisma.supplier.create({
    data: { code: "CCUR-SUP", slug: SUPPLIER_SLUG, name: "Candidate Currency Supplier", source: "LOCAL", currency: "IDR", updated_by: actorEmail },
  });
  for (const [slug, currency, price] of [[USD_RM, "USD", 12.5], [IDR_RM, "IDR", 185000]] as const) {
    const rm = await prisma.rawMaterial.create({ data: { id: slug, slug, name: slug, is_others: false, updated_by: actorEmail } });
    await prisma.supplierMaterial.create({ data: { raw_material_id: rm.id, supplier_id: supplier.id, unit_price: price, currency, min_buy: 1, lead_time: 1, is_preferred: true } });
    const wo = await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month: 8, year: 2026, quantity: 10, status: "APPROVED", approved_by: actorEmail, approved_at: new Date(), created_by: actorEmail } });
    await releaseUnitsOf([wo.id]);
  }
});
afterEach(clean);

const draftAction = async (rmSlug: string, currency: "IDR" | "USD") => {
  const workOrder = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { rm_id_month_year: { rm_id: rmSlug, month: 8, year: 2026 } } });
  const base = { supplier_slug: SUPPLIER_SLUG, qty: 1, unit_price: 1, work_order_id: workOrder.id, expected_work_order_version: workOrder.version, month: 8, year: 2026, idempotency_key: randomUUID() };
  return currency === "IDR" ? { ...base, currency } : { ...base, currency, exchange_rate: 16000, exchange_rate_date: new Date() };
};
const drafts = () => prisma.purchaseOrder.findMany({
  where: { supplier: { slug: SUPPLIER_SLUG }, status: "DRAFT" },
  select: { slug: true, currency: true, items: { select: { rm_id: true } } },
  orderBy: { currency: "asc" },
});

describe("BR8: Add To PO picks the draft by link currency", () => {
  test("AC10, AB4: an IDR RM and a USD RM of one supplier go to two drafts, and the IDR draft stays IDR only", async () => {
    await addToDraft("LOCAL", IDR_RM, await draftAction(IDR_RM, "IDR"), systemActor, actorEmail);
    await addToDraft("LOCAL", USD_RM, await draftAction(USD_RM, "USD"), systemActor, actorEmail);

    const rows = await drafts();
    expect(rows.map((row) => [row.currency, row.items.map((item) => item.rm_id)])).toEqual([["IDR", [IDR_RM]], ["USD", [USD_RM]]]);
  });

  test("AC10a: the supplier compare shows the USD draft as merge_draft and Add To PO merges into it", async () => {
    const { data: created } = await addToDraft("LOCAL", USD_RM, await draftAction(USD_RM, "USD"), systemActor, actorEmail);

    const compare = await listSuppliers("LOCAL", USD_RM, systemActor);
    const row = compare.suppliers.find((supplier) => supplier.supplier_slug === SUPPLIER_SLUG);
    expect([row?.currency, row?.merge_draft?.slug]).toEqual(["USD", created.slug]);

    const { data: merged } = await addToDraft("LOCAL", USD_RM, await draftAction(USD_RM, "USD"), systemActor, actorEmail);
    expect(merged.slug).toBe(created.slug);
    expect((await drafts()).map((draft) => draft.slug)).toEqual([created.slug]);
  });

  test("a request in a currency other than the link currency is refused as stale and writes nothing", async () => {
    await expect(addToDraft("LOCAL", USD_RM, await draftAction(USD_RM, "IDR"), systemActor, actorEmail))
      .rejects.toMatchObject({ statusCode: 409 });

    expect(await drafts()).toEqual([]);
  });
});

describe("AC11: the candidate bucket uses the link currency", () => {
  test("a USD link of an IDR supplier shows USD in the LOCAL bucket", async () => {
    const rows = await listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor);

    const byRm = Object.fromEntries(rows.filter((row) => row.rm_slug.startsWith(prefix)).map((row) => [row.rm_slug, row.currency]));
    expect(byRm).toEqual({ [USD_RM]: "USD", [IDR_RM]: "IDR" });
  });
});
