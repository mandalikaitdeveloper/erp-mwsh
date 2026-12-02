import { afterAll, beforeEach, afterEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import { approvePurchaseOrderData, completeDraftForGate, submitPurchaseOrderData } from "./po-gate.fixture.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../forecast/sign-off/sign-off.fixtures.js";

// T7 (BR2, BR3): the PO date of a draft is checked at save and at publish. A WO-locked PO keeps the
// WO month (AC2, AC4, AC29); a free PO accepts any month up to the current business month (AC5–AC7,
// AC31). The clock is fixed: the suite must not depend on the wall clock (plan N5).

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `dr-${RUN}-`;
const RM_OCT = `${PREFIX}oct`;
const RM_NOV = `${PREFIX}nov`;
const CODE = `DR${RUN}`.slice(0, 15);
const ACTOR = "date-rule@test.local";
const SUBMITTER = "date-rule-submitter@test.local";
const APPROVER = "date-rule-approver@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const NOVEMBER_25 = new Date("2026-11-25T03:00:00Z");

let supplierId = 0;
let octoberWorkOrder = 0;
let novemberWorkOrder = 0;

async function cleanup(): Promise<void> {
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } })).map((po) => po.id);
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
    await prisma.purchaseDocumentSequence.deleteMany({ where: { document_type: "PO", period_key: { in: ["202610", "202611"] } } });
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: "POL", period_key: { in: ["20261031", "20261126"] } } });
}

beforeEach(async () => {
    setSystemTime(NOVEMBER_25);
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: `${PREFIX}sup`, name: `DR ${RUN}`, source: "LOCAL", currency: "IDR" } });
    supplierId = supplier.id;
    for (const id of [RM_OCT, RM_NOV]) {
        await prisma.rawMaterial.create({ data: { id, slug: id, barcode: id, name: `RM ${id}`, is_others: false } });
        await prisma.supplierMaterial.create({ data: { supplier_id: supplierId, currency: "IDR", raw_material_id: id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    }
    const october = await prisma.rMWorkOrder.create({ data: { rm_id: RM_OCT, month: 10, year: 2026, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR } });
    const november = await prisma.rMWorkOrder.create({ data: { rm_id: RM_NOV, month: 11, year: 2026, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR } });
    await releaseUnitsOf([october.id, november.id]);
    octoberWorkOrder = october.id;
    novemberWorkOrder = november.id;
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
const manualLine = (rm: string, qty = 5) => ({
    rm_slug: rm, ordered_qty: qty, manual_qty: qty, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [],
});
type DraftLine = ReturnType<typeof woLine> | ReturnType<typeof manualLine>;
const draftBody = (poDate: string, items: DraftLine[]) => ({
    supplier_slug: `${PREFIX}sup`, po_date: new Date(`${poDate}T00:00:00Z`), items,
});
const dayOf = (value: Date | null | undefined): string | null => (value ? value.toISOString().slice(0, 10) : null);

describe("T7 PO date rule at draft save", () => {
    test("AC2: a November date on a draft whose only WO is October gives 422 on po_date", async () => {
        const error = await createDraft(draftBody("2026-11-25", [woLine(RM_OCT, octoberWorkOrder)]) as never, system, undefined, ACTOR)
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string; details: unknown });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Tanggal PO harus di bulan WO (Oktober 2026)");
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal PO harus di bulan WO (Oktober 2026)" }]);
    });

    test("AC4: one October WO line plus one manual line still locks the date to October", async () => {
        const error = await createDraft(draftBody("2026-11-02", [woLine(RM_OCT, octoberWorkOrder), manualLine(RM_NOV)]) as never, system, undefined, ACTOR)
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Tanggal PO harus di bulan WO (Oktober 2026)");
    });

    test("AC5: a manual draft keeps a past date", async () => {
        const draft = await createDraft(draftBody("2026-09-10", [manualLine(RM_NOV)]) as never, system, undefined, ACTOR);

        expect(dayOf(draft.po_date)).toBe("2026-09-10");
    });

    test("AC6: a manual draft rejects a date in a month after the current business month", async () => {
        const error = await createDraft(draftBody("2026-12-01", [manualLine(RM_NOV)]) as never, system, undefined, ACTOR)
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Tanggal PO tidak boleh di bulan setelah bulan berjalan");
    });

    test("AC7: WOs of two months make a free PO that accepts a past date", async () => {
        const draft = await createDraft(
            draftBody("2026-09-30", [woLine(RM_OCT, octoberWorkOrder), woLine(RM_NOV, novemberWorkOrder)]) as never,
            system, undefined, ACTOR,
        );

        expect(dayOf(draft.po_date)).toBe("2026-09-30");
    });

    test("AC31: at 2026-12-01 01:00 WIB a December date is in the current business month", async () => {
        setSystemTime(new Date("2026-11-30T18:00:00Z"));

        const draft = await createDraft(draftBody("2026-12-01", [manualLine(RM_NOV)]) as never, system, undefined, ACTOR);

        expect(dayOf(draft.po_date)).toBe("2026-12-01");
    });
});

describe("T7 PO date rule at publish", () => {
    test("AC29: submit of an October-WO draft dated November gives 422 on po_date and leaves the status DRAFT", async () => {
        const draft = await createDraft(draftBody("2026-10-31", [woLine(RM_OCT, octoberWorkOrder)]) as never, system, undefined, ACTOR);
        await completeDraftForGate(draft.slug);
        // A draft made before this change: the stored date is outside the WO month.
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { po_date: new Date("2026-11-10T00:00:00Z") } });

        const error = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, SUBMITTER)
            .then(() => null, (reason: unknown) => reason as { statusCode: number; message: string; details: unknown });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toBe("Tanggal PO harus di bulan WO (Oktober 2026)");
        expect(error?.details).toEqual([{ path: ["po_date"], message: "Tanggal PO harus di bulan WO (Oktober 2026)" }]);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { status: true, version: true } });
        expect(stored).toEqual({ status: "DRAFT", version: 1 });
    });

    // po-number-format BR1, BR3, BR16: approve gives the POL number of the PO date; the old monthly PO
    // sequence row stays as history and nothing reads or writes it.
    test("AC1: approve of an October-dated draft gives POL20261031001 and its registry row; the old 202610 row is not read", async () => {
        await prisma.purchaseDocumentSequence.create({ data: { document_type: "PO", period_key: "202610", next_value: 13 } });
        const draft = await createDraft(draftBody("2026-10-31", [woLine(RM_OCT, octoberWorkOrder)]) as never, system, undefined, ACTOR);
        await completeDraftForGate(draft.slug);
        const submitted = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, SUBMITTER);

        const ordered = await approvePurchaseOrderData(draft.slug, { expected_version: submitted.version }, system, APPROVER);

        expect(ordered.po_number).toBe("POL20261031001");
        expect(ordered.po_number).toHaveLength(14);
        const registry = await prisma.purchaseOrderNumber.findUnique({ where: { po_number: "POL20261031001" } });
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } });
        expect(registry).toMatchObject({ po_id: stored.id, current_po_id: stored.id, retired_at: null, series_key: "POL:20261031", series_value: 1 });
        const sequence = await prisma.purchaseOrderNumberSequence.findUnique({ where: { prefix_period_key: { prefix: "POL", period_key: "20261031" } } });
        expect(sequence?.last_value).toBe(1);
        const oldSequence = await prisma.purchaseDocumentSequence.findUnique({ where: { document_type_period_key: { document_type: "PO", period_key: "202610" } } });
        expect(oldSequence?.next_value).toBe(13);
    });

    test("AC2: a WO draft dated 2026-11-26 gives POL20261126001; the old 202611 next_value 124 stays", async () => {
        await prisma.purchaseDocumentSequence.create({ data: { document_type: "PO", period_key: "202611", next_value: 124 } });
        const draft = await createDraft(draftBody("2026-11-26", [woLine(RM_NOV, novemberWorkOrder)]) as never, system, undefined, ACTOR);
        await completeDraftForGate(draft.slug);
        const submitted = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, SUBMITTER);

        const ordered = await approvePurchaseOrderData(draft.slug, { expected_version: submitted.version }, system, APPROVER);

        expect(ordered.po_number).toBe("POL20261126001");
        const oldSequence = await prisma.purchaseDocumentSequence.findUnique({ where: { document_type_period_key: { document_type: "PO", period_key: "202611" } } });
        expect(oldSequence?.next_value).toBe(124);
    });
});
