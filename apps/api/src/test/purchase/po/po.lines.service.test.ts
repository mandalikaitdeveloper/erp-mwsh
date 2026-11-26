import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { listLines } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";

const PREFIX = "po-lines-svc-";
const ACTOR = "po-lines@test.local";
const RM_A = `${PREFIX}rm-a`;
const RM_B = `${PREFIX}rm-b`;
const RM_C = `${PREFIX}rm-c`;
const LOCAL_SUP = `${PREFIX}local`;
const actorWith = (...perms: string[]): RequestUser => ({ id: "po-lines-actor", role: "staff", perms, email: ACTOR, is_system: false });
const systemActor: RequestUser = { ...actorWith(), is_system: true };

let localSupplierId = 0;
let importSupplierId = 0;
let warehouseId = "";

async function cleanup() {
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { rm_id: { in: [RM_A, RM_B, RM_C] } } } });
    await prisma.purchaseReceipt.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: { in: [RM_A, RM_B, RM_C] } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { in: [RM_A, RM_B, RM_C] } } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { in: [RM_A, RM_B, RM_C] } } });
}

type Line = { rm: string; ordered: number; cancelled?: number; price: number; snapshots?: boolean; notes?: string };
async function seedPo(slug: string, poNumber: string | null, status: "DRAFT" | "ORDERED" | "PARTIALLY_RECEIVED", poDate: string, supplierId: number, lines: Line[]) {
    const po = await prisma.purchaseOrder.create({ data: {
        slug: `${PREFIX}${slug}`, po_number: poNumber, supplier_id: supplierId, source: "MANUAL", status,
        currency: "IDR", exchange_rate: 1, po_date: new Date(`${poDate}T00:00:00.000Z`),
        total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
    } });
    const items = [];
    for (const [index, line] of lines.entries()) {
        const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: line.rm } });
        items.push(await prisma.purchaseOrderItem.create({ data: {
            slug: `${PREFIX}${slug}-${index}`, po_id: po.id, rm_id: rm.id,
            rm_code_snapshot: rm.barcode, rm_name_snapshot: rm.name,
            ordered_qty: line.ordered, cancelled_qty: line.cancelled ?? 0, manual_qty: 0, unit_price: line.price,
            ...(line.snapshots === false ? {} : {
                unit_price_idr: line.price, line_total: line.ordered * line.price, line_total_idr: line.ordered * line.price,
            }),
            notes: line.notes ?? null,
            // Distinct created_at keeps line order deterministic inside a PO.
            created_at: new Date(Date.UTC(2026, 8, 1, 0, 0, index)),
        } }));
    }
    return { po, items };
}

beforeEach(async () => {
    await cleanup();
    localSupplierId = (await prisma.supplier.create({ data: { code: "PO-LINES-L", slug: `${PREFIX}local`, name: "Lines Local", source: "LOCAL", currency: "IDR", updated_by: ACTOR } })).id;
    importSupplierId = (await prisma.supplier.create({ data: { code: "PO-LINES-I", slug: `${PREFIX}import`, name: "Lines Import", source: "IMPORT", currency: "IDR", updated_by: ACTOR } })).id;
    await prisma.rawMaterial.create({ data: { id: RM_A, slug: RM_A, barcode: "PLS-RM-A", name: "Lines Alcohol", is_others: false, updated_by: ACTOR } });
    await prisma.rawMaterial.create({ data: { id: RM_B, slug: RM_B, barcode: "PLS-RM-B", name: "Lines Bottle", is_others: false, updated_by: ACTOR } });
    await prisma.rawMaterial.create({ data: { id: RM_C, slug: RM_C, barcode: "PLS-RM-C", name: "Lines Cap", is_others: false, updated_by: ACTOR } });
    // Only RM A has a lead time for the local supplier, so RM B's ETA is null.
    await prisma.supplierMaterial.create({ data: { supplier_id: localSupplierId, currency: (await prisma.supplier.findUniqueOrThrow({ where: { id: localSupplierId } })).currency, raw_material_id: RM_A, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    warehouseId = (await prisma.warehouse.create({ data: { slug: `${PREFIX}wh`, name: "Lines WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } })).id;
});
afterEach(cleanup);

const seedTwoOrderedPos = async () => {
    const po1 = await seedPo("po1", "PO-LINES-0001", "ORDERED", "2026-09-10", localSupplierId, [
        { rm: RM_A, ordered: 100, price: 1000, notes: "Kirim pagi" },
        { rm: RM_B, ordered: 50, cancelled: 5, price: 2000, snapshots: false },
    ]);
    const po2 = await seedPo("po2", "PO-LINES-0002", "ORDERED", "2026-09-05", localSupplierId, [
        { rm: RM_A, ordered: 10, price: 1000 },
        { rm: RM_B, ordered: 20, price: 1000 },
    ]);
    return { po1, po2 };
};

describe("listLines", () => {
    test("returns lines grouped by PO in PO sort order, then line order", async () => {
        await seedTwoOrderedPos();
        await seedPo("draft", null, "DRAFT", "2026-09-11", localSupplierId, [{ rm: RM_A, ordered: 1, price: 1 }]);

        const result = await listLines({ status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, sort_by: "po_date", sort_order: "desc", page: 1, take: 25 }, systemActor);

        expect(result.total).toBe(4);
        expect(result.items.map((row) => [row.po.po_number, row.line.rm.slug])).toEqual([
            ["PO-LINES-0001", RM_A], ["PO-LINES-0001", RM_B],
            ["PO-LINES-0002", RM_A], ["PO-LINES-0002", RM_B],
        ]);
        expect(result.items[0]).toMatchObject({
            po: { category: "LOCAL", status: "ORDERED", currency: "IDR", supplier: { slug: `${PREFIX}local`, code: "PO-LINES-L", name: "Lines Local" } },
            line: { rm: { code: "PLS-RM-A", name: "Lines Alcohol", uom: null }, notes: "Kirim pagi" },
        });

        const asc = await listLines({ status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, sort_by: "po_date", sort_order: "asc", page: 1, take: 25 }, systemActor);
        expect(asc.items.map((row) => row.po.po_number)).toEqual(["PO-LINES-0002", "PO-LINES-0002", "PO-LINES-0001", "PO-LINES-0001"]);
    });

    test("orders PO groups by every supported sort_by, nulls last for po_number", async () => {
        const { po1, po2 } = await seedTwoOrderedPos();
        const unnumbered = await seedPo("unnumbered", null, "ORDERED", "2026-09-08", localSupplierId, [{ rm: RM_A, ordered: 1, price: 1 }]);
        await prisma.purchaseOrder.update({ where: { id: po1.po.id }, data: { total_amount: 100, created_at: new Date("2026-09-01T00:00:00.000Z") } });
        await prisma.purchaseOrder.update({ where: { id: po2.po.id }, data: { total_amount: 300, created_at: new Date("2026-09-02T00:00:00.000Z") } });
        await prisma.purchaseOrder.update({ where: { id: unnumbered.po.id }, data: { total_amount: 200, created_at: new Date("2026-09-03T00:00:00.000Z") } });
        const groups = async (sort_by: "po_number" | "total_amount" | "created_at", sort_order: "asc" | "desc") => {
            const result = await listLines({ status: "ORDERED", supplier_slug: LOCAL_SUP, sort_by, sort_order, page: 1, take: 25 }, systemActor);
            return [...new Set(result.items.map((row) => row.po.slug.replace(PREFIX, "")))];
        };

        expect(await groups("po_number", "desc")).toEqual(["po2", "po1", "unnumbered"]);
        expect(await groups("po_number", "asc")).toEqual(["po1", "po2", "unnumbered"]);
        expect(await groups("total_amount", "desc")).toEqual(["po2", "unnumbered", "po1"]);
        expect(await groups("created_at", "desc")).toEqual(["unnumbered", "po2", "po1"]);
    });

    // BR9: the line list groups by the trigger-filled PO sort key, so a mixed-width number keeps
    // its sequence order. Fixtures write po_number only; the trigger fills po_number_sort.
    test("orders PO groups by the sort key of a mixed-width number", async () => {
        await seedPo("wide-0123", "PO-202611-0123", "ORDERED", "2026-09-10", localSupplierId, [{ rm: RM_A, ordered: 1, price: 1 }]);
        await seedPo("wide-000124", "PO-202611-000124", "ORDERED", "2026-09-10", localSupplierId, [{ rm: RM_A, ordered: 1, price: 1 }]);
        await seedPo("wide-000050", "PO-202611-000050", "ORDERED", "2026-09-10", localSupplierId, [{ rm: RM_A, ordered: 1, price: 1 }]);
        await seedPo("wide-oct", "PO-202610-0999", "ORDERED", "2026-09-10", localSupplierId, [{ rm: RM_A, ordered: 1, price: 1 }]);
        const numbers = async (sort_order: "asc" | "desc") => {
            const result = await listLines({ status: "ORDERED", supplier_slug: LOCAL_SUP, sort_by: "po_number", sort_order, page: 1, take: 25 }, systemActor);
            return result.items.map((row) => row.po.po_number);
        };

        expect(await numbers("asc")).toEqual(["PO-202610-0999", "PO-202611-000050", "PO-202611-0123", "PO-202611-000124"]);
        expect(await numbers("desc")).toEqual(["PO-202611-000124", "PO-202611-0123", "PO-202611-000050", "PO-202610-0999"]);
    });

    test("flags PO groups split across page boundaries", async () => {
        await seedTwoOrderedPos();
        const query = { status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, sort_by: "po_date", sort_order: "desc", take: 3 } as const;

        const page1 = await listLines({ ...query, page: 1 }, systemActor);
        expect(page1.items.map((row) => [row.continues_from_previous, row.continues_on_next])).toEqual([
            [false, false], [false, false], [false, true],
        ]);

        const page2 = await listLines({ ...query, page: 2 }, systemActor);
        expect(page2.items).toHaveLength(1);
        expect(page2.items[0]).toMatchObject({ po: { po_number: "PO-LINES-0002" }, continues_from_previous: true, continues_on_next: false });
    });

    test("sets both continuation flags on a single row inside a PO spanning three pages", async () => {
        await seedPo("three", "PO-LINES-0003", "ORDERED", "2026-09-10", localSupplierId, [
            { rm: RM_A, ordered: 1, price: 1 },
            { rm: RM_B, ordered: 1, price: 1 },
            { rm: RM_C, ordered: 1, price: 1 },
        ]);
        const query = { status: "ORDERED", supplier_slug: LOCAL_SUP, sort_by: "po_date", sort_order: "desc", take: 1 } as const;

        const middle = await listLines({ ...query, page: 2 }, systemActor);
        expect(middle.total).toBe(3);
        expect(middle.items).toHaveLength(1);
        expect(middle.items[0]).toMatchObject({ line: { rm: { slug: RM_B } }, continues_from_previous: true, continues_on_next: true });
    });

    test("returns an empty page with the real total past the last page", async () => {
        await seedTwoOrderedPos();
        const result = await listLines({ status: "ORDERED", supplier_slug: LOCAL_SUP, page: 10, take: 25 }, systemActor);
        expect(result).toMatchObject({ items: [], total: 4, page: 10, take: 25 });
    });

    test("filters rows by RM and by search on RM or PO number", async () => {
        await seedTwoOrderedPos();
        const base = { status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, page: 1, take: 25 } as const;

        const byRm = await listLines({ ...base, rm_slug: RM_B }, systemActor);
        expect(byRm.items.map((row) => row.line.rm.slug)).toEqual([RM_B, RM_B]);

        const byRmName = await listLines({ ...base, search: "bottle" }, systemActor);
        expect(byRmName.items.map((row) => row.line.rm.slug)).toEqual([RM_B, RM_B]);

        const byPoNumber = await listLines({ ...base, search: "lines-0002" }, systemActor);
        expect(byPoNumber.items.map((row) => [row.po.po_number, row.line.rm.slug])).toEqual([
            ["PO-LINES-0002", RM_A], ["PO-LINES-0002", RM_B],
        ]);
    });

    test("applies PO-level status and period filters", async () => {
        await seedTwoOrderedPos();
        await seedPo("partial", "PO-LINES-0003", "PARTIALLY_RECEIVED", "2026-08-20", localSupplierId, [{ rm: RM_A, ordered: 5, price: 1 }]);

        const partial = await listLines({ status: "PARTIALLY_RECEIVED", supplier_slug: LOCAL_SUP, page: 1, take: 25 }, systemActor);
        expect(partial.items.map((row) => row.po.po_number)).toEqual(["PO-LINES-0003"]);

        const august = await listLines({ status: "ORDERED", supplier_slug: LOCAL_SUP, po_month: 8, po_year: 2026, page: 1, take: 25 }, systemActor);
        expect(august.items).toHaveLength(0);

        const september = await listLines({ status: "ORDERED", supplier_slug: LOCAL_SUP, po_month: 9, po_year: 2026, page: 1, take: 25 }, systemActor);
        expect(september.total).toBe(4);
    });

    test("applies the PO payment status filter", async () => {
        const { po1 } = await seedTwoOrderedPos();
        await prisma.purchaseOrder.update({ where: { id: po1.po.id }, data: { payment_status: "PAID" } });

        const paid = await listLines({ status: "ORDERED", supplier_slug: LOCAL_SUP, payment_status: "PAID", page: 1, take: 25 }, systemActor);
        expect(paid.items.map((row) => row.po.po_number)).toEqual(["PO-LINES-0001", "PO-LINES-0001"]);
    });

    test("computes received, missing and open per line including reversals", async () => {
        const { po1 } = await seedTwoOrderedPos();
        const lineA = po1.items[0]!;
        const receipt = await prisma.purchaseReceipt.create({ data: {
            slug: `${PREFIX}rc1`, receipt_number: "PLS-RC-0001", po_id: po1.po.id, warehouse_id: warehouseId, type: "RECEIPT",
            receipt_date: new Date("2026-09-12T00:00:00.000Z"), idempotency_key: crypto.randomUUID(), request_hash: "a".repeat(64),
            po_version: 1, created_by: ACTOR,
        } });
        await prisma.purchaseReceiptItem.create({ data: { slug: `${PREFIX}rci1`, receipt_id: receipt.id, po_id: po1.po.id, po_item_id: lineA.id, type: "RECEIPT", qty: 40, missing_qty: 10, created_by: ACTOR } });
        const reversible = await prisma.purchaseReceiptItem.create({ data: { slug: `${PREFIX}rci2`, receipt_id: receipt.id, po_id: po1.po.id, po_item_id: lineA.id, type: "RECEIPT", qty: 5, missing_qty: 0, created_by: ACTOR } });
        const reversal = await prisma.purchaseReceipt.create({ data: {
            slug: `${PREFIX}rc2`, receipt_number: "PLS-RC-0002", po_id: po1.po.id, warehouse_id: warehouseId, type: "REVERSAL",
            receipt_date: new Date("2026-09-13T00:00:00.000Z"), idempotency_key: crypto.randomUUID(), request_hash: "b".repeat(64),
            po_version: 1, created_by: ACTOR,
        } });
        await prisma.purchaseReceiptItem.create({ data: { slug: `${PREFIX}rci3`, receipt_id: reversal.id, po_id: po1.po.id, po_item_id: lineA.id, type: "REVERSAL", qty: 5, missing_qty: 0, reversal_of_item_id: reversible.id, created_by: ACTOR } });

        const result = await listLines({ status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, sort_by: "po_date", sort_order: "desc", page: 1, take: 25 }, systemActor);
        expect(result.items[0]!.line).toMatchObject({ ordered_qty: 100, net_received_qty: 40, missing_qty: 10, cancelled_qty: 0, open_qty: 50 });
        expect(result.items[1]!.line).toMatchObject({ ordered_qty: 50, net_received_qty: 0, missing_qty: 0, cancelled_qty: 5, open_qty: 45 });
    });

    test("derives ETA from supplier lead time and falls back for null money snapshots", async () => {
        await seedTwoOrderedPos();
        const result = await listLines({ status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, sort_by: "po_date", sort_order: "desc", page: 1, take: 25 }, systemActor);

        expect(result.items[0]!.line.estimated_arrival_date?.toISOString()).toBe("2026-09-17T00:00:00.000Z");
        expect(result.items[1]!.line.estimated_arrival_date).toBeNull();
        expect(result.items[1]!.line).toMatchObject({ unit_price: 2000, unit_price_idr: 2000, line_total: 100000, line_total_idr: 100000 });
    });

    test("only returns readable categories", async () => {
        await seedTwoOrderedPos();
        await seedPo("import", "PO-LINES-IMP", "ORDERED", "2026-09-10", importSupplierId, [{ rm: RM_A, ordered: 3, price: 1 }]);

        const localOnly = await listLines({ status: "ORDERED", page: 1, take: 25 }, actorWith("purchase:po:local:read"));
        expect(localOnly.items.filter((row) => row.po.slug.startsWith(PREFIX)).every((row) => row.po.category === "LOCAL")).toBe(true);

        const deniedCategory = await listLines({ status: "ORDERED", category: "IMPORT", page: 1, take: 25 }, actorWith("purchase:po:local:read"));
        expect(deniedCategory).toMatchObject({ items: [], total: 0 });

        const none = await listLines({ status: "ORDERED", page: 1, take: 25 }, actorWith());
        expect(none).toMatchObject({ items: [], total: 0 });
    });
});
