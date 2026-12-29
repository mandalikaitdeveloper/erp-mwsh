import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { createDraft } from "../../../../modules/application/purchase/po/po.service.js";
import type { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { amendNowForTest } from "../../../fixtures/revision.js";
import { unitsOfWorkOrders } from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { approvePurchaseOrderData, completeDraftForGate, submitPurchaseOrderData } from "../po-gate.fixture.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupRecommendationStages, setRecommendationStage } from "../../../fixtures/recommendation-units.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";
import { holdRows, whileHeld } from "../recommendation-approval/recommendation-approval.fixtures.js";

// T40 (be-approve): BR26 in the amend of a PO date (README BR26, AC34, AC34b; flow.md → Mixing the two flows). A PO line that holds a
// Recommendation allocation is outside the one-active-PO-per-item-per-month rule, on both sides of the check. The ordinary PO is
// made through the draft, submit, and approve services; its allocations then get a Recommendation APPROVER row, as the approve
// writes them. The clock is fixed to December 2026, as in `amend.number.test.ts`.
const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `ar-${RUN}-`;
const CODE = `AR${RUN}`.slice(0, 12);
const ACTOR = "amend-rec-fixture@test.local";
const EDITOR = "amend-rec-editor@test.local";
const SUBMITTER = "amend-rec-submitter@test.local";
const APPROVER = "amend-rec-approver@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const FIXED_NOW = new Date("2026-12-10T03:00:00Z");
const fixture = poItemFixture(PREFIX);

let item: PoItemRef = { id: "", sku: "", unitId: 0 };
let woSep = 0;
let woOct = 0;
let woNov = 0;

const isoDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const dayOf = (value: Date | string): string => new Date(value).toISOString().slice(0, 10);

async function cleanup(): Promise<void> {
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: { startsWith: CODE } } }, select: { id: true } })).map((po) => po.id);
    await prisma.qCIncoming.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderRevision.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    // The registry rows go with their PO (cascade); the delete guard refuses a direct delete (L290).
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: CODE } } });
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL"] }, period_key: { startsWith: "202" } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, EDITOR] } } });
}

beforeEach(async () => {
    setSystemTime(FIXED_NOW);
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: `${PREFIX}sup`, name: `AR ${RUN}`, source: "LOCAL", currency: "IDR" } });
    item = await fixture.createItem(`${PREFIX}mix`);
    await fixture.linkSupplier(item.id, supplier.id, 1000);
    woSep = (await fixture.createWorkOrder(item.id, 9, 2026, 100)).id;
    woOct = (await fixture.createWorkOrder(item.id, 10, 2026, 100)).id;
    woNov = (await fixture.createWorkOrder(item.id, 11, 2026, 100)).id;
});

afterEach(async () => {
    await cleanupUnitFixtures();
    await cleanup();
    // The allocations are gone now, so the APPROVER rows of the stage fixture can go.
    await cleanupRecommendationStages();
    setSystemTime();
});

/** One PO line that draws from several Work Orders (one line per item, so the months live on the allocations). */
const mixLine = (allocations: Array<[number, number]>) => ({
    item_id: item.id, unit_id: item.unitId, ordered_qty: allocations.reduce((sum, [, qty]) => sum + qty, 0), manual_qty: 0, unit_price: 1000,
    allocations: allocations.map(([work_order_id, allocated_qty]) => ({ work_order_id, allocated_qty })),
});

/** A local PO through draft, submit, and approve: an ORDERED PO with the automatic number of its PO date. */
async function orderedPo(poDate: Date, allocations: Array<[number, number]>): Promise<{ id: string; slug: string; version: number }> {
    const draft = await createDraft({ supplier_slug: `${PREFIX}sup`, po_date: poDate, items: [mixLine(allocations)] } as never, system, undefined, ACTOR);
    await completeDraftForGate(draft.slug);
    const submitted = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, SUBMITTER);
    const approved = await approvePurchaseOrderData(draft.slug, { expected_version: submitted.version }, system, APPROVER);
    const { id } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } });
    return { id, slug: approved.slug, version: approved.version };
}

/** Gives the allocations of a PO an APPROVER row and a Priority, as the approve writes them (BR11, BR12): its lines become Recommendation lines. */
async function makeRecommendation(poId: string): Promise<void> {
    const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item: { po_id: poId } }, select: { id: true, po_item_id: true, work_order_id: true }, orderBy: { work_order_id: "asc" } });
    // PU2 BR12, D2: one Recommendation allocation per line. The newest allocation (highest WO id) of each line carries the link.
    const marked = [...new Map(allocations.map((row) => [row.po_item_id, row.id])).values()];
    const workOrders = await prisma.rMWorkOrder.findMany({
        where: { id: { in: allocations.map((row) => row.work_order_id) } }, select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true },
    });
    const [unit] = await unitsOfWorkOrders(prisma, workOrders.slice(0, 1));
    if (!unit) throw new Error("The WO of the PO has no unit");
    const { approver } = await setRecommendationStage(unit, "APPROVED");
    await prisma.pOWorkOrderAllocation.updateMany({
        where: { id: { in: marked } }, data: { recommendation_sign_off_id: approver!.id, work_order_priority: "NON_PRIORITY" },
    });
}

/** Every amend of these tests sends a fresh idempotency key, as one sheet open does (BR17). */
// PU3 T31 (N10): a value change is a request that waits for approval; `amend` applies it the way the approve does (the fixture).
const amend = (slug: string, body: Omit<Parameters<typeof amendPurchaseOrder>[1], "idempotency_key">) =>
    amendNowForTest(slug, { ...body, idempotency_key: randomUUID() }, system, EDITOR);
type AmendError = { statusCode?: number; message?: string; details?: unknown };
const amendError = (slug: string, body: Omit<Parameters<typeof amendPurchaseOrder>[1], "idempotency_key">): Promise<AmendError | null> =>
    amend(slug, body).then(() => null, (reason: unknown) => reason as AmendError);
const storedOf = (slug: string) => prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { po_date: true, version: true } });

describe("amendPurchaseOrder — BR26: a Recommendation line is outside the one active PO rule (AC34, AC34b)", () => {
    test("AC34b, PJ4, P3-R7-F2: Given a Recommendation PO in ORDERED whose WOs span two months, with no receipt and no Incoming, and an ordinary PO that holds the same item in the target month, when Purchase moves its date to the target month, then it succeeds", async () => {
        const other = await orderedPo(isoDate("2026-10-31"), [[woOct, 30]]);
        const po = await orderedPo(isoDate("2026-11-03"), [[woSep, 20], [woNov, 20]]);
        await makeRecommendation(po.id);
        expect(other.slug).not.toBe(po.slug);
        expect(await prisma.purchaseOrder.count({ where: { slug: other.slug, status: "ORDERED", source: { not: "MANUAL" } } })).toBe(1);

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Tanggal PO salah", po_date: "2026-10-15" });

        expect(dayOf(data.po_date)).toBe("2026-10-15");
        expect(dayOf((await storedOf(po.slug)).po_date)).toBe("2026-10-15");
        // The marked allocation keeps its link to the approve (PU2 BR12, D2: one Recommendation allocation per line).
        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po_id: po.id }, recommendation_sign_off_id: { not: null } } })).toBe(1);
    });

    test("AC34, PK5, P3-R8-F2: Given the same amend of an ordinary PO, when the compare PO of the target month holds the item as a Recommendation line, then it succeeds; when the compare PO is an ordinary PO, then 422 as before", async () => {
        const compare = await orderedPo(isoDate("2026-10-31"), [[woOct, 30]]);
        const po = await orderedPo(isoDate("2026-11-03"), [[woSep, 20], [woNov, 20]]);
        await makeRecommendation(compare.id);

        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Tanggal PO salah", po_date: "2026-10-15" });

        expect(dayOf(data.po_date)).toBe("2026-10-15");
        // The same payload again, with only the kind of the compare PO changed: the PO goes back to November first.
        await prisma.purchaseOrder.update({ where: { slug: po.slug }, data: { po_date: isoDate("2026-11-03") } });
        await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item: { po_id: compare.id } }, data: { recommendation_sign_off_id: null, work_order_priority: null } });
        const stored = await storedOf(po.slug);

        const error = await amendError(po.slug, { expected_version: stored.version, reason: "Tanggal PO salah", po_date: "2026-10-15" });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toContain("sudah masuk PO aktif");
        expect(dayOf((await storedOf(po.slug)).po_date)).toBe("2026-11-03");
    });
});

describe("amendPurchaseOrder — CODE review r1 of be-approve (A3-R1-F1, A3-R1-F2, A3-R1-F7)", () => {
    const lineOf = (it: PoItemRef, workOrderId: number, allocated: number, manual = 0) => ({
        item_id: it.id, unit_id: it.unitId, ordered_qty: allocated + manual, manual_qty: manual, ...(manual > 0 ? { manual_reason: "Tambahan manual" } : {}), unit_price: 1000,
        allocations: [{ work_order_id: workOrderId, allocated_qty: allocated }],
    });

    /** A local PO of several lines through draft, submit, and approve. */
    async function orderedPoOf(poDate: Date, lines: Array<ReturnType<typeof lineOf>>): Promise<{ id: string; slug: string; version: number }> {
        const draft = await createDraft({ supplier_slug: `${PREFIX}sup`, po_date: poDate, items: lines } as never, system, undefined, ACTOR);
        await completeDraftForGate(draft.slug);
        const submitted = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, SUBMITTER);
        const approved = await approvePurchaseOrderData(draft.slug, { expected_version: submitted.version }, system, APPROVER);
        const { id } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } });
        return { id, slug: approved.slug, version: approved.version };
    }

    test("A3-R1-F1: Given the amend changes a quantity and syncs the master price while an approve-like writer holds the price link and then wants the WO, then the amend waits for the link before it takes the WO and both commit (no deadlock)", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [[woNov, 20]]);
        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id }, select: { slug: true } });
        // The approve takes the `item_suppliers` rows of its items before the WO rows (flow.md → Lock order, items, then links, then WOs).
        const writer = await holdRows(
            (tx) => tx.$executeRaw`SELECT id FROM item_suppliers WHERE item_id = ${item.id} ORDER BY id FOR UPDATE`,
            (tx) => tx.$executeRaw`SELECT id FROM rm_work_orders WHERE id = ${woNov} FOR UPDATE`,
        );

        // The wait counts only when the writer blocks the amend, and the writer is released and settled in every case (A3-R2-F2).
        const { result, held } = await whileHeld(writer, () => amend(po.slug, {
            expected_version: po.version, reason: "Harga master naik", items: [{ item_slug: line.slug, ordered_qty: 25, unit_price: 1100, sync_master_price: true }], payment_terms: [],
        }));

        expect(held.status).toBe("fulfilled");
        expect(result.status).toBe("fulfilled");
    });

    test("A3-R1-F2: Given line X holds a Recommendation allocation of 10 and a cancelled manual part of 5, when the amend moves the date to a month where an ordinary PO holds X and cuts X to 5 (its allocation goes), then 422 and nothing changes (BR26 reads the allocations that stay)", async () => {
        const supplier = await prisma.supplier.findFirstOrThrow({ where: { code: CODE } });
        const other = await fixture.createItem(`${PREFIX}other`);
        await fixture.linkSupplier(other.id, supplier.id, 1000);
        // The other line draws from September, so the PO spans two months and may move to October (BR2, BR3).
        const otherWo = (await fixture.createWorkOrder(other.id, 9, 2026, 100)).id;
        await orderedPo(isoDate("2026-10-31"), [[woOct, 30]]);
        const po = await orderedPoOf(isoDate("2026-11-03"), [lineOf(item, woNov, 10, 5), lineOf(other, otherWo, 10)]);
        await makeRecommendation(po.id);
        const lineX = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id, item_id: item.id }, select: { id: true, slug: true } });
        await prisma.purchaseOrderItem.update({ where: { id: lineX.id }, data: { cancelled_qty: 5 } });
        const stored = await storedOf(po.slug);

        const error = await amendError(po.slug, {
            expected_version: stored.version, reason: "Pindah bulan dan kurangi", po_date: "2026-10-15", items: [{ item_slug: lineX.slug, ordered_qty: 5 }], payment_terms: [],
        });

        expect(error?.statusCode).toBe(422);
        expect(error?.message).toContain("sudah masuk PO aktif");
        expect(dayOf((await storedOf(po.slug)).po_date)).toBe("2026-11-03");
        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item_id: lineX.id } })).toBe(1);
    });

    test("A3-R1-F7: Given a Recommendation line of 20 and 20, when the amend cuts it to 30, then the newest allocation falls to 10 and every allocation keeps its APPROVER row and Priority", async () => {
        const po = await orderedPo(isoDate("2026-11-03"), [[woSep, 20], [woNov, 20]]);
        await makeRecommendation(po.id);
        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id }, select: { slug: true } });
        const before = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item: { po_id: po.id } }, select: { recommendation_sign_off_id: true } });

        await amend(po.slug, { expected_version: po.version, reason: "Kurangi qty", items: [{ item_slug: line.slug, ordered_qty: 30 }], payment_terms: [] });

        const after = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item: { po_id: po.id } }, orderBy: { work_order_id: "asc" } });
        expect(after.map((row) => [row.work_order_id, row.allocated_qty.toNumber()])).toEqual([[woSep, 20], [woNov, 10]]);
        // PU2 BR12, D2: one Recommendation allocation per line. The newest allocation (the one that was cut) is the marked one.
        const [older, newest] = after;
        expect(older!.recommendation_sign_off_id).toBeNull();
        expect(newest!.recommendation_sign_off_id).toBe(before.find((row) => row.recommendation_sign_off_id)!.recommendation_sign_off_id);
        expect(newest!.work_order_priority).toBe("NON_PRIORITY");
    });
});
