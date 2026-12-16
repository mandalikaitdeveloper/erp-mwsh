import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestPurchaseRejectFollowupDTO } from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { RequestUser } from "../../../types/index.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import {
    arriveShipmentOf,
    cleanupCoverage,
    countLot,
    incomingOf,
    receivePhysical,
    seedCountPo,
    seedCoverageWarehouse,
} from "../../qc/incoming/incoming.coverage.fixture.js";
import { countedAs } from "../../qc/incoming/incoming.count-body.fixture.js";
import { decisionBody, decisionItem, type DecisionRow } from "../../qc/incoming/incoming.decision-body.fixture.js";
import type { TrackingPoFixture } from "../tracking/tracking.fixture.js";

// Receipt flow T6 support: one COUNT incoming of a 1000-unit PO item, 600 arrived and received, 580 counted, then a
// decision of 550 GOOD and 30 REJECT by DECIDER. The REJECT creates one PENDING follow-up (BR6).
const P = PERMISSIONS.purchase;

export const cleanupRejectFollowup = cleanupCoverage;

/** The user who makes the QC decision. He holds the order key too, so only BR16 can refuse him. Real account id: routes need it. */
export const DECIDER: RequestUser = { id: TEST_SUPERADMIN_ID, role: "staff", perms: [P.localRead, P.localOrder], email: "decider@test.local", is_system: false };
/** DECIDER with the QC correct key: a DECISION correction needs qc:incoming:correct in the service (BR15). Same account and email, so BR16 checks stay the same. */
export const DECISION_CORRECTOR: RequestUser = { ...DECIDER, perms: [...DECIDER.perms, PERMISSIONS.qc.incomingCorrect] };
/** A Purchasing user with the order key who did not decide. Real account id: routes need it. */
export const BUYER: RequestUser = { id: TEST_STAFF_ID, role: "staff", perms: [P.localRead, P.localOrder], email: "buyer@test.local", is_system: false };
/** Service-level actors with fake ids (no route token). */
export const BUYER_A: RequestUser = { id: "rf-buyer-a", role: "staff", perms: [P.localRead, P.localOrder], email: "rf-buyer-a@test.local", is_system: false };
export const BUYER_B: RequestUser = { id: "rf-buyer-b", role: "staff", perms: [P.localRead, P.localOrder], email: "rf-buyer-b@test.local", is_system: false };
export const QC_ONLY: RequestUser = { id: TEST_STAFF_ID, role: "staff", perms: [P.localRead], email: "qc-only@test.local", is_system: false };

export type RejectScenario = {
    po: TrackingPoFixture;
    incomingSlug: string;
    followupSlug: string;
};

/** A HOLD sends no quantity, so `good` and `reject` count only for a decided result. */
export const decideLot = async (incomingSlug: string, input: DecisionRow, actor: RequestUser = DECIDER) => {
    const current = await incomingOf(incomingSlug);
    const { good_qty, reject_qty, ...rest } = decisionItem(current.items![0]!.lots[0]!, { reason: "Kemasan rusak", ...input });
    const item = input.result === "HOLD" ? rest : { good_qty, reject_qty, ...rest };
    return (await incomingService.recordDecisions(incomingSlug, decisionBody(current, [item]), actor)).incoming;
};

/** `followupSlug` is empty when the decision has no REJECT. */
export const seedRejectScenario = async (decision: DecisionRow = { good: 550, reject: 30 }): Promise<RejectScenario> => {
    const po = await seedCountPo(1000);
    const warehouse = await seedCoverageWarehouse();
    const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
    await receivePhysical(po, incomingSlug, 600);
    await countLot(incomingSlug, countedAs(580, "Kurang 20 saat hitung"));
    await decideLot(incomingSlug, decision);
    const followup = await prisma.purchaseRejectFollowup.findFirst({ where: { po_id: po.po_id }, select: { slug: true } });
    return { po, incomingSlug, followupSlug: followup?.slug ?? "" };
};

export const decisionSlugOf = async (incomingSlug: string): Promise<string> => {
    const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incomingSlug }, select: { id: true } });
    return (await prisma.qCDecision.findFirstOrThrow({ where: { incoming_id: incoming.id, corrections: { none: {} } }, orderBy: { created_at: "desc" }, select: { slug: true } })).slug;
};

export const correctDecision = async (incomingSlug: string, actor: RequestUser = DECISION_CORRECTOR, reason = "Salah putusan") => {
    const current = await incomingOf(incomingSlug);
    return incomingService.correct(incomingSlug, {
        expected_version: current.version,
        idempotency_key: crypto.randomUUID(),
        correction_kind: "DECISION",
        source_event_slug: await decisionSlugOf(incomingSlug),
        reason,
    }, actor);
};

export const poVersionOf = async (po: TrackingPoFixture): Promise<number> =>
    (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } })).version;

export const followupRow = (slug: string) => prisma.purchaseRejectFollowup.findUniqueOrThrow({ where: { slug } });

export const followupBody = (version: number, over: Partial<RequestPurchaseRejectFollowupDTO> = {}): RequestPurchaseRejectFollowupDTO => ({
    idempotency_key: crypto.randomUUID(),
    expected_version: version,
    outcome: "REPLACE",
    reason: "Supplier kirim pengganti",
    ...over,
});
