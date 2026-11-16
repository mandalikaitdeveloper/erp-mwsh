import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { QueryIntegrationPurchaseOrderSchema, ResponseIntegrationPurchaseOrderSchema } from "@erp/shared/integration/purchase-order/purchase-order.schema";
import { INTEGRATION_SCOPES } from "@erp/shared/integration/scope";
import prisma from "../../config/prisma.js";
import * as service from "../../modules/integration/purchase-order/purchase-order.service.js";
import { RECEIPT_PREFIX, cleanupReceiptFixtures, seedOrderedPo } from "../purchase/receipt/receipt.fixtures.js";
import { cleanupQcRows } from "../qc/qc.fixture.js";
import { seedItem } from "../inventory/fg/fg-item.fixture.js";

// T19 (api.md Integration API, IM22/IM15): PO lines of an FG-only item, a general item, and a mixed PO
// keep the strict wire shape. `rm.code` = the snapshot or items.sku, `rm.category` = the item category name.
const ALL = [...INTEGRATION_SCOPES];
const cleanup = async (): Promise<void> => {
    await cleanupQcRows();
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } } } });
    await prisma.purchaseReceipt.deleteMany({ where: { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } } });
    await cleanupReceiptFixtures();
};
beforeEach(cleanup);
afterEach(cleanup);

const WIRE_LINE_KEYS = ["cancelled_qty", "expected_delivery_date", "missing_qty", "open_qty", "ordered_qty", "received_qty", "rm", "slug"];
const WIRE_RM_KEYS = ["category", "code", "name", "slug", "uom"];

const addLine = async (poId: string, itemId: string, slug: string, sku: string, qty: number, snapshot: string | null = sku) =>
    prisma.purchaseOrderItem.create({
        data: {
            slug, po_id: poId, rm_id: itemId, rm_code_snapshot: snapshot, rm_name_snapshot: `Line ${slug}`, rm_uom_snapshot: "PCS",
            ordered_qty: new Prisma.Decimal(qty), manual_qty: new Prisma.Decimal(qty), unit_price: new Prisma.Decimal(500),
        },
    });

const seedMixedPo = async () => {
    const po = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
    const category = await prisma.itemCategory.upsert({ where: { slug: "po-it-category" }, update: {}, create: { slug: "po-it-category", name: "PO IT Category" } });
    const tag = crypto.randomUUID().slice(0, 6);
    const fg = await seedItem({ sku: `${RECEIPT_PREFIX}FG-${tag}`, slug: `${RECEIPT_PREFIX}fg-${tag}`.toLowerCase(), roles: ["FG"], forecastParam: false });
    const general = await seedItem({ sku: `${RECEIPT_PREFIX}GEN-${tag}`, slug: `${RECEIPT_PREFIX}gen-${tag}`.toLowerCase(), roles: [] });
    await prisma.item.updateMany({ where: { id: { in: [fg.id, general.id] } }, data: { category_id: category.id } });
    const fgLine = await addLine(po.po_id, fg.id, `${RECEIPT_PREFIX}line-fg-${tag}`.toLowerCase(), fg.sku, 24);
    const generalLine = await addLine(po.po_id, general.id, `${RECEIPT_PREFIX}line-gen-${tag}`.toLowerCase(), general.sku, 5, null);
    return { po, fg, general, fgLine, generalLine };
};

describe("PO detail with item-master lines", () => {
    test("an FG-only line, a general line, and an RM line share the strict wire shape", async () => {
        const { po, fg, general, fgLine, generalLine } = await seedMixedPo();

        const result = await service.detail(po.po_number, ALL);

        expect(ResponseIntegrationPurchaseOrderSchema.parse(result)).toBeTruthy();
        expect(result.items).toHaveLength(3);
        for (const line of result.items) {
            expect(Object.keys(line).sort()).toEqual(WIRE_LINE_KEYS);
            expect(Object.keys(line.rm).sort()).toEqual(WIRE_RM_KEYS);
        }
        const fgWire = result.items.find((line) => line.slug === fgLine.slug)!;
        const generalWire = result.items.find((line) => line.slug === generalLine.slug)!;
        expect(fgWire).toMatchObject({ rm: { slug: fg.slug, code: fg.sku, category: "PO IT Category", uom: "PCS" }, ordered_qty: 24, received_qty: 0, open_qty: 24 });
        // The snapshot is null: the code falls back to the item SKU.
        expect(generalWire).toMatchObject({ rm: { slug: general.slug, code: general.sku, category: "PO IT Category" }, ordered_qty: 5, open_qty: 5 });
    });

    test("a general line keeps its received quantity from its receipt item (no QC lot, no stock movement)", async () => {
        const { po, generalLine } = await seedMixedPo();
        const receipt = await prisma.purchaseReceipt.create({
            data: {
                slug: `${RECEIPT_PREFIX}rc-${crypto.randomUUID().slice(0, 8)}`.toLowerCase(), receipt_number: `RC-${crypto.randomUUID().slice(0, 8)}`, po_id: po.po_id,
                warehouse_id: po.warehouse_id, type: "RECEIPT", receipt_date: new Date(), idempotency_key: crypto.randomUUID(), request_hash: "c".repeat(64),
                po_version: 1, created_by: "integration-po-test@test.local",
            },
        });
        await prisma.purchaseReceiptItem.create({
            data: {
                slug: `${RECEIPT_PREFIX}rci-${crypto.randomUUID().slice(0, 8)}`.toLowerCase(), receipt_id: receipt.id, po_id: po.po_id, po_item_id: generalLine.id,
                type: "RECEIPT", qty: new Prisma.Decimal(3), created_by: "integration-po-test@test.local",
            },
        });

        const result = await service.detail(po.po_number, ALL);

        expect(result.items.find((line) => line.slug === generalLine.slug)).toMatchObject({ ordered_qty: 5, received_qty: 3, open_qty: 2 });
    });

    test("the list returns the mixed PO with every line", async () => {
        const { po } = await seedMixedPo();

        const page = await service.list(QueryIntegrationPurchaseOrderSchema.parse({ take: "100" }), ALL);

        const listed = page.items.find((item) => item.po_number === po.po_number);
        expect(listed?.items).toHaveLength(3);
        expect(ResponseIntegrationPurchaseOrderSchema.parse(listed)).toBeTruthy();
    });

    test("an FG-only PO (no RM line at all) is listed and readable", async () => {
        const { po, fgLine, generalLine } = await seedMixedPo();
        await prisma.purchaseOrderItem.deleteMany({ where: { po_id: po.po_id, id: { notIn: [fgLine.id, generalLine.id] } } });

        const result = await service.detail(po.po_number, ALL);

        expect(result.items.map((line) => line.slug).sort()).toEqual([fgLine.slug, generalLine.slug].sort());
    });
});
