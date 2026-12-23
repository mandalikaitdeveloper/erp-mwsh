import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponsePurchaseRejectFollowupDecisionSchema, ResponsePurchaseRejectFollowupSchema } from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";
import { ResponseQCDefectPhotoLinkSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import { decideRejectFollowup } from "../../../modules/application/purchase/po/reject-followup/reject-followup.service.js";
import { detail } from "../../../modules/application/purchase/po/po.service.js";
import { isFollowupPhoto, loadRejectFollowups } from "../../../modules/application/purchase/internal/reject-followup.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";
import { defectItem, NEW_SAMPLE, recheckRow, specialTestItem, type CheckRow } from "../../qc/incoming/incoming.decision-body.fixture.js";
import { seedBaFiles } from "../../qc/incoming/incoming.decision-place.fixture.js";
import { correctDecisionOf, decide, decisionsOf, finalRequestOf, finish, requestOf, seedSampledLot } from "../../qc/incoming/incoming.decision-lot.fixture.js";
import { coverageOf, incomingOf, raceBehindPoLock } from "../../qc/incoming/incoming.coverage.fixture.js";
import {
    countedLot, pcsItem, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming,
} from "../../qc/incoming/incoming.sampling-plan.fixture.js";
import { connectTestClient } from "../../qc/sampling-standard/sampling-standard.fixture.js";
import { statementsOf } from "../../fixtures/statements.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import {
    BUYER,
    BUYER_A,
    BUYER_B,
    DECIDER,
    cleanupRejectFollowup,
    decideLot,
    bocorTest,
    correctDecision,
    followupBody,
    followupRow,
    poVersionOf,
    seedAc47Lot,
    seedRejectScenario,
    seedSpecialTestLot,
    specialCheckOf,
    VISUAL_THREE,
    type RejectScenario,
} from "./reject-followup.fixture.js";
import { cleanupItemQcPos, seedItemRejectScenario } from "./po-item-qc.fixture.js";
import { cleanupItemAndPlanIncoming } from "../../qc/incoming/incoming.item-cleanup.fixture.js";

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
/** The client that commits the sampling standard versions of the special-test cases (they need a committed matrix). */
const observer = await connectTestClient();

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
const photoOf = (t: string | null, poSlug: string, photoSlug: string) =>
    app.request(`${PO_BASE}/${poSlug}/reject-followups/photos/${photoSlug}`, t === null ? {} : { headers: json(t) });
/** The follow-up rows of the PO detail, each checked against the shared response schema. */
const followupsOf = async (poSlug: string) => {
    const rows = (await detail(poSlug, BUYER)).reject_followups!;
    for (const row of rows) expect(ResponsePurchaseRejectFollowupSchema.safeParse(JSON.parse(JSON.stringify(row))).error).toBeUndefined();
    return rows;
};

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

describe("lot-inspection BR48: the baris cacat in the PO detail", () => {
    let presign: ReturnType<typeof spyOn<typeof s3Lib, "presignUrl">>;
    beforeAll(() => { presign = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`); });
    afterAll(() => { presign.mockRestore(); });
    const THREE = { defects: [defectItem(2, "Tutup bocor", [1]), defectItem(1, "Cetakan miring", [2])] };

    test("AC54: 2 'Tutup bocor' and 1 'Cetakan miring' with their photos; qc_reason joins the reasons, and each photo opens", async () => {
        const { po } = await seedRejectScenario({ good: 577, reject: 3, ...THREE });
        const [row] = await followupsOf(po.po_slug);
        expect(row).toMatchObject({
            qc_reason: "Tutup bocor; Cetakan miring",
            defects: [{ position: 1, defect_qty: 2, reason: "Tutup bocor", photos: [{ original_name: "foto-1.jpg" }] }, { position: 2, defect_qty: 1, reason: "Cetakan miring", photos: [{ original_name: "foto-2.jpg" }] }],
        });
        for (const defect of row!.defects!) {
            const response = await photoOf(tokens.noOrder, po.po_slug, defect.photos[0]!.slug);
            expect(response.status).toBe(200);
            expect(ResponseQCDefectPhotoLinkSchema.parse(await dataOf(response)).url).toStartWith("https://s3.test/qc-attachments/decision-defects/");
        }
    });

    test("AC21: the final decision after a HOLD shows the cacat sampel of the HOLD before the sorted lines of the Release, and every photo opens", async () => {
        const { po, incomingSlug } = await seedRejectScenario(null);
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: incomingSlug } }, select: { id: true, slug: true } });
        const seeded = { slug: incomingSlug, lot_slugs: [lot.slug] };
        await decide(seeded, await requestOf(seeded, { result: "HOLD", defects: [defectItem(9, "Tutup bocor")], deviation_reason: "Tunggu supplier" }));
        const [hold] = await decisionsOf(lot.id);
        const heldPhoto = hold!.defects[0]!.photos[0]!.slug;
        expect((await photoOf(tokens.buyer, po.po_slug, heldPhoto)).status).toBe(404);
        await seedBaFiles(hold!);
        await decide(seeded, await requestOf(seeded, { deviation_reason: "Sudah disortir", defects: [defectItem(51, "Penyok")] }));
        const sortedPhoto = (await decisionsOf(lot.id))[1]!.defects[0]!.photos[0]!.slug;
        // Purchasing sees the lines only after the final decision.
        expect(await followupsOf(po.po_slug)).toEqual([]);
        expect((await photoOf(tokens.buyer, po.po_slug, sortedPhoto)).status).toBe(404);

        await finish(seeded, await finalRequestOf(seeded, { samples: [{ purpose: "SAMPLING", recipient_name: "Lab QC", qty: 5, purpose_detail: "Uji" }] }));

        const [row] = await followupsOf(po.po_slug);
        expect(row).toMatchObject({
            reject_qty: 60, qc_reason: "Tutup bocor; Penyok",
            defects: [{ position: 1, source: "SAMPLE", defect_qty: 9, photos: [{ slug: heldPhoto }] }, { position: 2, source: "SORTING", defect_qty: 51, photos: [{ slug: sortedPhoto }] }],
        });
        for (const slug of [heldPhoto, sortedPhoto]) expect((await photoOf(tokens.buyer, po.po_slug, slug)).status).toBe(200);
    });

    test("a VOIDED follow-up keeps the lines of its own Release after a correction, and the new one shows only the new lines", async () => {
        const { po, incomingSlug } = await seedRejectScenario(null);
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: incomingSlug } }, select: { id: true, slug: true } });
        const seeded = { slug: incomingSlug, lot_slugs: [lot.slug] };
        await decide(seeded, await requestOf(seeded, { result: "HOLD", defects: [defectItem(9, "Tutup bocor")], deviation_reason: "Tunggu supplier" }));
        await seedBaFiles((await decisionsOf(lot.id))[0]!);
        const round = async (qty: number, reason: string) => {
            await decide(seeded, await requestOf(seeded, { deviation_reason: "Sudah disortir", defects: [defectItem(qty, reason)] }));
            await finish(seeded, await finalRequestOf(seeded));
            return (await decisionsOf(lot.id)).slice(-2);
        };
        const [release, final] = await round(51, "Penyok");
        await correctDecisionOf(seeded, final!.slug);
        await correctDecisionOf(seeded, release!.slug);
        const oldPhoto = release!.defects[0]!.photos[0]!.slug;
        await decide(seeded, await requestOf(seeded, { deviation_reason: "Sudah disortir", defects: [defectItem(20, "Gores")] }));
        const newPhoto = (await decisionsOf(lot.id)).at(-1)!.defects[0]!.photos[0]!.slug;
        const statuses = async () => [(await photoOf(tokens.buyer, po.po_slug, oldPhoto)).status, (await photoOf(tokens.buyer, po.po_slug, newPhoto)).status];
        // The lines of the new Release wait for its final decision.
        expect(await statuses()).toEqual([200, 404]);
        await finish(seeded, await finalRequestOf(seeded));
        expect(await statuses()).toEqual([200, 200]);
        expect((await followupsOf(po.po_slug)).map((row) => [row.status, row.reject_qty, row.qc_reason])).toEqual([
            ["VOIDED", 60, "Tutup bocor; Penyok"], ["PENDING", 29, "Tutup bocor; Gores"],
        ]);
    });

    test("the rejection of the lot after a corrected Release shows the cacat sampel only", async () => {
        const { po, incomingSlug } = await seedRejectScenario(null);
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: incomingSlug } }, select: { id: true, slug: true } });
        const seeded = { slug: incomingSlug, lot_slugs: [lot.slug] };
        await decide(seeded, await requestOf(seeded, { result: "HOLD", defects: [defectItem(9, "Tutup bocor")], deviation_reason: "Tunggu supplier" }));
        await seedBaFiles((await decisionsOf(lot.id))[0]!);
        await decide(seeded, await requestOf(seeded, { deviation_reason: "Sudah disortir", defects: [defectItem(51, "Penyok")] }));
        await correctDecisionOf(seeded, (await decisionsOf(lot.id)).at(-1)!.slug);
        await decide(seeded, await requestOf(seeded, { result: "REJECT_LOT", deviation_reason: "Semua bocor" }));
        expect((await followupsOf(po.po_slug)).map((row) => row.qc_reason)).toEqual(["Tutup bocor"]);
    });

    test("after a loan returns to a decided lot, the second follow-up shows only the lines of its own checks", async () => {
        const { po, incomingSlug } = await seedRejectScenario(null);
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: incomingSlug } } });
        const seeded = { slug: incomingSlug, lot_slugs: [lot.slug] };
        const hold = async (qty: number, reason: string) => {
            await decide(seeded, await requestOf(seeded, { result: "HOLD", defects: [defectItem(qty, reason)], deviation_reason: "Tunggu supplier" }));
            await seedBaFiles((await decisionsOf(lot.id)).at(-1)!);
        };
        const release = async (qty: number, reason: string) =>
            decide(seeded, await requestOf(seeded, { deviation_reason: "Sudah disortir", defects: [defectItem(qty, reason)] }));
        const left = lot.hold_qty.toNumber() - 5;
        const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
        const { issue } = await issueService.create({
            idempotency_key: crypto.randomUUID(), type: "LOAN", purpose: "SAMPLING", occurred_on: today, due_date: today, recipient_name: "Lab QC", custodian_location: "Lab",
            items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, source_condition: "HOLD", qty: 5 }],
        }, SYSTEM_ACTOR);
        await hold(9, "Tutup bocor");
        await release(left - 9, "Penyok");
        await finish(seeded, await finalRequestOf(seeded));
        const { version } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.id } });
        await issueService.recordReturns(issue.slug, {
            expected_version: issue.version, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: issue.items![0]!.slug, qty: 5, expected_lot_version: version }],
        }, SYSTEM_ACTOR);

        await hold(1, "Basah");
        await release(2, "Gores");
        await correctDecisionOf(seeded, (await decisionsOf(lot.id)).at(-1)!.slug);
        await decide(seeded, await requestOf(seeded, { result: "REJECT_LOT", deviation_reason: "Semua bocor" }));

        expect((await followupsOf(po.po_slug)).map((row) => [row.reject_qty, row.qc_reason])).toEqual([[left, "Tutup bocor; Penyok"], [5, "Tutup bocor; Basah"]]);
    });

    test("a decision from before the release keeps its text and has no lines", async () => {
        const { po, followupSlug } = await seedRejectScenario();
        const { qc_decision_id } = await followupRow(followupSlug);
        const { id: _id, slug: _slug, ...old } = await prisma.qCDecision.findUniqueOrThrow({ where: { id: qc_decision_id } });
        const decision = await prisma.qCDecision.create({ data: { ...old, slug: `qcd-old-${crypto.randomUUID()}`, reason: "Alasan lama", defect_qty: null, recommendation: null, posting_group_id: crypto.randomUUID() } });
        await prisma.purchaseRejectFollowup.update({ where: { slug: followupSlug }, data: { qc_decision_id: decision.id } });
        expect((await followupsOf(po.po_slug))[0]).toMatchObject({ qc_reason: "Alasan lama", defects: [] });
    });

    test("a REJECT of the rest shows the cacat sampel of the first decision, when its own lines do not cover it", async () => {
        const { po, incomingSlug } = await seedRejectScenario({ good: 300, reject: 0, defects: [defectItem(3, "Tutup bocor")] });
        await decideLot(incomingSlug, { good: 277, reject: 3, defects: [] });

        const [row] = await followupsOf(po.po_slug);
        expect(row).toMatchObject({ reject_qty: 3, qc_reason: "Tutup bocor", defects: [{ position: 1, source: "SAMPLE", defect_qty: 3 }] });
        expect((await photoOf(tokens.buyer, po.po_slug, row!.defects![0]!.photos[0]!.slug)).status).toBe(200);
    });

    test("a REJECT of the rest with enough cacat sortir shows only its own lines", async () => {
        const { po, incomingSlug } = await seedRejectScenario({ good: 300, reject: 3, defects: [defectItem(3, "Tutup bocor")] });
        await decideLot(incomingSlug, { good: 267, reject: 10, defects: [defectItem(10, "Penyok")] });

        expect((await followupsOf(po.po_slug)).map((row) => row.qc_reason)).toEqual(["Tutup bocor", "Penyok"]);
    });

    for (const order of ["before", "after"] as const) {
        test(`a later check of the same millisecond as its DECIDED sample keeps its lines, with an id ${order} the id of the sample`, async () => {
            const { po, incomingSlug } = await seedRejectScenario({ good: 300, reject: 0, defects: [defectItem(3, "Tutup bocor")] });
            await decideLot(incomingSlug, { good: 267, reject: 10, defects: [] });
            const { id: lotId } = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: incomingSlug } }, select: { id: true } });
            const [sample] = await decisionsOf(lotId);
            // Only rows from before nextCheckTime can share a millisecond.
            await prisma.qCDecision.create({ data: {
                id: order === "before" ? "00000000-0000-4000-8000-000000000001" : "ffffffff-ffff-4fff-bfff-ffffffffffff",
                slug: `qcd-${crypto.randomUUID()}`, incoming_id: sample!.incoming_id, lot_id: lotId, result: "RELEASED", good_qty: 0, reject_qty: 0,
                sample_decision_id: sample!.id, occurred_on: sample!.occurred_on, created_at: sample!.created_at, created_by: sample!.created_by, created_by_id: sample!.created_by_id,
                defects: { create: { position: 1, source: "SORTING", defect_qty: 7, reason: "Penyok" } },
            } });

            expect((await followupsOf(po.po_slug))[0]).toMatchObject({
                reject_qty: 10, defects: [{ source: "SAMPLE", defect_qty: 3, reason: "Tutup bocor" }, { source: "SORTING", defect_qty: 7, reason: "Penyok" }],
            });
        });
    }

    test("AB12: 401 without a token, 403 without the read key of the category, 404 for a photo of another PO or an unknown one", async () => {
        const first = await seedRejectScenario();
        const second = await seedRejectScenario();
        const photo = (await followupsOf(first.po.po_slug))[0]!.defects![0]!.photos[0]!.slug;
        const importOnly = await token([P.importRead], false, TEST_STAFF_ID, "import@test.local");
        const noRead = await token([P.localOrder], false, TEST_STAFF_ID, "order@test.local");

        expect((await photoOf(null, first.po.po_slug, photo)).status).toBe(401);
        expect((await photoOf(noRead, first.po.po_slug, photo)).status).toBe(403);
        expect((await photoOf(importOnly, first.po.po_slug, photo)).status).toBe(403);
        expect((await photoOf(tokens.buyer, second.po.po_slug, photo)).status).toBe(404);
        expect((await photoOf(tokens.buyer, first.po.po_slug, "qdp-unknown")).status).toBe(404);
        expect((await photoOf(tokens.buyer, first.po.po_slug, photo)).status).toBe(200);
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

// T12 of docs/plans/2026-12-22-qc-full-inspection-main.md (docs/modules/qc/full-inspection/README.md BR19, AC42; data.md → Lines for
// Purchasing): the follow-up also shows the issues of each "Cek ulang" that counts at its decision, and the photo link opens only them.
describe("full-inspection BR19: the issues of a Cek ulang in the follow-up", () => {
    let presign: ReturnType<typeof spyOn<typeof s3Lib, "presignUrl">>;
    beforeAll(() => { presign = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`); });
    afterAll(() => { presign.mockRestore(); });
    beforeEach(cleanupItemAndPlanIncoming);
    afterEach(cleanupItemAndPlanIncoming);

    type Lot = { slug: string; lot_slugs: string[]; lot_id: string; po_slug: string };
    const RECHECK = (qty: number, reason: string) => recheckRow({ defects: [defectItem(qty, reason)] });
    const seedLot = async (): Promise<Lot> => {
        const { po, incomingSlug } = await seedRejectScenario(null);
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: incomingSlug } }, select: { id: true, slug: true } });
        return { slug: incomingSlug, lot_slugs: [lot.slug], lot_id: lot.id, po_slug: po.po_slug };
    };
    const check = async (lot: Lot, entry: CheckRow) => {
        await decide(lot, await requestOf(lot, entry));
        const saved = (await decisionsOf(lot.lot_id)).at(-1)!;
        return { slug: saved.slug, photo: saved.defects[0]?.photos[0]?.slug ?? "" };
    };
    const close = async (lot: Lot) => {
        await finish(lot, await finalRequestOf(lot));
        return (await decisionsOf(lot.lot_id)).at(-1)!.slug;
    };
    const statusOf = async (poSlug: string, photo: string) => (await photoOf(tokens.buyer, poSlug, photo)).status;
    const linesOf = async (poSlug: string) =>
        (await followupsOf(poSlug)).map((row) => [row.status, row.reject_qty, row.defects!.map((line) => [line.position, line.source, line.defect_qty, line.reason])]);

    test("AC42: 5 issues with a photo, a Cek 2 with 0, and the final decision: the follow-up lists the 5 with their reason, and the photo opens only then", async () => {
        const lot = await seedLot();
        const recheck = await check(lot, RECHECK(5, "Tutup bocor"));
        await check(lot, {});
        expect(await statusOf(lot.po_slug, recheck.photo)).toBe(404);

        await close(lot);

        expect(await linesOf(lot.po_slug)).toEqual([["PENDING", 5, [[1, "SAMPLE", 5, "Tutup bocor"]]]]);
        expect((await followupsOf(lot.po_slug))[0]).toMatchObject({ qc_reason: "Tutup bocor", defects: [{ photos: [{ slug: recheck.photo }] }] });
        expect(await statusOf(lot.po_slug, recheck.photo)).toBe(200);
    });

    test("the issues of two Cek ulang stand before the sample of the Hold and the lines of its sort", async () => {
        const lot = await seedLot();
        await check(lot, RECHECK(5, "Tutup bocor"));
        await check(lot, RECHECK(3, "Label sobek"));
        await check(lot, { result: "HOLD", defects: [defectItem(9, "Cetakan miring")], deviation_reason: "Tunggu supplier" });
        await check(lot, { deviation_reason: "Sudah disortir", defects: [defectItem(51, "Penyok")] });
        await close(lot);
        expect(await linesOf(lot.po_slug)).toEqual([["PENDING", 68, [
            [1, "SAMPLE", 5, "Tutup bocor"], [2, "SAMPLE", 3, "Label sobek"], [3, "SAMPLE", 9, "Cetakan miring"], [4, "SORTING", 51, "Penyok"],
        ]]]);
    });

    test("a VOIDED follow-up keeps the lines of its decision, also when its Cek ulang is corrected later, and later checks do not join it", async () => {
        const lot = await seedLot();
        const first = await check(lot, RECHECK(5, "Tutup bocor"));
        const release = await check(lot, {});
        const decided = await close(lot);
        for (const slug of [decided, release.slug]) await correctDecisionOf(lot, slug);
        const second = await check(lot, RECHECK(2, "Basah"));
        expect(await statusOf(lot.po_slug, second.photo)).toBe(404);
        await check(lot, {});
        const again = await close(lot);
        expect(await linesOf(lot.po_slug)).toEqual([
            ["VOIDED", 5, [[1, "SAMPLE", 5, "Tutup bocor"]]], ["PENDING", 7, [[1, "SAMPLE", 5, "Tutup bocor"], [2, "SAMPLE", 2, "Basah"]]],
        ]);

        const newestRelease = (await decisionsOf(lot.lot_id)).at(-2)!;
        for (const slug of [again, newestRelease.slug, second.slug, first.slug]) await correctDecisionOf(lot, slug);
        await check(lot, { defects: [defectItem(1, "Gores")] });
        await close(lot);
        expect((await linesOf(lot.po_slug)).map(([status, qty, lines]) => [status, qty, (lines as unknown[][]).map((line) => line[3])])).toEqual([
            ["VOIDED", 5, ["Tutup bocor"]], ["VOIDED", 7, ["Tutup bocor", "Basah"]], ["PENDING", 1, ["Gores"]],
        ]);
    });

    test("a photo opens only when its line shows: not of a replaced, a corrected, an unmarked, or another PO's Cek ulang", async () => {
        const lot = await seedLot();
        const corrected = await check(lot, RECHECK(4, "Salah catat"));
        await correctDecisionOf(lot, corrected.slug);
        const unmarked = await check(lot, RECHECK(6, "Sebelum rilis"));
        // As the version before this change stored it: the application dropped the reason (A8). The guard refuses an update, so only here it is off.
        await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
            await tx.qCDecision.update({ where: { slug: unmarked.slug }, data: { deviation_reason: null } });
        });
        const replaced = await check(lot, RECHECK(5, "Tutup bocor"));
        await check(lot, { result: "HOLD", defects: [defectItem(9, "Penyok")], deviation_reason: "Tunggu supplier" });
        const row = (await incomingOf(lot.slug)).items![0]!.lots[0]!;
        await check(lot, { ...NEW_SAMPLE, sampling_plan_key: row.sampling_plan!.plan_key!, defects: [defectItem(2, "Gores")] });
        await close(lot);
        const other = await seedLot();
        const shown = await check(other, RECHECK(3, "Basah"));
        await check(other, {});
        await close(other);

        expect(await linesOf(lot.po_slug)).toEqual([["PENDING", 2, [[1, "SAMPLE", 2, "Gores"]]]]);
        for (const photo of [corrected.photo, unmarked.photo, replaced.photo, shown.photo]) expect(await statusOf(lot.po_slug, photo)).toBe(404);
        expect(await statusOf(other.po_slug, shown.photo)).toBe(200);
    });

    test("special-test BR26, BR31: the line of a special test of a Cek ulang stands in the follow-up, and its photo opens with the visual one", async () => {
        // A version with Ac 1 for the special test, so one issue stays below Re and allows the Cek ulang.
        const seeded = await seedSpecialTestLot(observer);
        const { slug } = await publishNamedVersion(observer, 3, { name: "Uji Khusus AQL 6,5", aql: 6.5, default_level: "II" });
        const [plan] = (await incomingService.samplingPlans(seeded.slug, { standard: slug, purpose: "SPECIAL" }, SYSTEM_ACTOR)).lots;
        if (plan!.sampling_plan.state !== "APPLICABLE") throw new Error("the version gives no plan");
        await decide(seeded, await requestOf(seeded, { ...RECHECK(5, "Tutup bocor"), special_tests: [
            { ...bocorTest(plan!.sampling_plan.plan_key!, 2), sampling_standard_slug: slug, sampling_reason: "Uji longgar" },
        ] }));
        await decide(seeded, await requestOf(seeded, {}));
        await finish(seeded, await finalRequestOf(seeded));
        const photos = new Map((await decisionsOf(seeded.lot_ids[0]!)).flatMap((row) => row.defects.map((line) => [line.reason!, line.photos[0]!.slug] as const)));

        // REJECT = 5 visual + 1 of the special test of the Cek ulang = 6.
        expect(await linesOf(seeded.po_slug)).toEqual([["PENDING", 6, [[1, "SAMPLE", 5, "Tutup bocor"], [2, "SAMPLE", 1, "Bocor"]]]]);
        expect(await statusOf(seeded.po_slug, photos.get("Tutup bocor")!)).toBe(200);
        expect(await statusOf(seeded.po_slug, photos.get("Bocor")!)).toBe(200);
    });

    test("after a loan returns to a decided lot, the next follow-up shows its own Cek ulang, not the lines of the first decision", async () => {
        const lot = await seedLot();
        const { version } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { version: true } });
        const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
        const { issue } = await issueService.create({
            idempotency_key: crypto.randomUUID(), type: "LOAN", purpose: "SAMPLING", occurred_on: today, due_date: today, recipient_name: "Lab QC", custodian_location: "Lab",
            items: [{ lot_slug: lot.lot_slugs[0]!, expected_lot_version: version, source_condition: "HOLD", qty: 50 }],
        }, SYSTEM_ACTOR);
        await check(lot, RECHECK(5, "Tutup bocor"));
        await check(lot, { defects: [defectItem(3, "Penyok")] });
        await close(lot);
        const decided = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { version: true } });
        await issueService.recordReturns(issue.slug, {
            expected_version: issue.version, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: issue.items![0]!.slug, qty: 50, expected_lot_version: decided.version }],
        }, SYSTEM_ACTOR);
        await check(lot, RECHECK(4, "Basah"));
        await check(lot, {});
        await close(lot);

        expect((await linesOf(lot.po_slug)).map(([, qty, lines]) => [qty, (lines as unknown[][]).map((line) => [line[2], line[3]])])).toEqual([
            [8, [[5, "Tutup bocor"], [3, "Penyok"]]], [4, [[4, "Basah"]]],
        ]);
    });

    test("one follow-up and three follow-ups with a Cek ulang are read with the same number of statements, and so is the photo check (D09)", async () => {
        const seedFollowups = async (seeded: SeededPlanIncoming) => {
            for (const lot of seeded.lot_slugs.keys()) {
                for (const entry of [RECHECK(5, "Tutup bocor"), {}]) await decide(seeded, await requestOf(seeded, entry, lot));
                await finish(seeded, await finalRequestOf(seeded, {}, lot));
            }
            return seeded.po_id;
        };
        const one = await seedFollowups(await seedSampledLot(observer));
        const three = await seedFollowups(await seedPlanIncoming([pcsItem(countedLot("1000"), countedLot("1000"), countedLot("1000"))], { coverage_rule: "COUNT", hold_balance: true }));
        const supplier = { source: "LOCAL", is_fragrance: false } as const;
        expect((await loadRejectFollowups(prisma, { id: three, supplier }, BUYER)).map((row) => row.defects!.length)).toEqual([1, 1, 1]);
        for (const read of [
            (id: string) => loadRejectFollowups(prisma, { id, supplier }, BUYER),
            (id: string) => isFollowupPhoto(prisma, id, "qdp-unknown"),
        ]) expect(await statementsOf(() => read(three))).toBe(await statementsOf(() => read(one)));
    });
});

// T9 of docs/plans/2026-12-22-qc-no-destructive-test.md (docs/modules/qc/special-test/README.md BR26, AC52): the follow-up shows the
// lines of every special test with the visual lines, and the photo link opens their photos (lot-inspection AB12, S05).
describe("special-test BR26: the follow-up shows the lines of every special test", () => {
    let presign: ReturnType<typeof spyOn<typeof s3Lib, "presignUrl">>;
    beforeAll(() => { presign = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`); });
    afterAll(async () => {
        presign.mockRestore();
        await observer.end();
    });
    beforeEach(cleanupItemAndPlanIncoming);
    afterEach(cleanupItemAndPlanIncoming);

    const photoSlugOf = (line: { photos: Array<{ slug: string }> }) => line.photos[0]!.slug;
    /** The photo slug of every stored line of lot 0, by its reason. */
    const storedPhotos = async (lotId: string) => new Map((await decisionsOf(lotId)).flatMap((decision) => decision.defects.map((line) => [line.reason!, photoSlugOf(line)] as const)));

    test("AC52: the follow-up of the AC47 lot (REJECT 4) shows the 3 visual lines and the line of 'Uji Bocor' with their photos", async () => {
        const seeded = await seedAc47Lot(observer);

        const [row, ...more] = await followupsOf(seeded.po_slug);

        expect(more).toEqual([]);
        expect(row).toMatchObject({ status: "PENDING", reject_qty: 4, qc_reason: "Tutup bocor; Cetakan miring; Label sobek; Bocor" });
        expect(row!.defects!.map((line) => [line.position, line.source, line.defect_qty, line.reason, line.special_test_position])).toEqual([
            [1, "SAMPLE", 1, "Tutup bocor", null], [2, "SAMPLE", 1, "Cetakan miring", null], [3, "SAMPLE", 1, "Label sobek", null], [4, "SAMPLE", 1, "Bocor", 1],
        ]);
        const photos = await storedPhotos(seeded.lot_ids[0]!);
        expect(row!.defects!.map(photoSlugOf)).toEqual([photos.get("Tutup bocor")!, photos.get("Cetakan miring")!, photos.get("Label sobek")!, photos.get("Bocor")!]);
    });

    test("BR26: after a Hold with two special tests and a sorting Release, every line of REJECT and its photo open on the PO", async () => {
        // Hold with the visual lines of 3 (photos 1-3), "Uji Tekan" with 2 (photo 4), and "Uji Bocor" with 1 (photo 5): both tests reach
        // Re 1. The Release sorts 10 more and reuses the sample, so each line counts once. REJECT = 3 + 2 + 1 + 10 = 16.
        const seeded = await seedSpecialTestLot(observer);
        await decide(seeded, await specialCheckOf(seeded, { result: "HOLD", defects: VISUAL_THREE }, (key) => [
            specialTestItem(key, { name: "Uji Tekan", defects: [defectItem(2, "Retak", [4])] }),
            bocorTest(key, 5),
        ]));
        await decide(seeded, await specialCheckOf(seeded, { deviation_reason: "Sudah disortir", defects: [defectItem(10, "Penyok")] }));
        await finish(seeded, await finalRequestOf(seeded));
        const photos = await storedPhotos(seeded.lot_ids[0]!);

        for (const reason of ["Tutup bocor", "Cetakan miring", "Label sobek", "Retak", "Bocor", "Penyok"]) {
            const response = await photoOf(tokens.buyer, seeded.po_slug, photos.get(reason)!);
            expect([reason, response.status]).toEqual([reason, 200]);
            expect(ResponseQCDefectPhotoLinkSchema.parse(await dataOf(response)).url).toStartWith("https://s3.test/qc-attachments/decision-defects/");
        }
        const [row] = await followupsOf(seeded.po_slug);
        expect(row).toMatchObject({ reject_qty: 16 });
        expect(row!.defects!.map((line) => [line.position, line.source, line.defect_qty, line.reason, line.special_test_position])).toEqual([
            [1, "SAMPLE", 1, "Tutup bocor", null], [2, "SAMPLE", 1, "Cetakan miring", null], [3, "SAMPLE", 1, "Label sobek", null],
            [4, "SAMPLE", 2, "Retak", 1], [5, "SAMPLE", 1, "Bocor", 2], [6, "SORTING", 10, "Penyok", null],
        ]);
    });
});
