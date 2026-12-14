import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponsePurchaseRejectFollowupDecisionSchema } from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { decideRejectFollowup } from "../../../modules/application/purchase/po/reject-followup/reject-followup.service.js";
import { detail } from "../../../modules/application/purchase/po/po.service.js";
import { coverageOf, raceBehindPoLock } from "../../qc/incoming/incoming.coverage.fixture.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import {
    BUYER,
    BUYER_A,
    BUYER_B,
    DECIDER,
    cleanupRejectFollowup,
    correctDecision,
    followupBody,
    followupRow,
    poVersionOf,
    seedRejectScenario,
    type RejectScenario,
} from "./reject-followup.fixture.js";
import { cleanupItemQcPos, seedItemRejectScenario } from "./po-item-qc.fixture.js";

// bun test --serial src/test/purchase/po/po.reject-followup.test.ts
// Receipt flow T6: the REJECT follow-up command (AC8–AC10, AC21, AB3, T07, T08) and the PO detail rows.
const PO_BASE = "/api/app/purchase/po";
const P = PERMISSIONS.purchase;
const tokens = { buyer: "", decider: "", noOrder: "", system: "" };
const token = (perms: string[], is_system: boolean, sub: string, email: string) =>
    encryptAccess({ sub, role: is_system ? "superadmin" : "staff", perms, is_system, email });

beforeAll(async () => {
    // The staff account is the buyer; the superadmin account made the QC decision (DECIDER).
    tokens.buyer = await token([P.localRead, P.localOrder], false, TEST_STAFF_ID, BUYER.email);
    tokens.decider = await token([P.localRead, P.localOrder], false, TEST_SUPERADMIN_ID, DECIDER.email);
    tokens.noOrder = await token([P.localRead], false, TEST_STAFF_ID, "qc-only@test.local");
    tokens.system = await token([], true, TEST_STAFF_ID, "system@test.local");
});

const cleanupAll = async (): Promise<void> => {
    await cleanupRejectFollowup();
    await cleanupItemQcPos();
};
beforeEach(cleanupAll);
afterEach(cleanupAll);

const num = (value: { toNumber: () => number }) => value.toNumber();
const json = (t: string) => ({ Authorization: `Bearer ${t}`, "content-type": "application/json" });
const post = (t: string | null, scenario: Pick<RejectScenario, "followupSlug"> & { po: { po_slug: string } }, payload: Record<string, unknown>) =>
    app.request(`${PO_BASE}/${scenario.po.po_slug}/reject-followups/${scenario.followupSlug}`, {
        method: "POST",
        headers: t === null ? { "content-type": "application/json" } : json(t),
        body: JSON.stringify(payload),
    });
const errorBody = async (response: Response) => await response.json() as { code?: string; message?: string };
const dataOf = async <T>(response: Response): Promise<T> => (await response.json() as { data: T }).data;

// The three tests that read the PO detail (AC8 "the PO detail lists the follow-up as DONE", and the two
// `viewer_can_follow_up` tests of AC10 and AC21) run on an ITEM PO (BR3: an old PO is not shown). Its receipt, lot, count,
// decision, and follow-up rows are inserted directly (`seedItemRejectScenario`): the QC writes of an item line are S4-2.
const itemVersionOf = async (po: { po_id: string }): Promise<number> =>
    (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } })).version;
describe("AC8: REPLACE raises Open by the rejected quantity", () => {
    test("picking 'minta pengganti' gives Diterima 550, Open 450, a quantity correction, no PO change row, and one version bump", async () => {
        const scenario = await seedRejectScenario();
        const before = await coverageOf(scenario.po);
        expect(num(before.open_qty)).toBe(420);
        const version = await poVersionOf(scenario.po);

        const response = await post(tokens.buyer, scenario, followupBody(version));

        expect(response.status).toBe(200);
        const parsed = ResponsePurchaseRejectFollowupDecisionSchema.parse(await dataOf(response));
        expect(parsed).toMatchObject({ followup: { slug: scenario.followupSlug, status: "DONE", outcome: "REPLACE", reason: "Supplier kirim pengganti", decided_by: BUYER.email }, version: version + 1 });
        const coverage = await coverageOf(scenario.po);
        expect(num(coverage.supplier_received_qty)).toBe(550);
        expect(num(coverage.open_qty)).toBe(450);
        const corrections = await prisma.purchaseReceiptQuantityCorrection.findMany({ where: { po_id: scenario.po.po_id, source_kind: "REJECT_REPLACE" } });
        expect(corrections).toHaveLength(1);
        expect(Number(corrections[0]!.delta_qty)).toBe(30);
        const row = await followupRow(scenario.followupSlug);
        expect(row).toMatchObject({ status: "DONE", outcome: "REPLACE", decided_by: BUYER.email });
        expect(corrections[0]!.reject_followup_id).toBe(row.id);
        expect(await poVersionOf(scenario.po)).toBe(version + 1);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scenario.po.po_id }, select: { status: true, updated_by: true } });
        expect(po).toMatchObject({ status: "PARTIALLY_RECEIVED", updated_by: BUYER.email });
        // The follow-up row is the audit record: no PO change row is written (AMENDED feeds the amend history).
        const amended = await prisma.purchaseOrderChange.count({ where: { po_id: scenario.po.po_id, type: "AMENDED" } });
        expect(amended).toBe(0);
        const activity = await prisma.loggingActivity.findMany({ where: { description: { contains: scenario.followupSlug } } });
        expect(activity.length).toBeGreaterThanOrEqual(1);
    });

    test("the PO detail lists the follow-up as DONE and still parses its timeline", async () => {
        const scenario = await seedItemRejectScenario(DECIDER);
        await post(tokens.buyer, scenario, followupBody(await itemVersionOf(scenario.po)));

        const po = await detail(scenario.po.po_slug, BUYER);

        expect(po.reject_followups).toHaveLength(1);
        expect(po.reject_followups![0]).toMatchObject({
            slug: scenario.followupSlug, status: "DONE", outcome: "REPLACE", reject_qty: 30, lot_code: expect.any(String),
            qc_incoming_code: expect.any(String), qc_reason: "Kemasan rusak", decided_by: BUYER.email, viewer_can_follow_up: false,
        });
    });
});

describe("AC9: CLOSE_SHORT keeps Open", () => {
    test("picking 'tutup kurang' leaves Diterima 580 and Open 420 and writes no quantity correction", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);

        const response = await post(tokens.buyer, scenario, followupBody(version, { outcome: "CLOSE_SHORT", reason: "Tutup kurang 30" }));

        expect(response.status).toBe(200);
        const coverage = await coverageOf(scenario.po);
        expect(num(coverage.supplier_received_qty)).toBe(580);
        expect(num(coverage.open_qty)).toBe(420);
        expect(await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: scenario.po.po_id, source_kind: "REJECT_REPLACE" } })).toBe(0);
        expect(await followupRow(scenario.followupSlug)).toMatchObject({ status: "DONE", outcome: "CLOSE_SHORT" });
        expect(await poVersionOf(scenario.po)).toBe(version + 1);
    });
});

describe("AC10 and AC21: who may follow up", () => {
    test("401 without a token", async () => {
        const scenario = await seedRejectScenario();
        const response = await post(null, scenario, followupBody(await poVersionOf(scenario.po)));
        expect(response.status).toBe(401);
    });

    test("403 without the order key of the PO category", async () => {
        const scenario = await seedRejectScenario();
        const response = await post(tokens.noOrder, scenario, followupBody(await poVersionOf(scenario.po)));
        expect(response.status).toBe(403);
        expect(await followupRow(scenario.followupSlug)).toMatchObject({ status: "PENDING" });
    });

    test("403 for the user who made the QC decision, even with the order key", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);
        const response = await post(tokens.decider, scenario, followupBody(version));
        expect(response.status).toBe(403);
        expect(await followupRow(scenario.followupSlug)).toMatchObject({ status: "PENDING" });
        expect(await poVersionOf(scenario.po)).toBe(version);
    });

    test("400 on a missing reason and 404 for an unknown follow-up", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);
        expect((await post(tokens.buyer, scenario, followupBody(version, { reason: "" }))).status).toBe(400);
        const unknown = await app.request(`${PO_BASE}/${scenario.po.po_slug}/reject-followups/rf-unknown`, {
            method: "POST", headers: json(tokens.buyer), body: JSON.stringify(followupBody(version)),
        });
        expect(unknown.status).toBe(404);
    });

    test("viewer_can_follow_up: false for the decider, true for another order-key holder, false without the key", async () => {
        const scenario = await seedItemRejectScenario(DECIDER);

        const forDecider = (await detail(scenario.po.po_slug, DECIDER)).reject_followups![0]!;
        const forBuyer = (await detail(scenario.po.po_slug, BUYER)).reject_followups![0]!;
        const forReader = (await detail(scenario.po.po_slug, { ...BUYER, perms: [P.localRead] })).reject_followups![0]!;
        const forSystem = (await detail(scenario.po.po_slug, { ...BUYER, perms: [], is_system: true })).reject_followups![0]!;

        expect([forDecider.viewer_can_follow_up, forBuyer.viewer_can_follow_up, forReader.viewer_can_follow_up, forSystem.viewer_can_follow_up]).toEqual([false, true, false, true]);
    });

    test("viewer_can_follow_up is false for DONE and VOIDED rows", async () => {
        const done = await seedItemRejectScenario(DECIDER);
        await post(tokens.buyer, done, followupBody(await itemVersionOf(done.po), { outcome: "CLOSE_SHORT" }));
        expect((await detail(done.po.po_slug, BUYER)).reject_followups![0]).toMatchObject({ status: "DONE", viewer_can_follow_up: false });

        // The DECISION correction write is S4-2: the row it leaves (a correction and a VOIDED follow-up) is inserted, and
        // the PO detail reader is asserted on it.
        const correction = await prisma.qCIncomingCorrection.create({ data: {
            slug: `piqc-corr-${done.followupSlug}`.slice(0, 120), incoming_id: done.incomingId, kind: "DECISION", decision_id: done.decisionId, reason: "Salah putusan",
            occurred_on: new Date(), created_by: DECIDER.email, created_by_id: DECIDER.id,
        } });
        await prisma.purchaseRejectFollowup.update({ where: { slug: done.followupSlug }, data: { status: "VOIDED", voided_by: DECIDER.email, voided_at: new Date(), voided_by_correction_id: correction.id } });
        expect((await detail(done.po.po_slug, BUYER)).reject_followups![0]).toMatchObject({
            status: "VOIDED", viewer_can_follow_up: false, voided_by: DECIDER.email, voided_reason: "Salah putusan",
        });
    });
});

describe("AB3: two outcomes in parallel", () => {
    test("one outcome is stored and Open changes once", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);

        const [replace, closeShort] = await Promise.all([
            post(tokens.buyer, scenario, followupBody(version, { outcome: "REPLACE" })),
            post(tokens.buyer, scenario, followupBody(version, { outcome: "CLOSE_SHORT" })),
        ]);

        expect([replace.status, closeShort.status].sort()).toEqual([200, 409]);
        const row = await followupRow(scenario.followupSlug);
        expect(row.status).toBe("DONE");
        const coverage = await coverageOf(scenario.po);
        expect(num(coverage.open_qty)).toBe(row.outcome === "REPLACE" ? 450 : 420);
        expect(await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: scenario.po.po_id, source_kind: "REJECT_REPLACE" } })).toBe(row.outcome === "REPLACE" ? 1 : 0);
        expect(await poVersionOf(scenario.po)).toBe(version + 1);
    });

    test("a second outcome on a DONE follow-up and a stale version are 409", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);
        expect((await post(tokens.buyer, scenario, followupBody(version, { outcome: "CLOSE_SHORT" }))).status).toBe(200);

        const again = await post(tokens.buyer, scenario, followupBody(version + 1, { outcome: "REPLACE" }));
        expect(again.status).toBe(409);
        expect((await errorBody(again)).code).toBe("REJECT_FOLLOWUP_NOT_PENDING");

        const other = await seedRejectScenario();
        const stale = await post(tokens.buyer, other, followupBody(await poVersionOf(other.po) + 5));
        expect(stale.status).toBe(409);
        expect((await errorBody(stale)).code).toBe("STALE_PURCHASE_ORDER_VERSION");
    });

    test("a VOIDED follow-up refuses an outcome with 409", async () => {
        const scenario = await seedRejectScenario();
        await correctDecision(scenario.incomingSlug);
        const response = await post(tokens.buyer, scenario, followupBody(await poVersionOf(scenario.po)));
        expect(response.status).toBe(409);
        expect((await errorBody(response)).code).toBe("REJECT_FOLLOWUP_NOT_PENDING");
    });
});

describe("T08: idempotency of the follow-up", () => {
    test("the same key and payload replays the first response with replayed true and no second effect", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);
        const body = followupBody(version);

        const first = await decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, body, BUYER_A);
        const replay = await decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, body, BUYER_A);

        expect(first.data.replayed).toBeUndefined();
        expect(replay.data.replayed).toBe(true);
        expect(replay.data.version).toBe(first.data.version);
        expect(replay.data.followup).toEqual(first.data.followup);
        expect(await poVersionOf(scenario.po)).toBe(version + 1);
        expect(await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: scenario.po.po_id, source_kind: "REJECT_REPLACE" } })).toBe(1);
    });

    test("the route answers a replay with 200 and replayed true, and writes one activity row for the follow-up", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);
        const body = followupBody(version);
        const activityRows = () => prisma.loggingActivity.count({ where: { description: { contains: scenario.followupSlug } } });

        const first = await post(tokens.buyer, scenario, body);
        const replay = await post(tokens.buyer, scenario, body);

        expect(first.status).toBe(200);
        expect(ResponsePurchaseRejectFollowupDecisionSchema.parse(await dataOf(first)).replayed).toBeUndefined();
        expect(replay.status).toBe(200);
        expect(ResponsePurchaseRejectFollowupDecisionSchema.parse(await dataOf(replay)).replayed).toBe(true);
        expect(await activityRows()).toBe(1);
        expect(await poVersionOf(scenario.po)).toBe(version + 1);
    });

    test("the same key with another payload is 409", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);
        const body = followupBody(version, { outcome: "CLOSE_SHORT" });
        await decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, body, BUYER_A);

        await expect(decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, { ...body, reason: "Alasan lain" }, BUYER_A))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("the same key in parallel has one effect", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);
        const body = followupBody(version);

        const results = await Promise.all([
            decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, body, BUYER_A),
            decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, body, BUYER_A),
        ]);

        expect(results.map((result) => result.data.replayed === true).sort()).toEqual([false, true]);
        expect(await poVersionOf(scenario.po)).toBe(version + 1);
        expect(await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: scenario.po.po_id, source_kind: "REJECT_REPLACE" } })).toBe(1);
    });

    test("the same key from another actor is not a replay", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);
        const body = followupBody(version);
        await decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, body, BUYER_A);

        await expect(decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, body, BUYER_B))
            .rejects.toMatchObject({ statusCode: 409 });
        expect(await followupRow(scenario.followupSlug)).toMatchObject({ decided_by: BUYER_A.email });
        expect(await poVersionOf(scenario.po)).toBe(version + 1);
    });

    test("a replay needs the order key again", async () => {
        const scenario = await seedRejectScenario();
        const body = followupBody(await poVersionOf(scenario.po));
        await decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, body, BUYER_A);

        await expect(decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, body, { ...BUYER_A, perms: [P.localRead] }))
            .rejects.toMatchObject({ statusCode: 403 });
    });
});

describe("T07: a decision correction racing a REPLACE follow-up", () => {
    const replaceCount = (scenario: RejectScenario) =>
        prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: scenario.po.po_id, source_kind: "REJECT_REPLACE" } });
    const reversalCount = (scenario: RejectScenario) =>
        prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: scenario.po.po_id, source_kind: "REJECT_REPLACE_REVERSAL" } });

    test("the REPLACE queues first: it is DONE, then the correction voids it and reverses the coverage once", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);

        const [replace, correction] = await raceBehindPoLock(
            scenario.po.po_id,
            () => decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, followupBody(version), BUYER_A),
            () => correctDecision(scenario.incomingSlug),
        );

        expect(replace.ok).toBe(true);
        expect(correction.ok).toBe(true);
        expect(await followupRow(scenario.followupSlug)).toMatchObject({ status: "VOIDED" });
        expect(await replaceCount(scenario)).toBe(1);
        expect(await reversalCount(scenario)).toBe(1);
        const coverage = await coverageOf(scenario.po);
        expect(num(coverage.supplier_received_qty)).toBe(580);
        expect(num(coverage.open_qty)).toBe(420);
    });

    test("the correction queues first: the follow-up is VOIDED and the REPLACE is refused, coverage never moves", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);

        const [correction, replace] = await raceBehindPoLock(
            scenario.po.po_id,
            () => correctDecision(scenario.incomingSlug),
            () => decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, followupBody(version), BUYER_A),
        );

        expect(correction.ok).toBe(true);
        expect(replace.ok).toBe(false);
        expect(!replace.ok && replace.error).toMatchObject({ statusCode: 409 });
        expect(await followupRow(scenario.followupSlug)).toMatchObject({ status: "VOIDED" });
        expect(await replaceCount(scenario)).toBe(0);
        expect(await reversalCount(scenario)).toBe(0);
        expect(num((await coverageOf(scenario.po)).open_qty)).toBe(420);
    });
});
