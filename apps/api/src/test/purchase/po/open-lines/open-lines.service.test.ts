import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { listOpenLines } from "../../../../modules/application/purchase/po/open-lines/open-lines.service.js";
import type { RequestUser } from "../../../../types/index.js";

const PREFIX = "OPEN-LINES-";
const RM_PREFIX = "RM-OPEN-";
const PO_SLUG_PREFIX = "po-open-lines-";
const ACTOR = "po-open-lines@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "test", role: "system", perms: [], email: ACTOR, is_system: true };

let seededPoIds: string[] = [];
let tag = "";

const cleanup = async (): Promise<void> => {
    const tracked = seededPoIds;
    seededPoIds = [];

    // Recover any POs left behind by an interrupted earlier test too.
    const stale = await prisma.purchaseOrder.findMany({
        where: { slug: { startsWith: PO_SLUG_PREFIX } },
        select: { id: true },
    });
    const poIds = [...new Set([...tracked, ...stale.map((po) => po.id)])];

    const receiptIds = poIds.length === 0
        ? []
        : await prisma.purchaseReceipt.findMany({
              where: { po_id: { in: poIds } },
              select: { id: true },
          }).then((rows) => rows.map(({ id }) => id));

    const movementIds = receiptIds.length === 0
        ? []
        : await prisma.purchaseReceiptItem.findMany({
              where: { receipt_id: { in: receiptIds } },
              select: { stock_movement_id: true },
          }).then((rows) => rows.flatMap(({ stock_movement_id }) => stock_movement_id === null ? [] : [stock_movement_id]));

    await prisma.purchaseReceiptItem.deleteMany({ where: { receipt_id: { in: receiptIds } } });
    await prisma.purchaseReceipt.deleteMany({ where: { id: { in: receiptIds } } });
    await prisma.stockMovement.deleteMany({ where: { id: { in: movementIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.rMStock.deleteMany({
        where: { rm: { barcode: { startsWith: RM_PREFIX } } },
    });
    await prisma.rawMaterial.deleteMany({
        where: { barcode: { startsWith: RM_PREFIX } },
    });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({
        where: { slug: { startsWith: PREFIX.toLowerCase() } },
    });
};

const createMovement = async (rmId: string, locationId: string, period: Date, type: "IN" | "CORRECTION") =>
    prisma.stockMovement.create({
        data: {
            entity_type: "RM",
            entity_id: rmId,
            location_id: locationId,
            period_month: period,
            type,
            qty: new Prisma.Decimal(1),
            qty_before: new Prisma.Decimal(0),
            qty_after: new Prisma.Decimal(1),
            reason: `${PREFIX}movement`,
            created_by: ACTOR,
        },
    });

/**
 * Seeds the three suppliers (fragrance / general IMPORT / general LOCAL), two
 * RMs, and the lines the open-lines suite asserts on:
 *   - PO-LOCAL-A (Jul 15 2026, local-a): ordered 100, cancelled 10,
 *     receipt 30 missing 5, reversal 5 missing 0  -> net 25, open 60
 *   - PO-LOCAL-B (Aug 1 2026, local-a): ordered 100 -> open 100
 *   - fully received LOCAL line (status RECEIVED, open 0)  -> excluded
 *   - DRAFT LOCAL line                                     -> excluded
 *   - PO-FRAGRANCE-A (ORDERED, open) and PO-IMPORT-A (ORDERED, open)
 */
const seedOpenLinesState = async (): Promise<void> => {
    tag = crypto.randomUUID().slice(0, 8);
    const rmOpen = await prisma.rawMaterial.create({
        data: { barcode: "RM-OPEN-A", slug: `${RM_PREFIX}A`.toLowerCase(), name: "Open Material A" },
    });
    const rmOther = await prisma.rawMaterial.create({
        data: { barcode: "RM-OPEN-B", slug: `${RM_PREFIX}B`.toLowerCase(), name: "Open Material B" },
    });
    const warehouse = await prisma.warehouse.create({
        data: {
            slug: `${PREFIX}WH-${tag}`.toLowerCase(),
            name: "Open Lines Warehouse",
            type: ["RAW_MATERIAL"],
            updated_by: ACTOR,
        },
    });
    const fragranceSupplier = await prisma.supplier.create({
        data: { code: `${PREFIX}F`, name: "Fragrance Supplier", slug: "open-lines-fragrance", source: "LOCAL", is_fragrance: true, updated_by: ACTOR },
    });
    const importSupplier = await prisma.supplier.create({
        data: { code: `${PREFIX}I`, name: "Import Supplier", slug: "open-lines-import", source: "IMPORT", is_fragrance: false, updated_by: ACTOR },
    });
    const localSupplier = await prisma.supplier.create({
        data: { code: `${PREFIX}L`, name: "Local Supplier A", slug: "open-lines-local-a", source: "LOCAL", is_fragrance: false, updated_by: ACTOR },
    });

    // Register a 14-day lead time for the LOCAL supplier + RM-OPEN-A so the
    // estimated-arrival assertions below can resolve a concrete date.
    await prisma.supplierMaterial.create({
        data: {
            supplier_id: localSupplier.id,
            raw_material_id: rmOpen.id,
            unit_price: new Prisma.Decimal(1000),
            min_buy: new Prisma.Decimal(1),
            lead_time: 14,
            is_preferred: true,
        },
    });

    const makePo = async (input: {
        slug: string;
        po_number: string | null;
        supplierId: number;
        rmId: string;
        poDate: Date;
        status: "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "DRAFT";
        ordered: number;
        cancelled?: number;
        version?: number;
    }) => {
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: input.slug,
                po_number: input.po_number,
                supplier_id: input.supplierId,
                source: "MANUAL",
                status: input.status,
                currency: "IDR",
                exchange_rate: new Prisma.Decimal(1),
                version: input.version ?? 1,
                po_date: input.poDate,
                total_amount: new Prisma.Decimal(input.ordered * 1000),
                total_amount_idr: new Prisma.Decimal(input.ordered * 1000),
                created_by: ACTOR,
                updated_by: ACTOR,
                items: {
                    create: [{
                        slug: `${input.slug}-item`,
                        rm_id: input.rmId,
                        rm_code_snapshot: input.rmId === rmOpen.id ? rmOpen.barcode : rmOther.barcode,
                        rm_name_snapshot: input.rmId === rmOpen.id ? rmOpen.name : rmOther.name,
                        rm_uom_snapshot: "KG",
                        ordered_qty: new Prisma.Decimal(input.ordered),
                        cancelled_qty: new Prisma.Decimal(input.cancelled ?? 0),
                        manual_qty: new Prisma.Decimal(input.ordered),
                        unit_price: new Prisma.Decimal(1000),
                    }],
                },
            },
            include: { items: { orderBy: { created_at: "asc" } } },
        });
        seededPoIds.push(po.id);
        return po;
    };

    const makeReceipt = async (input: {
        poId: string;
        poItemId: string;
        qty: number;
        missing_qty?: number;
        type: "RECEIPT" | "REVERSAL";
        reversalOfItemId?: string | null;
        receiptDate: Date;
    }) => {
        const movement = await createMovement(
            rmOpen.id,
            warehouse.id,
            input.receiptDate,
            input.type === "RECEIPT" ? "IN" : "CORRECTION",
        );
        const receipt = await prisma.purchaseReceipt.create({
            data: {
                slug: `${PREFIX}rcv-${crypto.randomUUID()}`,
                receipt_number: `RCV-${tag}-${crypto.randomUUID().slice(0, 6)}`.toUpperCase(),
                po_id: input.poId,
                warehouse_id: warehouse.id,
                type: input.type,
                receipt_date: input.receiptDate,
                idempotency_key: crypto.randomUUID(),
                request_hash: "a".repeat(64),
                po_version: 2,
                created_by: ACTOR,
            },
        });
        const item = await prisma.purchaseReceiptItem.create({
            data: {
                 slug: `${PREFIX}rcv-item-${crypto.randomUUID()}`,
                 receipt_id: receipt.id,
                 po_id: input.poId,
                 po_item_id: input.poItemId,
                type: input.type,
                qty: new Prisma.Decimal(input.qty),
                missing_qty: new Prisma.Decimal(input.missing_qty ?? 0),
                reversal_of_item_id: input.reversalOfItemId ?? null,
                stock_movement_id: movement.id,
                created_by: ACTOR,
            },
        });
        return item;
    };

    // PO-LOCAL-A: PARTIALLY_RECEIVED, Jul 15 2026, ordered 100 cancelled 10,
    // receipt 30 missing 5 minus reversal 5 missing 0 -> net 25, open 60.
    const poA = await makePo({
        slug: `${PO_SLUG_PREFIX}a`,
        po_number: "PO-LOCAL-A",
        supplierId: localSupplier.id,
        rmId: rmOpen.id,
        poDate: new Date("2026-07-15T00:00:00.000Z"),
        status: "PARTIALLY_RECEIVED",
        ordered: 100,
        cancelled: 10,
        version: 4,
    });
    const poAItem = poA.items[0]!;
    const poAReceiptItem = await makeReceipt({
        poId: poA.id,
        poItemId: poAItem.id,
        qty: 30,
        missing_qty: 5,
        type: "RECEIPT",
        receiptDate: new Date("2026-07-20T00:00:00.000Z"),
    });
    await makeReceipt({
        poId: poA.id,
        poItemId: poAItem.id,
        qty: 5,
        type: "REVERSAL",
        reversalOfItemId: poAReceiptItem.id,
        receiptDate: new Date("2026-08-05T00:00:00.000Z"),
    });

    // PO-LOCAL-B: ORDERED, Aug 1 2026, ordered 100 -> open 100.
    const poB = await makePo({
        slug: `${PO_SLUG_PREFIX}b`,
        po_number: "PO-LOCAL-B",
        supplierId: localSupplier.id,
        rmId: rmOpen.id,
        poDate: new Date("2026-08-01T00:00:00.000Z"),
        status: "ORDERED",
        ordered: 100,
        version: 2,
    });

    // Excluded: fully received LOCAL line (status RECEIVED -> open 0).
    const receivedPo = await makePo({
        slug: `${PO_SLUG_PREFIX}received`,
        po_number: "PO-LOCAL-RCV",
        supplierId: localSupplier.id,
        rmId: rmOther.id,
        poDate: new Date("2026-08-06T00:00:00.000Z"),
        status: "RECEIVED",
        ordered: 40,
        version: 2,
    });
    await makeReceipt({
        poId: receivedPo.id,
        poItemId: receivedPo.items[0]!.id,
        qty: 40,
        type: "RECEIPT",
        receiptDate: new Date("2026-08-12T00:00:00.000Z"),
    });

    // Excluded: DRAFT LOCAL line.
    await makePo({
        slug: `${PO_SLUG_PREFIX}draft`,
        po_number: null,
        supplierId: localSupplier.id,
        rmId: rmOther.id,
        poDate: new Date("2026-08-05T00:00:00.000Z"),
        status: "DRAFT",
        ordered: 50,
    });

    // Other categories: one open FRAGRANCE line and one open IMPORT line.
    await makePo({
        slug: `${PO_SLUG_PREFIX}fragrance`,
        po_number: "PO-FRAGRANCE-A",
        supplierId: fragranceSupplier.id,
        rmId: rmOther.id,
        poDate: new Date("2026-08-03T00:00:00.000Z"),
        status: "ORDERED",
        ordered: 20,
    });
    await makePo({
        slug: `${PO_SLUG_PREFIX}import`,
        po_number: "PO-IMPORT-A",
        supplierId: importSupplier.id,
        rmId: rmOther.id,
        poDate: new Date("2026-08-04T00:00:00.000Z"),
        status: "ORDERED",
        ordered: 30,
    });

    // Silence unused-variable lints for fixtures referenced only by FK wiring.
    void poB;
};

beforeEach(async () => {
    await cleanup();
});

afterEach(async () => {
    await cleanup();
});

describe("listOpenLines", () => {
    test("returns only active lines with positive open quantity and nets receipt missing/reversal quantities", async () => {
        await seedOpenLinesState();
        const result = await listOpenLines({ category: "LOCAL", page: 1, take: 25 }, SYSTEM_ACTOR);
        expect(result.items.map((line) => line.po_number)).toEqual(["PO-LOCAL-B", "PO-LOCAL-A"]);
        expect(result.items.every((line) => ["ORDERED", "PARTIALLY_RECEIVED"].includes(line.status))).toBe(true);
        expect(result.items.every((line) => line.open_qty > 0)).toBe(true);
        expect(result.items.find((line) => line.po_number === "PO-LOCAL-A")).toMatchObject({
            ordered_qty: 100,
            net_received_qty: 25,
            open_qty: 60,
        });
    });

    test("enforces the exact requested category read permission", async () => {
        await seedOpenLinesState();
        await expect(listOpenLines(
            { category: "LOCAL", page: 1, take: 25 },
            { ...SYSTEM_ACTOR, is_system: false, perms: ["purchase:po:fragrance:read"] },
        )).rejects.toThrow("purchase:po:local:read");
        const allowed = await listOpenLines(
            { category: "FRAGRANCE", page: 1, take: 25 },
            { ...SYSTEM_ACTOR, is_system: false, perms: ["purchase:po:fragrance:read"] },
        );
        expect(allowed.items.map((line) => line.po_number)).toEqual(["PO-FRAGRANCE-A"]);
    });

    test.each([
        ["RM-OPEN-A", ["PO-LOCAL-B", "PO-LOCAL-A"]],
        ["Open Material A", ["PO-LOCAL-B", "PO-LOCAL-A"]],
        ["PO-LOCAL-B", ["PO-LOCAL-B"]],
    ])("searches RM code, RM name, and PO number: %s", async (search, expected) => {
        await seedOpenLinesState();
        const result = await listOpenLines({ category: "LOCAL", search, page: 1, take: 25 }, SYSTEM_ACTOR);
        expect(result.items.map((line) => line.po_number)).toEqual(expected);
    });

    test("filters supplier and PO month/year", async () => {
        await seedOpenLinesState();
        const result = await listOpenLines({
            category: "LOCAL",
            supplier_slug: "open-lines-local-a",
            po_month: 7,
            po_year: 2026,
            page: 1,
            take: 25,
        }, SYSTEM_ACTOR);
        expect(result.items.map((line) => line.po_number)).toEqual(["PO-LOCAL-A"]);
    });

    test("paginates RM+PO lines and reports line count rather than PO count", async () => {
        await seedOpenLinesState();
        const first = await listOpenLines({ category: "LOCAL", page: 1, take: 1 }, SYSTEM_ACTOR);
        const second = await listOpenLines({ category: "LOCAL", page: 2, take: 1 }, SYSTEM_ACTOR);
        expect(first.total).toBe(2);
        expect(first.items).toHaveLength(1);
        expect(second.items).toHaveLength(1);
        expect(new Set([...first.items, ...second.items].map((line) => line.po_slug)).size).toBe(2);
        expect(first.items[0]?.rm.slug).toBe(second.items[0]?.rm.slug);
    });

    test("maps supplier lead time onto each line and returns null without a material row", async () => {
        await seedOpenLinesState();
        const local = await listOpenLines({ category: "LOCAL", page: 1, take: 25 }, SYSTEM_ACTOR);
        // PO-LOCAL-B is dated 2026-08-01; +14 lead days = 2026-08-15.
        expect(local.items.find((line) => line.po_number === "PO-LOCAL-B")).toMatchObject({
            estimated_arrival_date: new Date("2026-08-15T00:00:00.000Z"),
        });
        const imported = await listOpenLines({ category: "IMPORT", page: 1, take: 25 }, SYSTEM_ACTOR);
        expect(imported.items[0]?.po_number).toBe("PO-IMPORT-A");
        expect(imported.items[0]?.estimated_arrival_date).toBeNull();
    });
});
