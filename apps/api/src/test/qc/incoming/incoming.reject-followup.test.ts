import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import { decideRejectFollowup } from "../../../modules/application/purchase/po/reject-followup/reject-followup.service.js";
import { arriveShipmentOf, cleanupCoverage, countLot, coverageOf, receivePhysical, seedCountPo, seedCoverageWarehouse } from "./incoming.coverage.fixture.js";
import { MATCHES_SJ } from "./incoming.count-body.fixture.js";
import {
    BUYER_A,
    DECIDER,
    correctDecision,
    decideLot,
    decisionSlugOf,
    followupBody,
    followupRow,
    poVersionOf,
    seedAc31Lot,
    seedRejectScenario,
} from "../../purchase/po/reject-followup.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { cleanupPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// A DECISION correction needs qc:incoming:correct in the service (BR15); the shared DECIDER fixture holds only Purchase keys.
const CORRECTOR = { ...DECIDER, perms: [...DECIDER.perms, PERMISSIONS.qc.incomingCorrect] };

// bun test --serial src/test/qc/incoming/incoming.reject-followup.test.ts
// Receipt flow T6: a QC decision with REJECT creates a PENDING follow-up (AC7, BR6); a decision correction voids it
// and reverses a REPLACE outcome (flow.md REJECT follow-up).
beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);

const num = (value: { toNumber: () => number }) => value.toNumber();
const replaceRows = (poId: string, kind: "REJECT_REPLACE" | "REJECT_REPLACE_REVERSAL") =>
    prisma.purchaseReceiptQuantityCorrection.findMany({ where: { po_id: poId, source_kind: kind } });

describe("AC7: a REJECT decision creates a PENDING follow-up", () => {
    test("550 GOOD and 30 REJECT of 580 counted wait for Purchasing; Diterima stays 580 and Open stays 420", async () => {
        const scenario = await seedRejectScenario();

        const rows = await prisma.purchaseRejectFollowup.findMany({ where: { po_id: scenario.po.po_id }, include: { decision: true, lot: true } });

        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ status: "PENDING", outcome: null, reason: null, decided_by: null, decided_at: null, voided_by: null, po_item_id: scenario.po.po_item_ids[0] });
        expect(Number(rows[0]!.reject_qty)).toBe(30);
        expect(rows[0]!.decision.created_by_id).toBe(DECIDER.id);
        expect(rows[0]!.qc_decision_id).toBe(rows[0]!.decision.id);
        const coverage = await coverageOf(scenario.po);
        expect(num(coverage.supplier_received_qty)).toBe(580);
        expect(num(coverage.open_qty)).toBe(420);
    });

    test("special-test AC31, AC44: Keputusan Akhir of the AC31 lot creates one PENDING follow-up of REJECT 3, without the destructive line", async () => {
        // REJECT = the 3 visual lines (BR13); the line of 1 of the destructive test counts only for its own Jumlah cacat.
        const observer = await connectTestClient();
        try {
            const seeded = await seedAc31Lot(observer);

            const rows = await prisma.purchaseRejectFollowup.findMany({ where: { qc_lot_id: seeded.lot_ids[0]! } });

            expect(rows.map((row) => [row.status, Number(row.reject_qty)])).toEqual([["PENDING", 3]]);
        } finally {
            await cleanupPlanIncoming();
            await observer.end();
        }
    });

    test("a decision without REJECT creates no follow-up", async () => {
        const po = await seedCountPo(1000);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
        await receivePhysical(po, incomingSlug, 600);
        await countLot(incomingSlug, MATCHES_SJ);

        await decideLot(incomingSlug, { good: 600, reject: 0 });

        expect(await prisma.purchaseRejectFollowup.count({ where: { po_id: po.po_id } })).toBe(0);
    });

});

describe("a decision correction voids the follow-up", () => {
    test("a PENDING follow-up becomes VOIDED with the correction reference and no quantity correction", async () => {
        const scenario = await seedRejectScenario();
        const version = await poVersionOf(scenario.po);

        await correctDecision(scenario.incomingSlug, CORRECTOR);

        const row = await followupRow(scenario.followupSlug);
        const correction = await prisma.qCIncomingCorrection.findFirstOrThrow({ where: { incoming: { slug: scenario.incomingSlug }, kind: "DECISION" } });
        expect(row).toMatchObject({ status: "VOIDED", voided_by: DECIDER.email, voided_by_correction_id: correction.id, outcome: null });
        expect(row.voided_at).toBeInstanceOf(Date);
        expect(await replaceRows(scenario.po.po_id, "REJECT_REPLACE")).toHaveLength(0);
        expect(await replaceRows(scenario.po.po_id, "REJECT_REPLACE_REVERSAL")).toHaveLength(0);
        expect(await poVersionOf(scenario.po)).toBe(version);
    });

    test("a DONE REPLACE follow-up becomes VOIDED with one REJECT_REPLACE_REVERSAL and the coverage returns to 580", async () => {
        const scenario = await seedRejectScenario();
        await decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, followupBody(await poVersionOf(scenario.po)), BUYER_A);
        expect(num((await coverageOf(scenario.po)).open_qty)).toBe(450);
        const version = await poVersionOf(scenario.po);

        await correctDecision(scenario.incomingSlug, CORRECTOR);

        const row = await followupRow(scenario.followupSlug);
        expect(row).toMatchObject({ status: "VOIDED", outcome: "REPLACE", decided_by: BUYER_A.email });
        const [original] = await replaceRows(scenario.po.po_id, "REJECT_REPLACE");
        const reversals = await replaceRows(scenario.po.po_id, "REJECT_REPLACE_REVERSAL");
        expect(reversals).toHaveLength(1);
        expect(reversals[0]).toMatchObject({ reject_followup_id: row.id, reversal_of_id: original!.id, incoming_correction_id: row.voided_by_correction_id });
        expect(Number(reversals[0]!.delta_qty)).toBe(30);
        const coverage = await coverageOf(scenario.po);
        expect(num(coverage.supplier_received_qty)).toBe(580);
        expect(num(coverage.open_qty)).toBe(420);
        expect(await poVersionOf(scenario.po)).toBe(version + 1);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scenario.po.po_id }, select: { status: true } });
        expect(po.status).toBe("PARTIALLY_RECEIVED");
    });

    test("a DONE CLOSE_SHORT follow-up becomes VOIDED without a coverage change", async () => {
        const scenario = await seedRejectScenario();
        await decideRejectFollowup(scenario.po.po_slug, scenario.followupSlug, followupBody(await poVersionOf(scenario.po), { outcome: "CLOSE_SHORT" }), BUYER_A);

        await correctDecision(scenario.incomingSlug, CORRECTOR);

        expect(await followupRow(scenario.followupSlug)).toMatchObject({ status: "VOIDED", outcome: "CLOSE_SHORT" });
        expect(await replaceRows(scenario.po.po_id, "REJECT_REPLACE_REVERSAL")).toHaveLength(0);
        expect(num((await coverageOf(scenario.po)).open_qty)).toBe(420);
    });

    test("the follow-up row is never deleted and a new decision after the correction creates a new PENDING follow-up", async () => {
        const scenario = await seedRejectScenario();
        await correctDecision(scenario.incomingSlug, CORRECTOR);

        await decideLot(scenario.incomingSlug, { good: 570, reject: 10 });

        const rows = await prisma.purchaseRejectFollowup.findMany({ where: { po_id: scenario.po.po_id }, orderBy: { created_at: "asc" } });
        expect(rows.map((row) => row.status)).toEqual(["VOIDED", "PENDING"]);
        expect(rows[0]!.slug).toBe(scenario.followupSlug);
        expect(Number(rows[1]!.reject_qty)).toBe(10);
        const latest = await prisma.qCDecision.findUniqueOrThrow({ where: { slug: await decisionSlugOf(scenario.incomingSlug) }, select: { id: true } });
        expect(rows[1]!.qc_decision_id).toBe(latest.id);
        expect(rows[1]!.qc_decision_id).not.toBe(rows[0]!.qc_decision_id);
    });
});
