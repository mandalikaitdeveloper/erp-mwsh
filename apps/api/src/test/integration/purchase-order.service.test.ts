import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { Prisma, type PurchaseOrderStatus } from "@prisma/client";
import { QueryIntegrationPurchaseOrderSchema, ResponseIntegrationPurchaseOrderSchema } from "@erp/shared/integration/purchase-order/purchase-order.schema";
import { INTEGRATION_SCOPES } from "@erp/shared/integration/scope";
import prisma from "../../config/prisma.js";
import * as poService from "../../modules/application/purchase/po/po.service.js";
import * as service from "../../modules/integration/purchase-order/purchase-order.service.js";
import type { RequestUser } from "../../types/index.js";
import { RECEIPT_PREFIX, cleanupReceiptFixtures, seedLegacyReceipt, seedOrderedPo, type OrderedPoFixture } from "../purchase/receipt/receipt.fixtures.js";
import { cleanupQcCoverageWarehouses, cleanupQcRows, seedCountCorrection, type CoverageReceiptTarget } from "../qc/qc.fixture.js";

const SYSTEM: RequestUser = { id: "integration-po-test", role: "system", perms: [], email: "integration-po@test.local", is_system: true };
const ALL = [...INTEGRATION_SCOPES];
const LOCAL_ONLY = ["integration:purchase-order:local:read"];
const IMPORT_ONLY = ["integration:purchase-order:import:read"];
const PO_PREFIX = RECEIPT_PREFIX.toLowerCase();

type Category = "LOCAL" | "IMPORT" | "FRAGRANCE";

const cleanup = async (): Promise<void> => {
    await cleanupQcRows();
    await cleanupQcCoverageWarehouses();
    // Reversal items reference their receipt item: remove them first.
    await prisma.purchaseReceiptItem.deleteMany({ where: { reversal_of_item_id: { not: null }, po_item: { po: { slug: { startsWith: PO_PREFIX } } } } });
    await cleanupReceiptFixtures();
};
beforeEach(cleanup);
afterEach(cleanup);

const seedPo = async (quantities: number[], options: { category?: Category; status?: PurchaseOrderStatus } = {}): Promise<OrderedPoFixture> => {
    const po = await seedOrderedPo({ version: 1, ordered_quantities: quantities });
    const category = options.category ?? "LOCAL";
    await prisma.supplier.updateMany({
        where: { purchase_orders: { some: { id: po.po_id } } },
        data: { is_fragrance: category === "FRAGRANCE", source: category === "IMPORT" ? "IMPORT" : "LOCAL" },
    });
    if (options.status && options.status !== "ORDERED") {
        const numbered = options.status !== "DRAFT" && options.status !== "PENDING_APPROVAL";
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: options.status, ...(numbered ? {} : { po_number: null }) } });
    }
    return po;
};

const receive = async (po: OrderedPoFixture, qty: number, itemIndex: number, missing = 0) => {
    const seeded = await seedLegacyReceipt(po, [{ item_index: itemIndex, qty, missing_qty: missing }], { actor: SYSTEM.email });
    const receiptItem = seeded.items[0]!;
    const target: CoverageReceiptTarget = {
        po_id: po.po_id, po_item_id: po.po_item_ids[itemIndex]!, rm_id: po.rm_ids[itemIndex]!, destination_warehouse_id: po.warehouse_id,
        receipt_id: seeded.receipt_id, receipt_item_id: receiptItem.id, received_qty: qty,
    };
    return { receiptItemId: receiptItem.id, target };
};

const reverse = async (po: OrderedPoFixture, receiptItemId: string, qty: number, itemIndex: number) => {
    const tag = crypto.randomUUID().slice(0, 8);
    const receipt = await prisma.purchaseReceipt.create({
        data: {
            slug: `receipt-rev-${tag}`, receipt_number: `RV-${tag}`, po_id: po.po_id, warehouse_id: po.warehouse_id, type: "REVERSAL",
            receipt_date: new Date(), idempotency_key: crypto.randomUUID(), request_hash: "b".repeat(64), po_version: 1, created_by: SYSTEM.email,
        },
    });
    await prisma.purchaseReceiptItem.create({
        data: {
            slug: `receipt-rev-item-${tag}`, receipt_id: receipt.id, po_id: po.po_id, po_item_id: po.po_item_ids[itemIndex]!, type: "REVERSAL",
            qty, reversal_of_item_id: receiptItemId, created_by: SYSTEM.email,
        },
    });
};

const listAll = async (scopes: readonly string[], take: number) => {
    const items: Awaited<ReturnType<typeof service.list>>["items"] = [];
    let cursor: string | null = null;
    do {
        // The shared query schema decodes the opaque cursor, as validate("query") does for a request.
        const page = await service.list(QueryIntegrationPurchaseOrderSchema.parse({ take: String(take), ...(cursor ? { cursor } : {}) }), scopes);
        items.push(...page.items);
        cursor = page.next_cursor;
    } while (cursor);
    return items;
};
const lineOf = <T extends { slug: string }>(po: { items: T[] }, slug: string): T => {
    const line = po.items.find((item) => item.slug === slug);
    if (!line) throw new Error(`line ${slug} missing`);
    return line;
};
const mine = <T extends { slug: string }>(items: T[]): string[] => items.map((item) => item.slug).filter((slug) => slug.startsWith(PO_PREFIX));

describe("list", () => {
    test("holds only open numbered POs of the client's categories", async () => {
        const local = await seedPo([10]);
        const partial = await seedPo([10], { status: "PARTIALLY_RECEIVED" });
        const fragrance = await seedPo([10], { category: "FRAGRANCE" });
        const imported = await seedPo([10], { category: "IMPORT" });
        await seedPo([10], { status: "RECEIVED" });
        await seedPo([10], { status: "CANCELLED" });
        await seedPo([10], { status: "DRAFT" });
        await seedPo([10], { status: "PENDING_APPROVAL" });

        const all = await listAll(ALL, 100);
        const localOnly = await listAll(LOCAL_ONLY, 100);

        expect(mine(all).sort()).toEqual([local, partial, fragrance, imported].map((po) => po.po_slug).sort());
        expect(mine(localOnly).sort()).toEqual([local, partial].map((po) => po.po_slug).sort());
        expect(all.find((po) => po.slug === fragrance.po_slug)?.category).toBe("FRAGRANCE");
        expect(all.find((po) => po.slug === imported.po_slug)?.category).toBe("IMPORT");
        for (const po of all) expect(ResponseIntegrationPurchaseOrderSchema.safeParse(po).success).toBe(true);
    });

    test("a client without any PO category reads nothing", async () => {
        await seedPo([10]);

        const page = await service.list(QueryIntegrationPurchaseOrderSchema.parse({}), ["integration:catalog:read"]);

        expect(mine(page.items)).toEqual([]);
    });

    test("keyset pages have no duplicate and no gap, also when a PO closes between pages", async () => {
        for (let index = 0; index < 5; index++) await seedPo([10]);
        const baseline = mine(await listAll(LOCAL_ONLY, 2));
        expect(baseline).toHaveLength(5);
        expect(new Set(baseline).size).toBe(5);
        expect(baseline).toEqual([...baseline].sort());

        const first = await service.list(QueryIntegrationPurchaseOrderSchema.parse({ take: "2" }), LOCAL_ONLY);
        const closed = first.items[0]!;
        await prisma.purchaseOrder.update({ where: { slug: closed.slug }, data: { status: "RECEIVED" } });
        // Continue from page 1's own cursor, as a client does.
        const rest: typeof first.items = [];
        let cursor = first.next_cursor;
        while (cursor) {
            const page = await service.list(QueryIntegrationPurchaseOrderSchema.parse({ take: "2", cursor }), LOCAL_ONLY);
            rest.push(...page.items);
            cursor = page.next_cursor;
        }

        expect(mine([...first.items, ...rest])).toEqual(baseline);
    });

    test("a RECEIVED PO that a correction moves back to PARTIALLY_RECEIVED returns to the list", async () => {
        const po = await seedPo([10], { status: "RECEIVED" });
        expect(mine(await listAll(LOCAL_ONLY, 100))).toEqual([]);

        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "PARTIALLY_RECEIVED" } });

        expect(mine(await listAll(LOCAL_ONLY, 100))).toEqual([po.po_slug]);
    });
});

describe("supplier source move (AC3)", () => {
    test("moves the POs of a supplier from LOCAL to IMPORT for category-scoped clients", async () => {
        const po = await seedPo([10]);
        expect(mine(await listAll(LOCAL_ONLY, 100))).toEqual([po.po_slug]);

        await prisma.supplier.updateMany({ where: { purchase_orders: { some: { id: po.po_id } } }, data: { source: "IMPORT" } });

        expect(mine(await listAll(LOCAL_ONLY, 100))).toEqual([]);
        await expect(service.detail(po.po_number, LOCAL_ONLY)).rejects.toMatchObject({ statusCode: 404 });
        const imported = await listAll(IMPORT_ONLY, 100);
        expect(mine(imported)).toEqual([po.po_slug]);
        expect(imported.find((item) => item.slug === po.po_slug)?.category).toBe("IMPORT");
    });
});

describe("detail", () => {
    test("returns RECEIVED and CANCELLED POs", async () => {
        const received = await seedPo([10], { status: "RECEIVED" });
        const cancelled = await seedPo([10], { status: "CANCELLED" });

        expect((await service.detail(received.po_number, ALL)).status).toBe("RECEIVED");
        expect((await service.detail(cancelled.po_number, ALL)).status).toBe("CANCELLED");
    });

    test("answers the same 404 for an unknown number and for a PO outside the client's categories", async () => {
        const fragrance = await seedPo([10], { category: "FRAGRANCE" });

        const unknown = await service.detail("PO-209901-9999", LOCAL_ONLY).then(() => null, (error: Error) => error);
        const outside = await service.detail(fragrance.po_number, LOCAL_ONLY).then(() => null, (error: Error) => error);

        expect(unknown).toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        expect(outside).toMatchObject({ statusCode: 404, code: "NOT_FOUND", message: unknown?.message });
        expect((await service.detail(fragrance.po_number, ALL)).category).toBe("FRAGRANCE");
    });

    test("maps the header, supplier, warehouse, and lines without money or actor fields", async () => {
        const po = await seedPo([10, 20]);

        const result = await service.detail(po.po_number, ALL);

        expect(ResponseIntegrationPurchaseOrderSchema.parse(result)).toBeTruthy();
        expect(result).toMatchObject({ slug: po.po_slug, po_number: po.po_number, status: "ORDERED", category: "LOCAL", version: po.version });
        expect(result.supplier.source).toBe("LOCAL");
        expect(result.destination_warehouse).toEqual({ slug: po.warehouse_slug, name: expect.any(String) });
        // Lines follow created_at, then id (contract §4.3); nested creates share created_at, so compare as a set.
        expect(result.items.map((item) => item.slug).sort()).toEqual([...po.po_item_slugs].sort());
        expect(lineOf(result, po.po_item_slugs[0]!)).toMatchObject({ rm: { slug: po.rm_slugs[0], uom: "KG", category: "Purchase Receipt Test Category" }, ordered_qty: 10, open_qty: 10 });
    });

    test("BR7: a PO created after the release returns destination_warehouse null", async () => {
        const po = await seedPo([10]);
        const supplier = await prisma.supplier.findFirstOrThrow({ where: { purchase_orders: { some: { id: po.po_id } } }, select: { slug: true } });
        const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: po.rm_ids[0]! }, select: { slug: true } });
        const draft = await poService.createDraft({
            supplier_slug: supplier.slug, destination_warehouse_slug: po.warehouse_slug, po_date: new Date(),
            items: [{ rm_slug: rm.slug, ordered_qty: 1, manual_qty: 1, manual_reason: "BR7", unit_price: 1000, allocations: [] }],
        }, SYSTEM, undefined, SYSTEM.email);
        try {
            await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { status: "ORDERED", po_number: `PO-209901-${Date.now().toString().slice(-4)}` } });
            const numbered = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { po_number: true } });

            const result = await service.detail(numbered.po_number!, ALL);

            expect(ResponseIntegrationPurchaseOrderSchema.parse(result)).toBeTruthy();
            expect(result.destination_warehouse).toBeNull();
        } finally {
            // The draft has change, charge, and term rows that the receipt fixture cleanup does not know.
            const created = await prisma.purchaseOrder.findUnique({ where: { slug: draft.slug }, select: { id: true } });
            if (created) {
                await prisma.purchaseOrderChange.deleteMany({ where: { po_id: created.id } });
                await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: created.id } });
                await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: created.id } });
                await prisma.purchaseOrderItem.deleteMany({ where: { po_id: created.id } });
                await prisma.purchaseOrder.delete({ where: { id: created.id } });
            }
        }
    });

    test("rm.code falls back to the RM barcode when the snapshot is null, and is null when both are null", async () => {
        const po = await seedPo([10, 20]);
        const barcode = (await prisma.rawMaterial.findUniqueOrThrow({ where: { id: po.rm_ids[0]! } })).barcode;
        const secondBarcode = (await prisma.rawMaterial.findUniqueOrThrow({ where: { id: po.rm_ids[1]! } })).barcode;
        await prisma.purchaseOrderItem.updateMany({ where: { po_id: po.po_id }, data: { rm_code_snapshot: null } });
        await prisma.rawMaterial.update({ where: { id: po.rm_ids[1]! }, data: { barcode: null } });

        try {
            const result = await service.detail(po.po_number, ALL);

            expect(lineOf(result, po.po_item_slugs[0]!).rm.code).toBe(barcode);
            expect(lineOf(result, po.po_item_slugs[1]!).rm.code).toBeNull();
        } finally {
            // cleanupReceiptFixtures finds the fixture RMs by their barcode prefix.
            await prisma.rawMaterial.update({ where: { id: po.rm_ids[1]! }, data: { barcode: secondBarcode } });
        }
    });
});

describe("line quantities (AC4)", () => {
    test("equal the ERP PO detail after receipt, reversal, count correction, amendment, remainder cancel, and legacy missing", async () => {
        const po = await seedPo([100, 50, 80, 40]);
        const first = await receive(po, 60, 0);
        await reverse(po, first.receiptItemId, 10, 0);
        const second = await receive(po, 50, 1);
        await seedCountCorrection(second.target, 48);
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[2]! }, data: { ordered_qty: 70, manual_qty: 70, cancelled_qty: 20 } });
        await receive(po, 30, 2);
        await receive(po, 30, 3, 10);

        const integration = await service.detail(po.po_number, ALL);
        const erp = await poService.detail(po.po_slug, SYSTEM);

        expect(po.po_item_slugs.map((slug) => lineOf(integration, slug)).map(({ ordered_qty, cancelled_qty, received_qty, missing_qty, open_qty }) => ({ ordered_qty, cancelled_qty, received_qty, missing_qty, open_qty }))).toEqual([
            { ordered_qty: 100, cancelled_qty: 0, received_qty: 50, missing_qty: 0, open_qty: 50 },
            { ordered_qty: 50, cancelled_qty: 0, received_qty: 48, missing_qty: 0, open_qty: 2 },
            { ordered_qty: 70, cancelled_qty: 20, received_qty: 30, missing_qty: 0, open_qty: 20 },
            { ordered_qty: 40, cancelled_qty: 0, received_qty: 30, missing_qty: 10, open_qty: 0 },
        ]);
        for (const line of integration.items) {
            const erpLine = erp.items?.find((item) => item.slug === line.slug);
            expect(erpLine).toMatchObject({ ordered_qty: line.ordered_qty, cancelled_qty: line.cancelled_qty, net_received_qty: line.received_qty, missing_qty: line.missing_qty, open_qty: line.open_qty });
        }
        const listed = (await listAll(ALL, 100)).find((item) => item.slug === po.po_slug);
        expect(listed?.items).toEqual(integration.items);
    });

    test("decimal quantities keep two decimals", async () => {
        const po = await seedPo([18500.5]);
        await receive(po, 0.25, 0);

        const [line] = (await service.detail(po.po_number, ALL)).items;

        expect(line).toMatchObject({ ordered_qty: 18500.5, received_qty: 0.25, open_qty: 18500.25 });
        expect(new Prisma.Decimal(line!.open_qty).decimalPlaces()).toBeLessThanOrEqual(2);
    });

    test("a page reads the coverage of all its lines in one query (N3)", async () => {
        for (let index = 0; index < 3; index++) await seedPo([10, 20]);
        // spyOn does not intercept the PrismaClient 7 proxy; replace the property in this test only, then restore it.
        const original = prisma.$queryRaw;
        const bound = original.bind(prisma);
        const calls = mock(() => undefined);
        prisma.$queryRaw = <T = unknown>(query: TemplateStringsArray | Prisma.Sql, ...values: unknown[]) => {
            calls();
            return bound<T>(query, ...values);
        };
        try {
            await service.list(QueryIntegrationPurchaseOrderSchema.parse({ take: "100" }), ALL);
        } finally {
            prisma.$queryRaw = original;
        }

        expect(calls).toHaveBeenCalledTimes(1);
    });
});

test("the service names no qc_ table and imports nothing from the QC module (BR1)", async () => {
    const source = await Bun.file(new URL("../../modules/integration/purchase-order/purchase-order.service.ts", import.meta.url)).text();

    expect(source).not.toMatch(/qc_/);
    expect(source).not.toMatch(/application\/qc\//);
});
