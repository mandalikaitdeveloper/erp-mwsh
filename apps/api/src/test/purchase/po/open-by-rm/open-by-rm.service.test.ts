import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { getOpenByRm } from "../../../../modules/application/purchase/po/open-by-rm/open-by-rm.service.js";
import type { ResponsePurchaseOrderOpenByRmDTO } from "@erp/shared/purchase/po/open-by-rm.schema";
import type { RequestUser } from "../../../../types/index.js";

const PREFIX = "PLN3-";
const ACTOR = "po-open@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "test", role: "system", perms: [], email: ACTOR, is_system: true };

const openPoLine = (
    partial: Partial<ResponsePurchaseOrderOpenByRmDTO["lines"][number]>,
): ResponsePurchaseOrderOpenByRmDTO["lines"][number] => ({
    po_slug: "po",
    po_number: "PO-UNSET",
    po_date: new Date("2026-08-01T00:00:00.000Z"),
    status: "ORDERED",
    supplier: { slug: "sup", name: "Sup" },
    ordered_qty: 0,
    net_received_qty: 0,
    cancelled_qty: 0,
    open_qty: 0,
    uom: null,
    ...partial,
});

let tag = "";
let seededPoIds: string[] = [];

const cleanupOpenFixtures = async (): Promise<void> => {
    const poIds = seededPoIds;
    seededPoIds = [];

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

    await prisma.purchaseReceiptItem.deleteMany({
        where: { receipt_id: { in: receiptIds } },
    });
    await prisma.purchaseReceipt.deleteMany({ where: { id: { in: receiptIds } } });
    await prisma.stockMovement.deleteMany({ where: { id: { in: movementIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({
        where: { po_item: { po: { slug: { startsWith: PREFIX.toLowerCase() } } } },
    });
    await prisma.purchaseOrderItem.deleteMany({
        where: { po_id: { in: poIds } },
    });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.supplierMaterial.deleteMany({
        where: { raw_material: { barcode: { startsWith: PREFIX } } },
    });
    await prisma.rMStock.deleteMany({
        where: { rm: { barcode: { startsWith: PREFIX } } },
    });
    await prisma.rawMaterial.deleteMany({
        where: { barcode: { startsWith: PREFIX } },
    });
    await prisma.supplier.deleteMany({
        where: { code: { startsWith: PREFIX } },
    });
    await prisma.warehouse.deleteMany({
        where: { slug: { startsWith: PREFIX.toLowerCase() } },
    });
    await prisma.unit.deleteMany({ where: { slug: `${PREFIX}UNIT`.toLowerCase() } });
};

type OpenPoFixture = {
    rm_id: string;
    warehouse_id: string;
    po_a_item_id: string;
    po_b_item_id: string;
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

/** Seeds the two active open POs plus excluded DRAFT/RECEIVED/CANCELLED/over-receipt rows. */
const seedOpenPoState = async (
    options?: { withMissingCoverage?: boolean },
): Promise<OpenPoFixture> => {
    tag = crypto.randomUUID().slice(0, 8);
    const unit = await prisma.unit.create({
        data: { slug: `${PREFIX}UNIT`.toLowerCase(), name: "L" },
    });
    const rm = await prisma.rawMaterial.create({
        data: {
            barcode: `${PREFIX}${tag}`,
            slug: "rm-plan3-open",
            name: "RM Plan 3",
            unit_id: unit.id,
        },
    });
    const warehouse = await prisma.warehouse.create({
        data: {
            slug: `${PREFIX}WH-${tag}`.toLowerCase(),
            name: "Plan 3 Warehouse",
            type: ["RAW_MATERIAL"],
            updated_by: ACTOR,
        },
    });
    const supplierA = await prisma.supplier.create({
        data: { code: `${PREFIX}A-${tag}`, slug: "supplier-a", name: "Supplier A", currency: "IDR", updated_by: ACTOR },
    });
    const supplierB = await prisma.supplier.create({
        data: { code: `${PREFIX}B-${tag}`, slug: "supplier-b", name: "Supplier B", currency: "IDR", updated_by: ACTOR },
    });

    const makePo = async (input: {
        slug: string;
        po_number: string | null;
        supplierId: number;
        poDate: Date;
        status: "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED" | "DRAFT";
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
                        rm_id: rm.id,
                        rm_code_snapshot: rm.barcode,
                        rm_name_snapshot: rm.name,
                        rm_uom_snapshot: "L",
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
        const movement = await createMovement(rm.id, warehouse.id, input.receiptDate, input.type === "RECEIPT" ? "IN" : "CORRECTION");
        const receipt = await prisma.purchaseReceipt.create({
            data: {
                slug: `${PREFIX}rcv-${crypto.randomUUID()}`,
                receipt_number: `${PREFIX.toUpperCase()}RCV-${crypto.randomUUID().slice(0, 8)}`,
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

    // PO A (Jul 2026): PARTIALLY_RECEIVED, ordered 100, cancelled 10, net 25 (receipt 30 - reversal 5) -> open 65.
    const poA = await makePo({
        slug: "po-202607-0001",
        po_number: "PO-202607-0001",
        supplierId: supplierA.id,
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

    // PO B (Aug 2026): PARTIALLY_RECEIVED, ordered 75, cancelled 0, net 25 -> open 50.
    const poB = await makePo({
        slug: "po-202608-0001",
        po_number: "PO-202608-0001",
        supplierId: supplierB.id,
        poDate: new Date("2026-08-01T00:00:00.000Z"),
        status: "PARTIALLY_RECEIVED",
        ordered: 75,
        version: 2,
    });
    const poBItem = poB.items[0]!;
    await makeReceipt({
        poId: poB.id,
        poItemId: poBItem.id,
        qty: 25,
        type: "RECEIPT",
        receiptDate: new Date("2026-08-10T00:00:00.000Z"),
    });

    // Excluded DRAFT (no number).
    await makePo({
        slug: "po-plan3-draft",
        po_number: null,
        supplierId: supplierA.id,
        poDate: new Date("2026-08-05T00:00:00.000Z"),
        status: "DRAFT",
        ordered: 50,
    });
    // Excluded RECEIVED (fully received, open 0).
    const receivedPo = await makePo({
        slug: "po-plan3-received",
        po_number: "PO-202608-0002",
        supplierId: supplierA.id,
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
    // Excluded CANCELLED.
    await makePo({
        slug: "po-plan3-cancelled",
        po_number: "PO-202608-0003",
        supplierId: supplierB.id,
        poDate: new Date("2026-08-07T00:00:00.000Z"),
        status: "CANCELLED",
        ordered: 20,
        cancelled: 20,
    });
    // Excluded over-receipt: PARTIAL but net exceeds effective -> open clamps to 0 and is hidden.
    const overPo = await makePo({
        slug: "po-plan3-over",
        po_number: "PO-202608-0004",
        supplierId: supplierB.id,
        poDate: new Date("2026-08-08T00:00:00.000Z"),
        status: "PARTIALLY_RECEIVED",
        ordered: 10,
        version: 2,
    });
    await makeReceipt({
        poId: overPo.id,
        poItemId: overPo.items[0]!.id,
        qty: 15,
        type: "RECEIPT",
        receiptDate: new Date("2026-08-12T00:00:00.000Z"),
    });

    // Optional missing-coverage fixtures (only for tests that assert missing netting,
    // so the exact-aggregate assertions of the other tests stay untouched):
    // - PO B gains a zero-qty missing line: open drops 50 -> 25.
    // - A fully covered ORDERED PO (received 8 + missing 12 of 20) must disappear.
    if (options?.withMissingCoverage) {
        await makeReceipt({
            poId: poB.id,
            poItemId: poBItem.id,
            qty: 0,
            missing_qty: 25,
            type: "RECEIPT",
            receiptDate: new Date("2026-08-11T00:00:00.000Z"),
        });
        const missingFullPo = await makePo({
            slug: "po-plan3-missing-full",
            po_number: "PO-202608-0005",
            supplierId: supplierA.id,
            poDate: new Date("2026-08-09T00:00:00.000Z"),
            status: "ORDERED",
            ordered: 20,
        });
        await makeReceipt({
            poId: missingFullPo.id,
            poItemId: missingFullPo.items[0]!.id,
            qty: 8,
            missing_qty: 12,
            type: "RECEIPT",
            receiptDate: new Date("2026-08-13T00:00:00.000Z"),
        });
    }

    return {
        rm_id: rm.id,
        warehouse_id: warehouse.id,
        po_a_item_id: poAItem.id,
        po_b_item_id: poBItem.id,
    };
};

beforeEach(async () => {
    await cleanupOpenFixtures();
});

afterEach(async () => {
    await cleanupOpenFixtures();
});

describe("Purchase Open PO by RM", () => {
    test("caps detail lines but aggregates every eligible open PO line", async () => {
        const fixture = await seedOpenPoState();
        const supplier = await prisma.supplier.findFirstOrThrow({ where: { slug: "supplier-a" } });
        const rows = Array.from({ length: 501 }, (_, index) => ({
            slug: `po-plan3-cap-${index}`,
            po_number: `PO-CAP-${String(index).padStart(4, "0")}`,
            supplier_id: supplier.id,
            source: "MANUAL" as const,
            status: "ORDERED" as const,
            currency: "IDR" as const,
            exchange_rate: new Prisma.Decimal(1),
            version: 1,
            po_date: new Date("2026-08-20T00:00:00.000Z"),
            total_amount: new Prisma.Decimal(1000),
            total_amount_idr: new Prisma.Decimal(1000),
            created_by: ACTOR,
            updated_by: ACTOR,
        }));
        await prisma.purchaseOrder.createMany({ data: rows });
        const pos = await prisma.purchaseOrder.findMany({
            where: { slug: { startsWith: "po-plan3-cap-" } },
            select: { id: true, slug: true },
        });
        seededPoIds.push(...pos.map((po) => po.id));
        await prisma.purchaseOrderItem.createMany({
            data: pos.map((po) => ({
                slug: `${po.slug}-item`, po_id: po.id, rm_id: fixture.rm_id,
                rm_code_snapshot: `${PREFIX}${tag}`, rm_name_snapshot: "RM Plan 3", rm_uom_snapshot: "L",
                ordered_qty: 1, manual_qty: 1, unit_price: 1000,
            })),
        });

        const tailPo = pos.find((po) => po.slug === "po-plan3-cap-500");
        if (!tailPo) throw new Error("Tail PO fixture was not created");
        const tailItem = await prisma.purchaseOrderItem.findFirstOrThrow({
            where: { po_id: tailPo.id },
            select: { id: true },
        });
        await prisma.purchaseOrderItem.update({
            where: { id: tailItem.id },
            data: {
                ordered_qty: new Prisma.Decimal(10),
                manual_qty: new Prisma.Decimal(10),
                cancelled_qty: new Prisma.Decimal(2),
            },
        });
        const movement = await createMovement(
            fixture.rm_id,
            fixture.warehouse_id,
            new Date("2026-08-21T00:00:00.000Z"),
            "IN",
        );
        const receipt = await prisma.purchaseReceipt.create({
            data: {
                slug: `${PREFIX}tail-receipt-${tag}`,
                receipt_number: `${PREFIX}TAIL-${tag}`,
                po_id: tailPo.id,
                warehouse_id: fixture.warehouse_id,
                type: "RECEIPT",
                receipt_date: new Date("2026-08-21T00:00:00.000Z"),
                idempotency_key: crypto.randomUUID(),
                request_hash: "a".repeat(64),
                po_version: 1,
                created_by: ACTOR,
            },
        });
        await prisma.purchaseReceiptItem.create({
            data: {
                 slug: `${PREFIX}tail-receipt-item-${tag}`,
                 receipt_id: receipt.id,
                 po_id: tailPo.id,
                 po_item_id: tailItem.id,
                type: "RECEIPT",
                qty: new Prisma.Decimal(3),
                missing_qty: new Prisma.Decimal(0),
                stock_movement_id: movement.id,
                created_by: ACTOR,
            },
        });

        const result = await getOpenByRm("rm-plan3-open", SYSTEM_ACTOR);

        expect(result.lines).toHaveLength(500);
        expect(result.lines.map((line) => line.po_slug)).not.toContain(tailPo.slug);
        expect(result).toMatchObject({
            ordered_qty: 685,
            net_received_qty: 53,
            cancelled_qty: 12,
            open_qty: 620,
        });
    });

    test("aggregates active open PO lines for one RM with source-line breakdown", async () => {
        await seedOpenPoState();

        const result = await getOpenByRm("rm-plan3-open", SYSTEM_ACTOR);

        expect(result).toEqual({
            rm: { slug: "rm-plan3-open", code: `${PREFIX}${tag}`, name: "RM Plan 3", uom: "L" },
            ordered_qty: 175,
            net_received_qty: 50,
            cancelled_qty: 10,
            open_qty: 115,
            lines: [
                openPoLine({
                    po_slug: "po-202607-0001",
                    po_number: "PO-202607-0001",
                    po_date: new Date("2026-07-15T00:00:00.000Z"),
                    status: "PARTIALLY_RECEIVED",
                    supplier: { slug: "supplier-a", name: "Supplier A" },
                    ordered_qty: 100,
                    net_received_qty: 25,
                    cancelled_qty: 10,
                    open_qty: 65,
                    uom: "L",
                }),
                openPoLine({
                    po_slug: "po-202608-0001",
                    po_number: "PO-202608-0001",
                    po_date: new Date("2026-08-01T00:00:00.000Z"),
                    status: "PARTIALLY_RECEIVED",
                    supplier: { slug: "supplier-b", name: "Supplier B" },
                    ordered_qty: 75,
                    net_received_qty: 25,
                    cancelled_qty: 0,
                    open_qty: 50,
                    uom: "L",
                }),
            ],
        });
    });

    test("excludes DRAFT, RECEIVED, and CANCELLED POs and clamps over-receipt open to zero", async () => {
        await seedOpenPoState();

        const result = await getOpenByRm("rm-plan3-open", SYSTEM_ACTOR);

        const slugs = result.lines.map((line) => line.po_slug);
        expect(slugs).not.toContain("po-plan3-draft");
        expect(slugs).not.toContain("po-plan3-received");
        expect(slugs).not.toContain("po-plan3-cancelled");
        expect(slugs).not.toContain("po-plan3-over");
        expect(result.open_qty).toBeGreaterThanOrEqual(0);
    });

    test("subtracts a reversed receipt from net received on the same line", async () => {
        const fixture = await seedOpenPoState();
        const poAItemRows = await prisma.purchaseReceiptItem.findMany({
            where: { po_item_id: fixture.po_a_item_id },
            orderBy: { created_at: "asc" },
        });
        const net = poAItemRows.reduce(
            (sum, item) => sum + (item.type === "RECEIPT" ? Number(item.qty) : -Number(item.qty)),
            0,
        );
        expect(net).toBe(25);

        const result = await getOpenByRm("rm-plan3-open", SYSTEM_ACTOR);
        const lineA = result.lines.find((line) => line.po_slug === "po-202607-0001");
        expect(lineA?.net_received_qty).toBe(25);
        expect(lineA?.open_qty).toBe(65);
    });

    test("nets recorded missing quantity out of open quantity", async () => {
        await seedOpenPoState({ withMissingCoverage: true });

        const result = await getOpenByRm("rm-plan3-open", SYSTEM_ACTOR);

        // A line fully covered by received + missing disappears from results.
        expect(result.lines.map((line) => line.po_slug)).not.toContain(
            "po-plan3-missing-full",
        );
        // Partial missing reduces open_qty accordingly (50 -> 25 on PO B).
        const lineB = result.lines.find((line) => line.po_slug === "po-202608-0001");
        expect(lineB).toMatchObject({ net_received_qty: 25, open_qty: 25 });
        // Totals aggregate the returned lines only: ordered 175,
        // net received 50, cancelled 10, open 65 + 25 + 0 (hidden).
        expect(result).toMatchObject({
            ordered_qty: 175,
            net_received_qty: 50,
            cancelled_qty: 10,
            open_qty: 90,
        });
    });

    test("returns 404 for an unknown RM", async () => {
        await expect(getOpenByRm("rm-plan3-missing", SYSTEM_ACTOR)).rejects.toMatchObject({
            statusCode: 404,
        });
    });

    test("rejects an impossible active PO row without a PO number", async () => {
        await seedOpenPoState();
        await prisma.purchaseOrder.update({
            where: { slug: "po-202607-0001" },
            data: { po_number: null },
        });

        await expect(getOpenByRm("rm-plan3-open", SYSTEM_ACTOR)).rejects.toThrow(
            "PO aktif tanpa nomor PO",
        );
    });
});
