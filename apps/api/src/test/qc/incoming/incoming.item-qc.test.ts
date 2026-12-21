import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
    QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
    ResponseQCIncomingSchema,
    type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../../lib/item-stock-ledger.js";
import { loadSupplierCoverageForItems } from "../../../lib/purchase-coverage/coverage.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { cleanupTracking, seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../../purchase/tracking/tracking.shipping.fixture.js";
import { commitTemplateVersion, connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { addFgLine, cleanupQcItemFixture, seedMainWarehouses, shipItemPo, type MainWarehouses } from "../qc-item.fixture.js";
import { countItem, NO_WEIGHT } from "./incoming.count-body.fixture.js";
import { cleanupQcIncoming, fakeS3Storage, jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { recordSplit, splitBody } from "./incoming.split-decision.fixture.js";

// S4-2b T12, ported (back-merge T6f): count, count correction, decision, decision correction, and the sampling plan of an item incoming at the QC
// Warehouse Q (BR14, BR15, BR16, BR32). The received stock is HOLD of the item at Q in the item unit (AC6); a decision moves its accepted part
// HOLD → GOOD and its rejected part HOLD → REJECT at Q; each row posts in its own posting group. Receive, count, and correction go through the
// route (L558). The decision is the free split of `recordSplit`: the endpoint takes no such split since final-decision.
// AC14, AC15, AC16, AC17, and the downstream guard of the receive and count corrections.
// bun test --serial src/test/qc/incoming/incoming.item-qc.test.ts
const BASE = "/api/app/qc/incoming";
const ROLL_LINE = { unit: "ROLL", ratio: 500, item_unit: "PCS" };
const SHORT_MESSAGE = "Stok gudang tujuan tidak mencukupi. Jalankan stok opname dulu.";

fakeS3Storage();

const observer = await connectTestClient();
afterAll(async () => {
    await observer.end();
});

let token = "";
let warehouses: MainWarehouses;
beforeAll(async () => {
    const perms = getAllPermissions().map((permission) => permission.key);
    token = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", is_system: true, email: "superadmin@test.local", perms });
});

const cleanupAll = async () => {
    await cleanupQcIncoming();
    await cleanupTracking();
    await cleanupShipping();
    await cleanupQcItemFixture();
    await ensureQcWarehouse();
};
beforeEach(async () => {
    await cleanupAll();
    warehouses = await seedMainWarehouses();
});
afterEach(cleanupAll);

type Body = { success: boolean; code?: string; message?: string; data?: ResponseQCIncomingDTO & Record<string, unknown>; details?: Array<{ path: Array<string | number>; message: string }> };
const json = async (response: Response): Promise<Body> => (await response.json()) as Body;

type Scenario = Awaited<ReturnType<typeof seed>>;

/** An item PO of SHR-10 (RM, ROLL × 500 = PCS) and, with `fg`, KTP-GOR (FG, PCS), shipped to W1: the incoming waits at Q. */
const seed = async (input: { rollQty?: number; fg?: number; line?: { unit: string; ratio: number; item_unit?: string } } = {}) => {
    const po = await seedItemTrackingPo({ quantities: [input.rollQty ?? 3], lines: [input.line ?? ROLL_LINE] });
    const fgLine = input.fg === undefined ? null : await addFgLine(po, input.fg);
    const items = [
        { po_item_slug: po.po_item_slugs[0]!, quantity: input.rollQty ?? 3 },
        ...(fgLine ? [{ po_item_slug: fgLine.po_item_slug, quantity: input.fg! }] : []),
    ];
    const { incoming } = await shipItemPo(po, { destination: warehouses.w1.slug, items });
    return { po, fgLine, incoming, shrId: po.item_ids[0]!, ktpId: fgLine?.item_id ?? null };
};

const versionsOf = async (s: Scenario) => ({
    incoming: (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: s.incoming.id }, select: { version: true } })).version,
    po: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: s.po.po_id }, select: { version: true } })).version,
});

type ReceiveRow = { po_item_slug: string; received_qty: number; supplier_batch?: string };
const receive = async (s: Scenario, rows: ReceiveRow[]) => {
    const { incoming, po } = await versionsOf(s);
    const payload = {
        expected_version: incoming, expected_po_version: po, idempotency_key: crypto.randomUUID(),
        received_on: jakartaDate(), delivery_note_number: "SJ-ITEM-QC", delivery_note_date: jakartaDate(), items: rows,
    };
    const form = new FormData();
    form.set(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, JSON.stringify(payload));
    const response = await app.request(`${BASE}/${s.incoming.slug}/receive`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
    expect(response.status).toBe(201);
};

const lotsOf = (s: Scenario) => prisma.qCLot.findMany({ where: { incoming_id: s.incoming.id }, orderBy: { lot_code: "asc" } });
const lotOf = async (s: Scenario, index = 0) => (await lotsOf(s))[index]!;

/** `actual_qty` undefined counts the received quantity (a count equal to the delivery note). The count counts boxes (final-decision BR2) and a difference needs an outcome. */
type CountRow = { lot: { slug: string; version: number; received_qty?: number | { toNumber: () => number } }; actual_qty?: number; weighed?: boolean };
const countRoute = async (s: Scenario, rows: CountRow[]) => {
    const { incoming, po } = await versionsOf(s);
    const response = await app.request(`${BASE}/${s.incoming.slug}/counts`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
            expected_version: incoming, expected_po_version: po, idempotency_key: crypto.randomUUID(),
            // Only a KG lot has weights (BR16): a lot of the KG line says `weighed`, the ROLL and PCS lots use `NO_WEIGHT`.
            count_items: rows.map((row) => countItem(row.lot, { ...(row.actual_qty !== undefined && { actual_qty: row.actual_qty }), ...(!row.weighed && NO_WEIGHT) })),
        }),
    });
    return { response, body: await json(response) };
};

type DecisionRow = { lot: { slug: string; version: number }; good_qty: number; reject_qty: number };
/**
 * A free GOOD and REJECT split, one lot per call (`recordSplit`): the endpoint takes no such split since final-decision, the stock rows
 * of this file need a decided lot. Returns the result, or the error that the service threw.
 */
const decide = async (s: Scenario, rows: DecisionRow[]) => {
    let result: Awaited<ReturnType<typeof recordSplit>> | undefined;
    for (const row of rows) {
        const { incoming } = await versionsOf(s);
        const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug: row.lot.slug }, select: { slug: true, version: true } });
        result = await recordSplit(s.incoming.slug, splitBody({ version: incoming }, lot, { good: row.good_qty, reject: row.reject_qty, reason: "Cacat" }), SYSTEM_ACTOR);
    }
    return result!;
};

const correctRoute = async (s: Scenario, kind: "RECEIVE" | "COUNT" | "DECISION", sourceSlug: string) => {
    const { incoming, po } = await versionsOf(s);
    const response = await app.request(`${BASE}/${s.incoming.slug}/corrections`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
            expected_version: incoming, ...(kind !== "DECISION" && { expected_po_version: po }), idempotency_key: crypto.randomUUID(),
            correction_kind: kind, source_event_slug: sourceSlug, reason: "Salah catat",
        }),
    });
    return { response, body: await json(response) };
};

const detailRoute = async (slug: string) => {
    const response = await app.request(`${BASE}/${slug}`, { headers: { Authorization: `Bearer ${token}` } });
    return { response, body: await json(response) };
};

const movementsOf = (itemId: string) => prisma.itemStockMovement.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } });
const deltaOf = (movement: { qty_before: unknown; qty_after: unknown }) => Number(movement.qty_after) - Number(movement.qty_before);

/** A received and counted lot of 3 ROLL (SJ = actual): HOLD at Q 1,500 PCS, the lot in HOLD. */
const receivedAndCounted = async (s: Scenario, weighed = false) => {
    await receive(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }]);
    const { response } = await countRoute(s, [{ lot: await lotOf(s), weighed }]);
    expect(response.status).toBe(201);
};

describe("AC14: a count posts the delta at Q in the item unit", () => {
    test("count 2.9 ROLL of 3 → HOLD at Q −50 PCS, PO line open +0.1 ROLL, one movement in its own group", async () => {
        const s = await seed();
        await receive(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }]);
        const openBefore = (await loadSupplierCoverageForItems(prisma, [s.po.po_item_ids[0]!]))[0]!.open_qty;

        const { response, body } = await countRoute(s, [{ lot: await lotOf(s), actual_qty: 2.9 }]);

        expect(response.status).toBe(201);
        expect(ResponseQCIncomingSchema.safeParse(body.data).success).toBe(true);
        expect(await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 1450 });
        const movements = await movementsOf(s.shrId);
        expect(movements).toHaveLength(2);
        expect(deltaOf(movements[1]!)).toBe(-50);
        expect(movements[1]!.posting_group_id).not.toBe(movements[0]!.posting_group_id);
        expect(movements[1]).toMatchObject({ warehouse_id: warehouses.qc.id, stock_condition: "HOLD" });
        const openAfter = (await loadSupplierCoverageForItems(prisma, [s.po.po_item_ids[0]!]))[0]!.open_qty;
        expect(Number(openAfter.minus(openBefore))).toBeCloseTo(0.1, 2);
        const count = await prisma.qCCount.findFirstOrThrow({ where: { incoming_id: s.incoming.id } });
        expect(count.posting_group_id).toBe(movements[1]!.posting_group_id);
        const lot = await lotOf(s);
        expect(Number(lot.accepted_qty)).toBe(2.9);
        expect(Number(lot.hold_qty)).toBe(2.9);
    });

    test("regression: the count converts with the line factor (1 ROLL = 500 PCS): −0.6 ROLL → HOLD at Q −300 PCS, the lot moves in ROLL", async () => {
        const s = await seed();
        await receive(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }]);

        const { response } = await countRoute(s, [{ lot: await lotOf(s), actual_qty: 2.4 }]);

        expect(response.status).toBe(201);
        const movements = await movementsOf(s.shrId);
        expect(deltaOf(movements.at(-1)!)).toBe(-300);
        expect(await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 1200 });
        const lot = await lotOf(s);
        expect(Number(lot.accepted_qty)).toBe(2.4);
        expect(Number(lot.hold_qty)).toBe(2.4);
        const count = await prisma.qCCount.findFirstOrThrow({ where: { incoming_id: s.incoming.id } });
        expect(Number(count.delta_qty)).toBe(-0.6);
    });

    test("a count equal to the SJ moves no stock and posts nothing", async () => {
        const s = await seed();
        await receivedAndCounted(s);

        expect(await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 1500 });
        expect(await movementsOf(s.shrId)).toHaveLength(1);
    });

    test("count correction posts the opposite entry in its own group", async () => {
        const s = await seed();
        await receive(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }]);
        await countRoute(s, [{ lot: await lotOf(s), actual_qty: 2.9 }]);
        const count = await prisma.qCCount.findFirstOrThrow({ where: { incoming_id: s.incoming.id } });

        const { response } = await correctRoute(s, "COUNT", count.slug);

        expect(response.status).toBe(201);
        expect(await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 1500 });
        const movements = await movementsOf(s.shrId);
        expect(movements).toHaveLength(3);
        expect(deltaOf(movements[2]!)).toBe(50);
        expect(new Set(movements.map((movement) => movement.posting_group_id)).size).toBe(3);
        const correction = await prisma.qCIncomingCorrection.findFirstOrThrow({ where: { incoming_id: s.incoming.id, kind: "COUNT" } });
        expect(correction.posting_group_id).toBe(movements[2]!.posting_group_id);
        expect(Number((await lotOf(s)).accepted_qty)).toBe(3);
    });
});

describe("AC15: a shortage at Q refuses with the opname message", () => {
    test("HOLD at Q set to 100 PCS → a decision of 3 ROLL answers 400 STOCK_INSUFFICIENT and nothing posts", async () => {
        const s = await seed();
        await receivedAndCounted(s);
        // The opname at Q is S4-2c: the test lowers the balance through the ledger helper (N14).
        await prisma.$transaction(async (tx) => {
            await lockItemStockWarehouse(tx, warehouses.qc.id);
            await lockItemStockItems(tx, [s.shrId]);
            await postItemStockEntries(tx, [{ item_id: s.shrId, item_type: "RM", warehouse_id: warehouses.qc.id, stock_condition: "HOLD", delta: -1400 }], {
                posting_group_id: crypto.randomUUID(), actor: "test@local", reason: "test setup",
            });
        });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 100 });
        const before = (await movementsOf(s.shrId)).length;

        await expect(decide(s, [{ lot: await lotOf(s), good_qty: 2, reject_qty: 1 }]))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT", message: SHORT_MESSAGE });
        expect(await movementsOf(s.shrId)).toHaveLength(before);
        expect(await prisma.qCDecision.count({ where: { incoming_id: s.incoming.id } })).toBe(0);
        const lot = await lotOf(s);
        expect(Number(lot.hold_qty)).toBe(3);
        expect(Number(lot.reject_qty)).toBe(0);
    });
});

describe("AC16 and BR15: the item-unit quantity keys on the item type", () => {
    test("FG KTP-GOR for W1: count 10.5 → 422 QC_ITEM_UNIT_QTY_INVALID and nothing posts; 10 passes", async () => {
        const s = await seed({ fg: 20 });
        await receive(s, [
            { po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 },
            { po_item_slug: s.fgLine!.po_item_slug, received_qty: 20 },
        ]);
        const fgLot = (await lotsOf(s)).find((lot) => lot.item_id === s.ktpId)!;
        const before = (await movementsOf(s.ktpId!)).length;

        const refused = await countRoute(s, [{ lot: fgLot, actual_qty: 10.5 }]);

        expect(refused.response.status).toBe(422);
        expect(refused.body).toMatchObject({ code: "QC_ITEM_UNIT_QTY_INVALID" });
        // The count by boxes names the quantity of the boxes (`qty`), not the row of the request.
        expect(refused.body.details?.[0]?.path).toEqual(["qty"]);
        expect(await movementsOf(s.ktpId!)).toHaveLength(before);
        expect(Number((await prisma.qCLot.findUniqueOrThrow({ where: { id: fgLot.id } })).accepted_qty)).toBe(20);

        const passed = await countRoute(s, [{ lot: fgLot, actual_qty: 10 }]);

        expect(passed.response.status).toBe(201);
        expect(await itemBalance(s.ktpId!, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 10 });
    });

    test("an FG decision of 4.5 is refused with 422 QC_ITEM_UNIT_QTY_INVALID", async () => {
        const s = await seed({ fg: 20 });
        await receive(s, [
            { po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 },
            { po_item_slug: s.fgLine!.po_item_slug, received_qty: 20 },
        ]);
        const fgLot = (await lotsOf(s)).find((lot) => lot.item_id === s.ktpId)!;
        await countRoute(s, [{ lot: fgLot }]);

        await expect(decide(s, [{ lot: await prisma.qCLot.findUniqueOrThrow({ where: { id: fgLot.id } }), good_qty: 15.5, reject_qty: 4.5 }]))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" });
        expect(await prisma.qCDecision.count({ where: { incoming_id: s.incoming.id } })).toBe(0);
    });
});

describe("Decision: HOLD − and GOOD + and REJECT + at Q, one posting group per decision row (BR32)", () => {
    test("decision good 2, reject 1 ROLL → HOLD at Q −1,500, GOOD +1,000, REJECT +500, all entries in the one group of the row", async () => {
        const s = await seed();
        await receivedAndCounted(s);

        const result = await decide(s, [{ lot: await lotOf(s), good_qty: 2, reject_qty: 1 }]);

        expect(ResponseQCIncomingSchema.safeParse(result.incoming).success).toBe(true);
        expect(await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 0 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 1000 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 500 });
        const movements = (await movementsOf(s.shrId)).slice(1);
        expect(movements).toHaveLength(3);
        expect(new Set(movements.map((movement) => movement.posting_group_id)).size).toBe(1);
        expect(movements.map((movement) => [movement.stock_condition, deltaOf(movement)]).sort()).toEqual([["GOOD", 1000], ["HOLD", -1500], ["REJECT", 500]]);
        const decision = await prisma.qCDecision.findFirstOrThrow({ where: { incoming_id: s.incoming.id } });
        expect(decision.posting_group_id).toBe(movements[0]!.posting_group_id);
        const lot = await lotOf(s);
        expect(Number(lot.good_qty)).toBe(2);
        expect(Number(lot.reject_qty)).toBe(1);
        expect(Number(lot.hold_qty)).toBe(0);
    });

    test("a decision with no REJECT moves HOLD to GOOD only", async () => {
        const s = await seed();
        await receivedAndCounted(s);

        await decide(s, [{ lot: await lotOf(s), good_qty: 3, reject_qty: 0 }]);

        expect((await movementsOf(s.shrId)).slice(1).map((movement) => [movement.stock_condition, deltaOf(movement)]).sort()).toEqual([["GOOD", 1500], ["HOLD", -1500]]);
        expect(await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 0 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 1500 });
        expect((await prisma.qCDecision.findFirstOrThrow({ where: { incoming_id: s.incoming.id } })).posting_group_id).toBeString();
    });

    test("two lots (two supplier batches) of one item in one request → two decision rows, two posting groups", async () => {
        const s = await seed({ rollQty: 3 });
        await receive(s, [
            { po_item_slug: s.po.po_item_slugs[0]!, received_qty: 2, supplier_batch: "B1" },
            { po_item_slug: s.po.po_item_slugs[0]!, received_qty: 1, supplier_batch: "B2" },
        ]);
        // A count request counts one lot (final-decision): each lot has its own request.
        for (const lot of await lotsOf(s)) expect((await countRoute(s, [{ lot, actual_qty: Number(lot.received_qty) }])).response.status).toBe(201);
        const lots = await lotsOf(s);

        await decide(s, lots.map((lot) => ({ lot, good_qty: 0.5, reject_qty: 0.5 })));

        const decisions = await prisma.qCDecision.findMany({ where: { incoming_id: s.incoming.id } });
        expect(decisions).toHaveLength(2);
        expect(new Set(decisions.map((decision) => decision.posting_group_id)).size).toBe(2);
        const movements = (await movementsOf(s.shrId)).filter((movement) => movement.stock_condition === "REJECT");
        expect(movements).toHaveLength(2);
        expect(new Set(movements.map((movement) => movement.posting_group_id)).size).toBe(2);
        expect(await itemBalance(s.shrId, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 500 });
        // Each lot keeps its undecided part in HOLD (2 ROLL and 1 ROLL, half decided each: 1,000 PCS decided of 1,500).
        expect(await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 500 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 500 });
    });

    test("decision correction posts the opposite entries in its own group", async () => {
        const s = await seed();
        await receivedAndCounted(s);
        await decide(s, [{ lot: await lotOf(s), good_qty: 2, reject_qty: 1 }]);
        const decision = await prisma.qCDecision.findFirstOrThrow({ where: { incoming_id: s.incoming.id } });

        const { response } = await correctRoute(s, "DECISION", decision.slug);

        expect(response.status).toBe(201);
        expect(await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 1500 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 0 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 0 });
        const movements = (await movementsOf(s.shrId)).slice(4);
        expect(movements).toHaveLength(3);
        expect(new Set(movements.map((movement) => movement.posting_group_id)).size).toBe(1);
        expect(movements[0]!.posting_group_id).not.toBe(decision.posting_group_id);
        expect(movements.map((movement) => [movement.stock_condition, deltaOf(movement)]).sort()).toEqual([["GOOD", -1000], ["HOLD", 1500], ["REJECT", -500]]);
        const correction = await prisma.qCIncomingCorrection.findFirstOrThrow({ where: { incoming_id: s.incoming.id, kind: "DECISION" } });
        expect(correction.posting_group_id).toBe(movements[0]!.posting_group_id);
        const lot = await lotOf(s);
        expect(Number(lot.hold_qty)).toBe(3);
        expect(Number(lot.good_qty)).toBe(0);
        expect(Number(lot.reject_qty)).toBe(0);
    });
});

describe("The receive and count corrections keep QC_DOWNSTREAM_EXISTS after a decision", () => {
    test("receive correction and count correction after a decision → 409 QC_DOWNSTREAM_EXISTS, nothing posts", async () => {
        const s = await seed();
        await receivedAndCounted(s);
        await decide(s, [{ lot: await lotOf(s), good_qty: 2, reject_qty: 1 }]);
        const lot = await lotOf(s);
        const count = await prisma.qCCount.findFirstOrThrow({ where: { incoming_id: s.incoming.id } });
        const before = (await movementsOf(s.shrId)).length;

        const receiveCorrection = await correctRoute(s, "RECEIVE", lot.slug);
        const countCorrection = await correctRoute(s, "COUNT", count.slug);

        // QC_DOWNSTREAM_EXISTS is a BadRequestError: 400 (`downstreamExists`, qc.shared.ts:27).
        expect(receiveCorrection.response.status).toBe(400);
        expect(receiveCorrection.body.code).toBe("QC_DOWNSTREAM_EXISTS");
        expect(countCorrection.response.status).toBe(400);
        expect(countCorrection.body.code).toBe("QC_DOWNSTREAM_EXISTS");
        expect(await movementsOf(s.shrId)).toHaveLength(before);
    });
});

describe("AC17 and BR16: the sampling plan reads the units by id", () => {
    const publishDefault = () => commitTemplateVersion(observer, 1, {
        default_level: "II", full_inspection_limit: 3, document_code: "IK.QC.01.01", revision: "Rev 00", effective_from: "2026-07-13",
    });
    type DetailLot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];
    const planOfLot = async (slug: string, lotIndex = 0): Promise<DetailLot["sampling_plan"]> => {
        const { body } = await detailRoute(slug);
        return (body.data!.items ?? []).flatMap((item) => item.lots)[lotIndex]!.sampling_plan;
    };

    test("3 ROLL of SHR-10 (500 PCS each) → plan lot quantity 1,500 PCS and sample size 125", async () => {
        await publishDefault();
        const s = await seed();
        await receivedAndCounted(s);

        const plan = await planOfLot(s.incoming.slug);

        expect(plan).toMatchObject({ state: "APPLICABLE", lot_qty: 1500, sample_size: 125 });
    });

    test("the plan is provisional before the count and uses the received quantity", async () => {
        await publishDefault();
        const s = await seed();
        await receive(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }]);

        const plan = await planOfLot(s.incoming.slug);

        expect(plan).toMatchObject({ state: "APPLICABLE", lot_qty: 1500, is_provisional: true });
    });

    test("a lot of KA-0.6MM on a KG line (item unit KG) shows Tidak berlaku", async () => {
        await publishDefault();
        const s = await seed({ line: { unit: "KG", ratio: 1, item_unit: "KG" } });
        await receivedAndCounted(s, true);

        const plan = await planOfLot(s.incoming.slug);

        expect(plan).toMatchObject({ state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS" });
    });

    test("the unit is found by id: a line unit PCS gives the lot quantity as it is, whatever the snapshot text says", async () => {
        await publishDefault();
        const s = await seed({ line: { unit: "PCS", ratio: 1, item_unit: "PCS" } });
        await receivedAndCounted(s);
        await prisma.qCIncomingItem.updateMany({ where: { incoming_id: s.incoming.id }, data: { uom_snapshot: "KG" } });

        const plan = await planOfLot(s.incoming.slug);

        expect(plan).toMatchObject({ state: "APPLICABLE", lot_qty: 3 });
    });

    test("a stored plan keeps its lot_qty in PCS after the decision", async () => {
        await publishDefault();
        const s = await seed();
        await receivedAndCounted(s);

        await decide(s, [{ lot: await lotOf(s), good_qty: 2, reject_qty: 1 }]);

        const stored = await prisma.qCDecisionSamplingPlan.findFirstOrThrow({ where: { decision: { incoming_id: s.incoming.id } } });
        expect(Number(stored.lot_qty)).toBe(1500);
        expect(stored.sample_size).toBe(125);
        const lot = await lotOf(s);
        expect(Number(lot.good_qty) + Number(lot.reject_qty)).toBe(3);
    });
});
