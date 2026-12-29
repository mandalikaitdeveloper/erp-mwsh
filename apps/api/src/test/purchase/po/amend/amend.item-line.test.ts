import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import { approveAndClearChoices as approvePurchaseOrder, submitCompleteDraft as submitPurchaseOrder } from "../po-gate.fixture.js";
import { createDraft, detail } from "../../../../modules/application/purchase/po/po.service.js";
import { cancelRemainderForTest } from "../../../fixtures/cancel-remainder.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { amendNowForTest } from "../../../fixtures/revision.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";
import { cleanupItemShipments, seedItemReceipt, seedItemShipment } from "./amend-item.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// S4-1 plan T11 (docs/modules/purchase/po-qc-items BR8, BR11, BR12, BR15, BR18, BR24; AC11, AC27): amend on item
// lines with a line unit. SHR-10: item unit PCS, 1 ROLL = 500 PCS. KA: item unit KG, 1 PACK = 100/3 KG.
const PREFIX = "POAIL-";
const ACTOR = "po-amend-item@test.local";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "po-amend-item-system", role: "superadmin", perms: [], is_system: true, email: ACTOR };
const today = new Date();
const monthDay = (offset: number): Date => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset, 11));
const poDate = monthDay(0);

let supplierS = { id: 0, slug: "" };
let supplierT = { id: 0, slug: "" };
let warehouseId = "";
let shr = { id: "", sku: "", pcs: 0, roll: 0, kg: 0 };
let ka = { id: "", sku: "", kg: 0, pack: 0 };

async function cleanup() {
    for (const supplier of [supplierS, supplierT]) {
        if (supplier.id === 0) continue;
        await cleanupItemShipments(supplier.id);
        const receipts = await prisma.purchaseReceipt.findMany({ where: { po: { supplier_id: supplier.id } }, select: { id: true } });
        await prisma.purchaseReceiptItem.deleteMany({ where: { receipt_id: { in: receipts.map((row) => row.id) } } });
        await prisma.purchaseReceipt.deleteMany({ where: { id: { in: receipts.map((row) => row.id) } } });
    }
    await fixture.cleanup();
    supplierS = { id: 0, slug: "" };
    supplierT = { id: 0, slug: "" };
    if (warehouseId) { await prisma.warehouse.deleteMany({ where: { id: warehouseId } }); warehouseId = ""; }
}

beforeEach(async () => {
    // A failed earlier run can leave rows; scoped by the suite prefix, so the delete is safe.
    const leftovers = await prisma.supplier.findMany({ where: { code: { startsWith: `${PREFIX}S-` } }, select: { id: true } });
    supplierS = { id: leftovers[0]?.id ?? 0, slug: "" };
    supplierT = { id: leftovers[1]?.id ?? 0, slug: "" };
    await cleanup();
    await cleanupUnitFixtures();
    supplierS = await fixture.createSupplier("S");
    supplierT = await fixture.createSupplier("T");
    const shrConversion = await fixture.createConversion("SHR", "PCS", [["PCS", 500, "ROLL", 1]]);
    const shrItem = await fixture.createRm({ sku: `${PREFIX}SHR-10`, unit: "PCS", conversionId: shrConversion.conversionId });
    const kaConversion = await fixture.createConversion("KA", "KG", [["KG", 5000, "PACK", 150]]);
    const kaItem = await fixture.createRm({ sku: `${PREFIX}KA-0.6MM`, unit: "KG", conversionId: kaConversion.conversionId });
    shr = { id: shrItem.id, sku: shrItem.sku, pcs: shrConversion.units.PCS!, roll: shrConversion.units.ROLL!, kg: kaConversion.units.KG! };
    ka = { id: kaItem.id, sku: kaItem.sku, kg: kaConversion.units.KG!, pack: kaConversion.units.PACK! };
    for (const item of [shr, ka]) {
        await fixture.linkSupplier(item.id, supplierS.id, 250);
        await fixture.linkSupplier(item.id, supplierT.id, 250);
    }
    warehouseId = (await prisma.warehouse.create({ data: { slug: `poail-wh-${Date.now()}`, name: "POAIL WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } })).id;
});
afterEach(async () => {
    await cleanup();
    await cleanupUnitFixtures();
});

const line = (item: PoItemRef | { id: string }, unitId: number, qty: number, price: number, extra: Record<string, unknown> = {}) =>
    ({ item_id: item.id, unit_id: unitId, ordered_qty: qty, manual_qty: qty, unit_price: price, allocations: [], ...extra });

async function ordered(lines: unknown[], supplier = supplierS, date = poDate) {
    const draft = await createDraft({
        supplier_slug: supplier.slug, po_date: date, items: lines,
    } as unknown as Parameters<typeof createDraft>[0], system, undefined, ACTOR);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
    const submitted = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, system, ACTOR);
    const approved = await approvePurchaseOrder(draft.slug, { expected_version: submitted.version, expected_exchange_rate_history_id: null }, system, `${ACTOR}.approver`);
    const items = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: draft.slug } }, orderBy: { rm_code_snapshot: "asc" } });
    const row = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true, po_number: true } });
    return { slug: draft.slug, id: row.id, poNumber: row.po_number, version: approved.version, items };
}

// PU3 T31 (N10): a value change is a request that waits for approval; `amend` applies it the way the approve does (the fixture).
const amend = (slug: string, body: Omit<Parameters<typeof amendPurchaseOrder>[1], "idempotency_key">) =>
    amendNowForTest(slug, { idempotency_key: crypto.randomUUID(), ...body }, system, ACTOR);
const storedLine = (id: string) => prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id } });
const ratioOf = (row: { item_unit_ratio_n: { toFixed: () => string } | null; item_unit_ratio_d: { toFixed: () => string } | null }) =>
    `${row.item_unit_ratio_n?.toFixed()}/${row.item_unit_ratio_d?.toFixed()}`;

describe("amend unit change before a shipment (BR24, BR8, AC27)", () => {
    test("AC27: 3 ROLL becomes 1,500 PCS, stores the new ratio, and the audit names the SKU, the item, and both units", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100_000)]);
        const first = po.items[0]!;
        expect(ratioOf(await storedLine(first.id))).toBe("500/1");

        const { data } = await amend(po.slug, {
            expected_version: po.version, reason: "Supplier kirim per pcs",
            items: [{ item_slug: first.slug, unit_id: shr.pcs, ordered_qty: 1500, unit_price: 200 }],
        });

        const stored = await storedLine(first.id);
        expect(stored).toMatchObject({ unit_id: shr.pcs, rm_uom_snapshot: `${PREFIX}PCS` });
        expect(ratioOf(stored)).toBe("1/1");
        expect([stored.ordered_qty.toFixed(2), stored.manual_qty.toFixed(2), stored.line_total?.toFixed(2)]).toEqual(["1500.00", "1500.00", "300000.00"]);
        // The response shows the new unit, the item-unit quantity, and the lock flag (BR18, BR24).
        expect(data.items?.[0]).toMatchObject({ unit: { id: shr.pcs }, item_unit_qty: 1500, unit_locked: false, ordered_qty: 1500 });
        const audit = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        const itemName = (await prisma.item.findUniqueOrThrow({ where: { id: shr.id }, select: { name: true } })).name;
        expect(audit.before).toMatchObject({ items: [{ item_slug: first.slug, sku: shr.sku, item_name: itemName, unit_name: `${PREFIX}ROLL`, unit_price: 100_000, ordered_qty: 3 }] });
        expect(audit.after).toMatchObject({ items: [{ item_slug: first.slug, sku: shr.sku, item_name: itemName, unit_name: `${PREFIX}PCS`, unit_price: 200, ordered_qty: 1500 }] });
        expect(audit.after).not.toHaveProperty("items.0.rm_name");
    });

    test("PCS back to ROLL stores the ratio of the current conversion (500/1)", async () => {
        const po = await ordered([line(shr, shr.pcs, 1500, 200)]);

        await amend(po.slug, { expected_version: po.version, reason: "Kembali ke roll", items: [{ item_slug: po.items[0]!.slug, unit_id: shr.roll, ordered_qty: 3, unit_price: 100_000 }] });

        const stored = await storedLine(po.items[0]!.id);
        expect([stored.unit_id, ratioOf(stored), stored.rm_uom_snapshot]).toEqual([shr.roll, "500/1", `${PREFIX}ROLL`]);
    });

    test("a unit change with the same number still changes the line (3 ROLL to 3 PCS)", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100)]);

        await amend(po.slug, { expected_version: po.version, reason: "Satuan", items: [{ item_slug: po.items[0]!.slug, unit_id: shr.pcs, ordered_qty: 3, unit_price: 100 }] });

        expect((await storedLine(po.items[0]!.id)).unit_id).toBe(shr.pcs);
    });

    test("a unit outside the conversion of the item is refused with 422 on the unit field", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100)]);

        await expect(amend(po.slug, { expected_version: po.version, reason: "Salah", items: [{ item_slug: po.items[0]!.slug, unit_id: shr.kg, ordered_qty: 3, unit_price: 100 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "unit_id"] }] });
        expect((await storedLine(po.items[0]!.id)).unit_id).toBe(shr.roll);
    });

    test("another line of the same item already holds the new unit: 422 on the unit field", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100), line(shr, shr.pcs, 100, 1)]);
        const roll = po.items.find((row) => row.unit_id === shr.roll)!;

        await expect(amend(po.slug, { expected_version: po.version, reason: "Dobel", items: [{ item_slug: roll.slug, unit_id: shr.pcs, ordered_qty: 1500, unit_price: 1 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "unit_id"] }] });
    });

    test("the unit change keeps the Work Order allocation in the item unit and moves only the manual part", async () => {
        const month = poDate.getUTCMonth() + 1;
        const wo = await fixture.createWorkOrder(shr.id, month, poDate.getUTCFullYear(), 2000);
        // 3 ROLL = 1,500 PCS = 1,000 PCS allocated + 1 ROLL manual.
        const po = await ordered([line(shr, shr.roll, 3, 100, { manual_qty: 1, manual_reason: "Stok cadangan", allocations: [{ work_order_id: wo.id, allocated_qty: 1000 }] })]);

        await amend(po.slug, { expected_version: po.version, reason: "Per pcs", items: [{ item_slug: po.items[0]!.slug, unit_id: shr.pcs, ordered_qty: 1500, unit_price: 1 }] });

        const stored = await storedLine(po.items[0]!.id);
        expect([stored.ordered_qty.toFixed(2), stored.manual_qty.toFixed(2)]).toEqual(["1500.00", "500.00"]);
        const allocation = await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item_id: po.items[0]!.id } });
        expect(allocation.allocated_qty.toFixed(2)).toBe("1000.00");

        // A quantity below the allocation leaves a negative manual part: refused on the quantity field.
        await expect(amend(po.slug, { expected_version: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).version, reason: "Kurang", items: [{ item_slug: po.items[0]!.slug, unit_id: shr.roll, ordered_qty: 1, unit_price: 100 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "ordered_qty"] }] });
    });

    test("Q4, BR24: a unit change whose manual quantity has more than 2 decimals is refused with 422 at ordered_qty and writes nothing", async () => {
        const month = poDate.getUTCMonth() + 1;
        const wo = await fixture.createWorkOrder(shr.id, month, poDate.getUTCFullYear(), 2000);
        // 1,500 PCS = 266 PCS manual + 1,234 PCS allocated. In ROLL the manual part is 3 − 1,234 ÷ 500 = 0.532 ROLL.
        const po = await ordered([line(shr, shr.pcs, 1500, 1, { manual_qty: 266, manual_reason: "Stok cadangan", allocations: [{ work_order_id: wo.id, allocated_qty: 1234 }] })]);

        await expect(amend(po.slug, { expected_version: po.version, reason: "Per roll", items: [{ item_slug: po.items[0]!.slug, unit_id: shr.roll, ordered_qty: 3, unit_price: 100 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "ordered_qty"] }] });

        const stored = await storedLine(po.items[0]!.id);
        expect([stored.unit_id, stored.ordered_qty.toFixed(2), stored.manual_qty.toFixed(2)]).toEqual([shr.pcs, "1500.00", "266.00"]);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).version).toBe(po.version);
    });

    test("a line with a cancelled quantity keeps its unit: the cancelled quantity is in the old unit", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100)]);
        const cancelled = await cancelRemainderForTest(po.slug, { expected_version: po.version, reason: "Batal 1", cancellations: [{ item_slug: po.items[0]!.slug, cancel_qty: 1, manual_cancel_qty: 1, allocation_cancellations: [] }] }, system, ACTOR);

        await expect(amend(po.slug, { expected_version: cancelled.version, reason: "Satuan", items: [{ item_slug: po.items[0]!.slug, unit_id: shr.pcs, ordered_qty: 1500, unit_price: 1 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "unit_id"] }] });
    });
});

describe("amend unit change after a shipment or a receipt (BR24, AC27)", () => {
    const unitChange = (po: { slug: string; version: number; items: Array<{ slug: string }> }) =>
        amend(po.slug, { expected_version: po.version, reason: "Satuan", items: [{ item_slug: po.items[0]!.slug, unit_id: shr.pcs, ordered_qty: 1500, unit_price: 200 }] });

    test("AC27: after a shipment of the line the same amend answers 409 PO_LINE_UNIT_LOCKED and writes nothing", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100_000)]);
        await seedItemShipment({ poId: po.id, poItemId: po.items[0]!.id }, 3);

        await expect(unitChange(po)).rejects.toMatchObject({ statusCode: 409, code: "PO_LINE_UNIT_LOCKED" });

        const stored = await storedLine(po.items[0]!.id);
        expect([stored.unit_id, ratioOf(stored), stored.ordered_qty.toFixed(2)]).toEqual([shr.roll, "500/1", "3.00"]);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).version).toBe(po.version);
        expect(await prisma.purchaseOrderChange.count({ where: { po: { slug: po.slug }, type: "AMENDED" } })).toBe(0);
    });

    test("a receipt of the line locks the unit too", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100_000)]);
        const version = await seedItemReceipt({ poId: po.id, poItemId: po.items[0]!.id, warehouseId }, 1);

        await expect(unitChange({ ...po, version })).rejects.toMatchObject({ statusCode: 409, code: "PO_LINE_UNIT_LOCKED" });
    });

    test("a shipment of another line does not lock this line", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100_000), line(ka, ka.kg, 10, 50)]);
        const kaLine = po.items.find((row) => row.item_id === ka.id)!;
        const shrLine = po.items.find((row) => row.item_id === shr.id)!;
        await seedItemShipment({ poId: po.id, poItemId: kaLine.id }, 10);

        await amend(po.slug, { expected_version: po.version, reason: "Satuan", items: [{ item_slug: shrLine.slug, unit_id: shr.pcs, ordered_qty: 1500, unit_price: 200 }] });

        expect((await storedLine(shrLine.id)).unit_id).toBe(shr.pcs);
    });

    test("a price and quantity amend on a shipped line without a unit change still passes, and the same unit is no change", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100_000)]);
        await seedItemShipment({ poId: po.id, poItemId: po.items[0]!.id }, 1);

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Nego", items: [{ item_slug: po.items[0]!.slug, unit_id: shr.roll, ordered_qty: 4, unit_price: 90_000 }] });

        expect(data.items?.[0]).toMatchObject({ ordered_qty: 4, unit_price: 90_000, unit_locked: true });
        expect(ratioOf(await storedLine(po.items[0]!.id))).toBe("500/1");
    });

    test("the detail sends unit_locked on each item line: false before, true after the first shipment", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100_000), line(ka, ka.kg, 10, 50)]);
        const shrLine = po.items.find((row) => row.item_id === shr.id)!;
        expect((await detail(po.slug, system)).items?.map((row) => row.unit_locked)).toEqual([false, false]);

        await seedItemShipment({ poId: po.id, poItemId: shrLine.id }, 1);

        const lines = (await detail(po.slug, system)).items ?? [];
        expect(lines.map((row) => [row.item?.id === shr.id, row.unit_locked])).toEqual(expect.arrayContaining([[true, true], [false, false]]));
    });

    test("L381: a shipment save commits while the amend waits for the PO row; the amend reads the shipment after its lock and answers 409", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100_000)]);
        const observer = new Client({ connectionString: process.env.DATABASE_URL });
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        await observer.connect();
        await holder.connect();
        let held = true;
        let pending: ReturnType<typeof unitChange> | null = null;
        try {
            // The holder acts as a shipment save: it holds the PO row (tracking takes `lockPurchaseOrder` first).
            await holder.query("BEGIN");
            await holder.query('SELECT id FROM "purchase_orders" WHERE slug = $1 FOR UPDATE', [po.slug]);
            const holderPid = (await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
            pending = unitChange(po);
            pending.catch(() => undefined);
            for (let attempt = 0; attempt < 100; attempt += 1) {
                const waiting = (await observer.query<{ waiting: boolean }>(
                    "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND $1 = ANY(pg_blocking_pids(pid))) AS waiting", [holderPid],
                )).rows[0]?.waiting;
                if (waiting) break;
                if (attempt === 99) throw new Error("the amend never waited on the PO row");
                await Bun.sleep(20);
            }
            const shipmentId = crypto.randomUUID();
            await holder.query(
                "INSERT INTO purchase_tracking_shipments (id, slug, po_id, transport_method, created_by, updated_by, updated_at) VALUES ($1, $2, $3, 'SEA', 'race', 'race', NOW())",
                [shipmentId, `ship-${shipmentId}`, po.id],
            );
            await holder.query(
                "INSERT INTO purchase_tracking_shipment_items (id, shipment_id, po_id, po_item_id, quantity, updated_at) VALUES ($1, $2, $3, $4, 3, NOW())",
                [crypto.randomUUID(), shipmentId, po.id, po.items[0]!.id],
            );
            await holder.query("COMMIT");
            held = false;

            await expect(pending).rejects.toMatchObject({ statusCode: 409, code: "PO_LINE_UNIT_LOCKED" });
            expect((await storedLine(po.items[0]!.id)).unit_id).toBe(shr.roll);
        } finally {
            if (held) await holder.query("ROLLBACK").catch(() => undefined);
            await holder.end().catch(() => undefined);
            await observer.end().catch(() => undefined);
            await pending?.catch(() => undefined);
        }
    }, 15_000);
});

describe("amend quantity on item lines (BR15, BR8)", () => {
    test("BR15: a quantity whose item-unit value has more than 2 decimals is refused with 422 and nothing is rounded", async () => {
        // 3 PACK = 100 KG; 4 PACK = 133.333... KG.
        const po = await ordered([line(ka, ka.pack, 3, 1000), line(shr, shr.pcs, 10, 1)]);
        const kaLine = po.items.find((row) => row.item_id === ka.id)!;

        await expect(amend(po.slug, { expected_version: po.version, reason: "Tambah", items: [{ item_slug: kaLine.slug, ordered_qty: 4 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "ordered_qty"] }] });
        expect((await storedLine(kaLine.id)).ordered_qty.toFixed(2)).toBe("3.00");

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Tambah", items: [{ item_slug: kaLine.slug, ordered_qty: 6 }] });
        expect(data.items?.find((row) => row.slug === kaLine.slug)).toMatchObject({ ordered_qty: 6, item_unit_qty: 200 });
    });

    test("BR15 on a unit change: 1 PACK = 33.33... KG is refused on the quantity field", async () => {
        const po = await ordered([line(ka, ka.kg, 100, 10)]);

        await expect(amend(po.slug, { expected_version: po.version, reason: "Pack", items: [{ item_slug: po.items[0]!.slug, unit_id: ka.pack, ordered_qty: 1, unit_price: 1000 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "ordered_qty"] }] });
        expect((await storedLine(po.items[0]!.id)).unit_id).toBe(ka.kg);
    });

    test("BR8: a quantity amend keeps the frozen ratio after the conversion changes", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100)]);
        await prisma.unitConversionLevel.updateMany({ where: { conversion: { name: `${PREFIX}SHR` } }, data: { parent_quantity: 400 } });

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Tambah", items: [{ item_slug: po.items[0]!.slug, ordered_qty: 4 }] });

        expect(ratioOf(await storedLine(po.items[0]!.id))).toBe("500/1");
        expect(data.items?.[0]).toMatchObject({ ordered_qty: 4, item_unit_qty: 2000, item_unit_ratio: { n: "500", d: "1" } });
    });

    // KA: 1 PACK = 100/3 KG. A cut past the manual quantity moves to the item unit in exact ratio math (BR8, BR15).
    test("BE1-b5-F1: a 0.01 PACK cut past the manual quantity would take 1/3 KG from the allocation and is refused with 422 on the quantity", async () => {
        const wo = await fixture.createWorkOrder(ka.id, poDate.getUTCMonth() + 1, poDate.getUTCFullYear(), 400);
        // 6 PACK = 200 KG = 100 KG allocated + 3 PACK (100 KG) manual.
        const po = await ordered([line(ka, ka.pack, 6, 1000, { manual_qty: 3, manual_reason: "Stok cadangan", allocations: [{ work_order_id: wo.id, allocated_qty: 100 }] })]);
        const kaLine = po.items[0]!;
        // 0.01 PACK of the manual quantity is cancelled, so 2.99 PACK of it is still active.
        await prisma.purchaseOrderItem.update({ where: { id: kaLine.id }, data: { cancelled_qty: 0.01 } });

        // 6 → 3 PACK cuts 2.99 PACK of manual, then 0.01 PACK (= 1/3 KG) of the allocation.
        await expect(amend(po.slug, { expected_version: po.version, reason: "Kurangi", items: [{ item_slug: kaLine.slug, ordered_qty: 3 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "ordered_qty"] }] });

        const stored = await storedLine(kaLine.id);
        const allocation = await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item_id: kaLine.id } });
        expect([stored.ordered_qty.toFixed(2), stored.manual_qty.toFixed(2), allocation.allocated_qty.toFixed(2)]).toEqual(["6.00", "3.00", "100.00"]);
    });

    test("BE1-b5-F1: a 3 PACK cut (= 100 KG) of an allocated line passes and lowers the allocation by exactly 100 KG", async () => {
        const wo = await fixture.createWorkOrder(ka.id, poDate.getUTCMonth() + 1, poDate.getUTCFullYear(), 400);
        const po = await ordered([line(ka, ka.pack, 6, 1000, { manual_qty: 0, allocations: [{ work_order_id: wo.id, allocated_qty: 200 }] })]);
        const kaLine = po.items[0]!;

        await amend(po.slug, { expected_version: po.version, reason: "Kurangi", items: [{ item_slug: kaLine.slug, ordered_qty: 3 }] });

        const stored = await storedLine(kaLine.id);
        const allocation = await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item_id: kaLine.id } });
        expect([stored.ordered_qty.toFixed(2), stored.manual_qty.toFixed(2), allocation.allocated_qty.toFixed(2)]).toEqual(["3.00", "0.00", "100.00"]);
    });

    test("a cut takes the manual quantity first, then the allocation, counted in the item unit", async () => {
        const month = poDate.getUTCMonth() + 1;
        const wo = await fixture.createWorkOrder(shr.id, month, poDate.getUTCFullYear(), 2000);
        // 3 ROLL = 1,500 PCS = 1,000 PCS allocated + 1 ROLL manual.
        const po = await ordered([line(shr, shr.roll, 3, 100, { manual_qty: 1, manual_reason: "Stok cadangan", allocations: [{ work_order_id: wo.id, allocated_qty: 1000 }] })]);

        // 3 → 1.5 ROLL: 0.5 ROLL out of the manual 1 ROLL; the allocation stays.
        await amend(po.slug, { expected_version: po.version, reason: "Kurangi", items: [{ item_slug: po.items[0]!.slug, ordered_qty: 2.5 }] });
        let stored = await storedLine(po.items[0]!.id);
        expect([stored.ordered_qty.toFixed(2), stored.manual_qty.toFixed(2)]).toEqual(["2.50", "0.50"]);

        // 2.5 → 1.5 ROLL: 0.5 ROLL manual, then 0.5 ROLL = 250 PCS of the allocation.
        const version = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).version;
        await amend(po.slug, { expected_version: version, reason: "Kurangi lagi", items: [{ item_slug: po.items[0]!.slug, ordered_qty: 1.5 }] });
        stored = await storedLine(po.items[0]!.id);
        const allocation = await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item_id: po.items[0]!.id } });
        expect([stored.ordered_qty.toFixed(2), stored.manual_qty.toFixed(2), allocation.allocated_qty.toFixed(2)]).toEqual(["1.50", "0.00", "750.00"]);
    });
});

describe("amend master price sync on item lines (BR12)", () => {
    test("a line in another unit than the item unit refuses a sync request with 422 on the sync field", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100_000)]);

        await expect(amend(po.slug, { expected_version: po.version, reason: "Harga", items: [{ item_slug: po.items[0]!.slug, unit_price: 120_000, sync_master_price: true }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "sync_master_price"] }] });
        const master = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: shr.id, supplier_id: supplierS.id } });
        expect(master.unit_price.toFixed(2)).toBe("250.00");
    });

    test("a unit change to the item unit with a sync writes the item_suppliers price of the PO supplier only", async () => {
        const po = await ordered([line(shr, shr.roll, 3, 100_000)]);

        await amend(po.slug, { expected_version: po.version, reason: "Per pcs", items: [{ item_slug: po.items[0]!.slug, unit_id: shr.pcs, ordered_qty: 1500, unit_price: 300, sync_master_price: true }] });

        const rows = await prisma.itemSupplier.findMany({ where: { item_id: shr.id }, orderBy: { supplier_id: "asc" } });
        expect(rows.map((row) => [row.supplier_id === supplierS.id, row.unit_price.toFixed(2)])).toEqual([[true, "300.00"], [false, "250.00"]]);
    });
});

describe("amend date move and the active PO of an item (BR11, AC11)", () => {
    test("AC11: a PO moved to a month where another PO holds the item is refused with 422 on po_date and the active PO number", async () => {
        // The rule skips a MANUAL PO, so both lines draw from Work Orders. The second PO holds two WO months, so it is free to move.
        const current = monthDay(0);
        const previous = monthDay(-1);
        const woNow = await fixture.createWorkOrder(shr.id, current.getUTCMonth() + 1, current.getUTCFullYear(), 2000);
        const woBefore = await fixture.createWorkOrder(shr.id, previous.getUTCMonth() + 1, previous.getUTCFullYear(), 2000);
        const first = await ordered([line(shr, shr.pcs, 100, 1, { manual_qty: 0, allocations: [{ work_order_id: woNow.id, allocated_qty: 100 }] })], supplierS, current);
        // A PO date after the current month is refused at the draft (BR3), so the second PO sits in the month before.
        const second = await ordered([line(shr, shr.pcs, 100, 1, { manual_qty: 0, allocations: [{ work_order_id: woBefore.id, allocated_qty: 50 }, { work_order_id: woNow.id, allocated_qty: 50 }] })], supplierT, previous);

        let error: unknown;
        await amend(second.slug, { expected_version: second.version, reason: "Pindah bulan", po_date: monthDay(0).toISOString().slice(0, 10) }).catch((caught: unknown) => { error = caught; });

        expect(error).toMatchObject({ statusCode: 422, details: [{ path: ["po_date"] }] });
        expect(String((error as Error).message)).toContain(first.poNumber ?? first.slug);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: second.slug } })).version).toBe(second.version);
    });
});
