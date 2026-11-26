import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import prisma from "../../../config/prisma.js";
import { createDraft, detail } from "../../../modules/application/purchase/po/po.service.js";
import { amendPurchaseOrder } from "../../../modules/application/purchase/po/amend/amend.service.js";
import { approvePurchaseOrderData, completeDraftForGate, submitPurchaseOrderData } from "./po-gate.fixture.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../forecast/sign-off/sign-off.fixtures.js";

// T11 (BR2, BR3, BR6, BR11, BR12): the detail read carries the number change block, the PO date
// rule, the retired numbers, and the AMENDED timeline sides. The clock is fixed, so the current
// business month and the generated numbers are deterministic.

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `pdn-${RUN}-`;
const RM_OCT = `${PREFIX}oct`;
const RM_MIX = `${PREFIX}mix`;
const RM_FREE = `${PREFIX}free`;
const CODE = `PN${RUN}`.slice(0, 15);
const ACTOR = "detail-number@test.local";
const EDITOR = "detail-number-editor@test.local";
const SUBMITTER = "detail-number-submitter@test.local";
const APPROVER = "detail-number-approver@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const NOVEMBER_25 = new Date("2026-11-25T03:00:00Z");

let supplierId = 0;
let warehouseId = "";
let woOct = 0;
let woMixOct = 0;
let woMixNov = 0;

const isoDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const dayOf = (value: Date | null | undefined): string | null => (value ? value.toISOString().slice(0, 10) : null);

async function cleanup(): Promise<void> {
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } })).map((po) => po.id);
    await prisma.qCIncoming.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseReceipt.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: CODE } });
    if (warehouseId) {
        await prisma.warehouse.deleteMany({ where: { id: warehouseId } });
        warehouseId = "";
    }
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, EDITOR, SUBMITTER, APPROVER] } } });
    await prisma.purchaseDocumentSequence.deleteMany({ where: { document_type: "PO", period_key: { in: ["202609", "202610", "202611", "202612"] } } });
}

beforeEach(async () => {
    setSystemTime(NOVEMBER_25);
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: `${PREFIX}sup`, name: `PN ${RUN}`, source: "LOCAL", currency: "IDR" } });
    supplierId = supplier.id;
    for (const id of [RM_OCT, RM_MIX, RM_FREE]) {
        await prisma.rawMaterial.create({ data: { id, slug: id, barcode: id, name: `RM ${id}`, is_others: false } });
        await prisma.supplierMaterial.create({ data: { supplier_id: supplierId, currency: "IDR", raw_material_id: id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    }
    const warehouse = await prisma.warehouse.create({ data: { slug: `${PREFIX}wh`, name: `PN ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    warehouseId = warehouse.id;
    const workOrder = async (rmId: string, month: number, year: number): Promise<number> => (await prisma.rMWorkOrder.create({
        data: { rm_id: rmId, month, year, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    })).id;
    woOct = await workOrder(RM_OCT, 10, 2026);
    woMixOct = await workOrder(RM_MIX, 10, 2026);
    woMixNov = await workOrder(RM_MIX, 11, 2026);
    await releaseUnitsOf([woOct, woMixOct, woMixNov]);
});

afterEach(async () => {
    await cleanupUnitFixtures();
    await cleanup();
    setSystemTime();
});
afterAll(() => { setSystemTime(); });

const woLine = (rm: string, workOrder: number, qty = 60) => ({
    rm_slug: rm, ordered_qty: qty, manual_qty: 0, unit_price: 1000,
    allocations: [{ work_order_id: workOrder, allocated_qty: qty }],
});
const mixLine = (rm: string, allocations: Array<[number, number]>) => ({
    rm_slug: rm, ordered_qty: allocations.reduce((sum, [, qty]) => sum + qty, 0), manual_qty: 0, unit_price: 1000,
    allocations: allocations.map(([work_order_id, allocated_qty]) => ({ work_order_id, allocated_qty })),
});
const manualLine = (rm: string, qty = 5) => ({
    rm_slug: rm, ordered_qty: qty, manual_qty: qty, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [],
});
type DraftLine = ReturnType<typeof woLine> | ReturnType<typeof mixLine> | ReturnType<typeof manualLine>;

async function orderedPo(poDate: Date, items: DraftLine[]): Promise<{ id: string; slug: string; version: number; po_number: string | null }> {
    const draft = await createDraft({ supplier_slug: `${PREFIX}sup`, po_date: poDate, items } as never, system, undefined, ACTOR);
    await completeDraftForGate(draft.slug);
    const submitted = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, SUBMITTER);
    await approvePurchaseOrderData(draft.slug, { expected_version: submitted.version }, system, APPROVER);
    const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true, version: true, po_number: true } });
    return { slug: draft.slug, ...stored };
}

const amend = (slug: string, body: Parameters<typeof amendPurchaseOrder>[1]) => amendPurchaseOrder(slug, body, system, EDITOR);

async function addQcIncoming(poId: string, status: "AWAITING_RECEIPT" | "CANCELLED" = "AWAITING_RECEIPT"): Promise<void> {
    await prisma.qCIncoming.create({ data: {
        slug: `${PREFIX}incoming-${status.toLowerCase()}`, incoming_number: `${PREFIX}INC-${status}`.slice(0, 30),
        po_id: poId, qc_warehouse_id: warehouseId, status,
        sj_number: `${PREFIX}SJ`, sj_date: isoDate("2026-11-10"), created_by: ACTOR, created_by_id: ACTOR,
        // The cancel check requires the three fields together.
        ...(status === "CANCELLED" ? { cancel_reason: "Batal", cancelled_by: ACTOR, cancelled_at: new Date() } : {}),
    } });
}

async function addReceipt(poId: string): Promise<void> {
    await prisma.purchaseReceipt.create({ data: {
        slug: `${PREFIX}receipt`, receipt_number: `${PREFIX}RCP`.slice(0, 20), po_id: poId, warehouse_id: warehouseId,
        type: "RECEIPT", receipt_date: isoDate("2026-11-09"), idempotency_key: crypto.randomUUID(),
        request_hash: "a".repeat(64), po_version: 1, created_by: ACTOR,
    } });
}

describe("detail — number_change_block (BR6)", () => {
    test("an ORDERED PO with no receipt and no QC incoming allows the change", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_FREE)]);

        const data = await detail(po.slug, system);

        expect(data.number_change_block).toBeNull();
        expect(ResponsePurchaseOrderSchema.parse(data).number_change_block).toBeNull();
    });

    test("a cancelled QC incoming no longer blocks the change", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_FREE)]);
        await addQcIncoming(po.id, "CANCELLED");

        expect((await detail(po.slug, system)).number_change_block).toBeNull();
    });

    test("an active QC incoming blocks the change", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_FREE)]);
        await addQcIncoming(po.id, "AWAITING_RECEIPT");

        expect((await detail(po.slug, system)).number_change_block).toBe("HAS_QC_INCOMING");
    });

    test("a purchase receipt blocks the change and wins over an incoming", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_FREE)]);
        await addQcIncoming(po.id, "AWAITING_RECEIPT");
        await addReceipt(po.id);

        expect((await detail(po.slug, system)).number_change_block).toBe("HAS_RECEIPT");
    });

    test("a DRAFT and a PARTIALLY_RECEIVED PO report the status block", async () => {
        const draft = await createDraft({ supplier_slug: `${PREFIX}sup`, po_date: isoDate("2026-11-03"), items: [manualLine(RM_FREE)] } as never, system, undefined, ACTOR);
        const po = await orderedPo(isoDate("2026-11-04"), [manualLine(RM_FREE)]);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "PARTIALLY_RECEIVED" } });

        expect((await detail(draft.slug, system)).number_change_block).toBe("STATUS");
        expect((await detail(po.slug, system)).number_change_block).toBe("STATUS");
    });
});

describe("detail — po_date_rule (BR2, BR3)", () => {
    test("a PO whose lines draw from one WO month is locked to that month", async () => {
        const po = await orderedPo(isoDate("2026-10-15"), [woLine(RM_OCT, woOct)]);

        expect((await detail(po.slug, system)).po_date_rule).toEqual({ kind: "WO_MONTH", month: 10, year: 2026 });
    });

    test("a free PO accepts every month up to the current business month", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_FREE)]);

        expect((await detail(po.slug, system)).po_date_rule).toEqual({ kind: "UP_TO_MONTH", month: 11, year: 2026 });
    });

    test("lines from two WO months give the up-to-current-month rule", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [mixLine(RM_MIX, [[woMixOct, 20], [woMixNov, 20]])]);

        expect((await detail(po.slug, system)).po_date_rule).toEqual({ kind: "UP_TO_MONTH", month: 11, year: 2026 });
    });
});

describe("detail — retired_po_numbers (BR11)", () => {
    test("every replaced number is kept, oldest first, and the current number is not listed", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_FREE)]);
        expect(po.po_number).toBe("PO-202611-000001");
        const october = await amend(po.slug, { expected_version: po.version, reason: "PO Open Oktober", po_date: "2026-10-15" });
        expect(october.data.po_number).toBe("PO-202610-000001");
        const september = await amend(po.slug, { expected_version: october.data.version, reason: "PO Open September", po_date: "2026-09-20" });
        expect(september.data.po_number).toBe("PO-202609-000001");

        const data = await detail(po.slug, system);

        expect(data.po_number).toBe("PO-202609-000001");
        expect(data.retired_po_numbers).toEqual(["PO-202611-000001", "PO-202610-000001"]);
        expect(ResponsePurchaseOrderSchema.parse(data).retired_po_numbers).toEqual(["PO-202611-000001", "PO-202610-000001"]);
    });

    test("a PO that was never renumbered has an empty list", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_FREE)]);

        expect((await detail(po.slug, system)).retired_po_numbers).toEqual([]);
    });

    test("the AMENDED timeline entry carries the old and the new date and number", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [manualLine(RM_FREE)]);
        await amend(po.slug, { expected_version: po.version, reason: "PO Open Oktober", po_date: "2026-10-15" });

        const data = await detail(po.slug, system);
        const amended = data.timeline?.find((row) => row.type === "AMENDED");

        if (!amended || amended.type !== "AMENDED") throw new Error("Expected an AMENDED timeline entry");
        expect([amended.reason, amended.actor]).toEqual(["PO Open Oktober", EDITOR]);
        expect([dayOf(amended.before.po_date), dayOf(amended.after.po_date)]).toEqual(["2026-11-03", "2026-10-15"]);
        expect([amended.before.po_number, amended.after.po_number]).toEqual(["PO-202611-000001", "PO-202610-000001"]);
        expect(dayOf(data.po_date)).toBe("2026-10-15");
    });
});
