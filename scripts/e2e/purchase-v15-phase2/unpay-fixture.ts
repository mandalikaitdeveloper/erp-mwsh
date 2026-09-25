import prisma from "../../../apps/api/src/config/prisma.js";
import * as poService from "../../../apps/api/src/modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../apps/api/src/types/index.js";

export const FIXTURE_SLUG = "uit-phase2-unpay-live";
const EMAIL = "mikaeladityan.99@gmail.com";
const actor: RequestUser = { id: "uit-phase2-live", role: "developer", perms: [], email: EMAIL, is_system: true };

async function cleanup() {
  const pos = await prisma.purchaseOrder.findMany({ where: { notes: "UIT Phase 2 live headed fixture" }, select: { id: true } });
  for (const po of pos) {
    await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: po.id } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: po.id } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: po.id } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: po.id } });
    await prisma.purchaseOrder.delete({ where: { id: po.id } });
  }
}

async function setup() {
  await cleanup();
  const draft = await poService.createDraft({
    supplier_slug: "sup-001",
    destination_warehouse_slug: "wh-depok",
    po_date: new Date("2026-09-24T00:00:00.000Z"),
    notes: "UIT Phase 2 live headed fixture",
    items: [{ rm_slug: "hedione", ordered_qty: 2, manual_qty: 2, unit_price: 250000, manual_reason: "UIT fixture", override_reason: "UIT fixture price override", allocations: [] }],
    payment_terms: [
      { percent_of_total: 50, due_date: new Date("2026-10-24T00:00:00.000Z") },
      { percent_of_total: 50, due_date: new Date("2026-11-24T00:00:00.000Z") },
    ],
  }, actor, undefined, EMAIL);
  const submitted = await poService.submitPurchaseOrder(draft.slug, { expected_version: draft.version }, actor, EMAIL);
  const approved = await poService.approvePurchaseOrder(draft.slug, { expected_version: submitted.version }, { ...actor, id: "uit-phase2-approver" }, "kepala-purchasing@flamboyan.local");
  const first = approved.payment_terms?.[0];
  if (!first) throw new Error("fixture did not create payment terms");
  const paid = await poService.payPurchaseOrderPaymentTerm(approved.slug, first.slug, { expected_version: approved.version }, actor, EMAIL);
  console.log(JSON.stringify({ slug: paid.slug, version: paid.version, terms: paid.payment_terms?.map((term) => ({ slug: term.slug, status: term.status })) }));
}

try {
  if (Bun.argv[2] === "cleanup") await cleanup();
  else await setup();
} finally {
  await prisma.$disconnect();
}
