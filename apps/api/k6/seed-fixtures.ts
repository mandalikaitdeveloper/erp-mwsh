import prisma from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

const RACE_SLUG = "k6-purchase-v15-race";
const IDEMPOTENCY_SLUG = "k6-purchase-v15-idempotency";
const SUBMITTER = "staff-purchasing@flamboyan.local";
const APPROVER = "kepala-purchasing@flamboyan.local";

function assertTestDatabase(): void {
  const databaseName = new URL(env.DATABASE_URL).pathname.replace(/^\//, "");
  if (!env.isTest || !databaseName.endsWith("_test")) {
    throw new Error("K6 fixtures may only be seeded into a *_test database with NODE_ENV=test");
  }
}

async function removeFixture(slug: string): Promise<void> {
  const existing = await prisma.purchaseOrder.findUnique({ where: { slug }, select: { id: true } });
  if (!existing) return;
  await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: existing.id } } });
  await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: existing.id } });
  await prisma.purchaseOrderChange.deleteMany({ where: { po_id: existing.id } });
  await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: existing.id } });
  await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: existing.id } });
  await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { po_id: existing.id } } });
  await prisma.purchaseReceipt.deleteMany({ where: { po_id: existing.id } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po_id: existing.id } });
  await prisma.purchaseOrder.delete({ where: { id: existing.id } });
}

async function main(): Promise<void> {
  assertTestDatabase();
  const supplier = await prisma.supplier.findFirst({ where: { deleted_at: null, source: "LOCAL" }, orderBy: { id: "asc" } });
  const rawMaterial = await prisma.rawMaterial.findFirst({ where: { deleted_at: null }, orderBy: { created_at: "asc" } });
  const warehouse = await prisma.warehouse.findFirst({ where: { deleted_at: null }, orderBy: { created_at: "asc" } });
  if (!supplier || !rawMaterial || !warehouse) throw new Error("Seed master data before creating K6 fixtures");

  const now = new Date();
  const poDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const common = {
    supplier_id: supplier.id,
    destination_warehouse_id: warehouse.id,
    source: "MANUAL" as const,
    currency: supplier.currency,
    exchange_rate: 1,
    po_date: poDate,
    expected_delivery_date: new Date(poDate.getTime() + 7 * 86_400_000),
    notes: "K6 automated fixture",
    total_amount: 100,
    total_amount_idr: 100,
    subtotal_amount: 100,
    subtotal_amount_idr: 100,
    payment_status: "UNPAID" as const,
    created_by: SUBMITTER,
    updated_by: SUBMITTER,
  };

  const createFixture = async (slug: string, status: "PENDING_APPROVAL" | "ORDERED") => {
    await removeFixture(slug);
    const po = await prisma.purchaseOrder.create({
      data: {
        ...common,
        slug,
        status,
        ordered_by: status === "ORDERED" ? APPROVER : null,
        ordered_at: status === "ORDERED" ? now : null,
        items: {
          create: {
            slug: `${slug}-item`,
            rm_id: rawMaterial.id,
            rm_name_snapshot: rawMaterial.name,
            ordered_qty: 10,
            unit_price: 10,
          },
        },
      },
    });
    if (status === "PENDING_APPROVAL") {
      await prisma.purchaseApproval.create({
        data: {
          purchase_order_id: po.id,
          submission_no: 1,
          po_version: 1,
          submitted_by: SUBMITTER,
          submitted_at: now,
        },
      });
    }
    return po.slug;
  };

  const raceSlug = await createFixture(RACE_SLUG, "PENDING_APPROVAL");
  const idempotencySlug = await createFixture(IDEMPOTENCY_SLUG, "ORDERED");
  console.log(JSON.stringify({
    race: { slug: raceSlug, version: 1 },
    idempotency: { slug: idempotencySlug, version: 1, po_item_slug: `${idempotencySlug}-item`, warehouse_slug: warehouse.slug },
  }, null, 2));
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
