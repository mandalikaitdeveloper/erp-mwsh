import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { findMergeDrafts, listSuppliersForItemWithClient } from "../../../../modules/application/purchase/po/suppliers/suppliers.service.js";
import { cleanupRecommendationStages, setRecommendationStage } from "../../../fixtures/recommendation-units.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";

// T40 (be-approve): the target search for adding a WO to a Draft PO never offers a Draft PO that holds a Recommendation allocation (README BR28; api.md →
// Changed behavior; flow.md → Mixing the two flows). The supplier comparison and the legacy "add to Draft PO" action both read `findMergeDrafts`.
const SLUG_PREFIX = "rm-sup-rec-";
const ACTOR = "suppliers-rec@test.local";
const YEAR = 2091;
const fixture = poItemFixture(SLUG_PREFIX);

let item: PoItemRef;
let supplierId = 0;
let supplierSlug = "";

const cleanup = async (): Promise<void> => {
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { slug: { startsWith: SLUG_PREFIX } } } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: SLUG_PREFIX } } } });
  await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await cleanupRecommendationStages();
  await prisma.itemSupplier.deleteMany({ where: { supplier: { slug: { startsWith: SLUG_PREFIX } } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await fixture.cleanup();
};

beforeEach(async () => {
  await cleanup();
  item = await fixture.createItem(`${SLUG_PREFIX}001`);
  supplierSlug = `${SLUG_PREFIX}supplier`;
  const supplier = await prisma.supplier.create({ data: { code: "REC-SVC-A", slug: supplierSlug, name: "Recommendation Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
  supplierId = supplier.id;
  await prisma.itemSupplier.create({ data: { supplier_id: supplier.id, currency: "IDR", item_id: item.id, unit_price: 1000, is_preferred: true } });
});
afterEach(cleanup);

/** A Draft PO of the supplier with one line of the item, dated in January of `YEAR`; `createdAt` fixes the "newest draft" ranking. */
async function draftPo(name: string, createdAt: Date, recommendation: boolean) {
  const po = await prisma.purchaseOrder.create({
    data: {
      slug: `${SLUG_PREFIX}${name}`, supplier_id: supplierId, source: "FORECAST_WORK_ORDER", status: "DRAFT", currency: "IDR", exchange_rate: 1, po_date: new Date(Date.UTC(YEAR, 0, 15)),
      total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1, created_by: ACTOR, updated_by: ACTOR, created_at: createdAt,
    },
  });
  const line = await prisma.purchaseOrderItem.create({
    data: {
      slug: `${SLUG_PREFIX}${name}-line`, po_id: po.id, item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
      rm_code_snapshot: item.sku, rm_name_snapshot: "RM", ordered_qty: 1, unit_price: 1,
    },
  });
  if (recommendation) {
    // The APPROVER row and the allocation of the approve (BR11, BR12): the stage fixture writes the row, the pair columns link the allocation.
    const workOrder = await prisma.rMWorkOrder.create({
      data: { item_id: item.id, item_type: "RM", month: 1, year: YEAR, source: "DISCONTINUE", quantity: 1, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    const { approver } = await setRecommendationStage(discontinueUnit(1, YEAR), "APPROVED");
    await prisma.pOWorkOrderAllocation.create({
      data: { work_order_id: workOrder.id, po_item_id: line.id, allocated_qty: 1, created_by: ACTOR, recommendation_sign_off_id: approver!.id, work_order_priority: "NON_PRIORITY" },
    });
  }
  return po;
}

const TARGET = [{ supplier_slug: `${SLUG_PREFIX}supplier`, currency: "IDR" }];
const MONTH = new Date(Date.UTC(YEAR, 0, 10));

describe("findMergeDrafts and the supplier comparison skip a Recommendation draft (BR28, P3-R4-F7)", () => {
  test("P3-R4-F7: Given a newer Draft PO that holds a Recommendation line and an older ordinary draft of the same supplier, then the merge target is the ordinary draft and the comparison lists it", async () => {
    const ordinary = await draftPo("ordinary", new Date("2091-01-01T00:00:00Z"), false);
    await draftPo("recommendation", new Date("2091-01-02T00:00:00Z"), true);

    const targets = await findMergeDrafts(prisma, item.id, TARGET, MONTH);
    const comparison = await listSuppliersForItemWithClient(prisma, item.id);

    expect(targets.get(supplierSlug)?.slug).toBe(ordinary.slug);
    expect(comparison.suppliers.find((row) => row.supplier_slug === supplierSlug)?.merge_draft?.slug).toBe(ordinary.slug);
  });

  test("P3-R4-F7: Given a Draft PO that holds a Recommendation line and no other draft, then there is no merge target and the comparison shows none", async () => {
    await draftPo("recommendation", new Date("2091-01-02T00:00:00Z"), true);

    const targets = await findMergeDrafts(prisma, item.id, TARGET, MONTH);
    const comparison = await listSuppliersForItemWithClient(prisma, item.id);

    expect(targets.size).toBe(0);
    expect(comparison.suppliers.find((row) => row.supplier_slug === supplierSlug)?.merge_draft).toBeNull();
  });
});
