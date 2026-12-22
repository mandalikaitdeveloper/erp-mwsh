import type { Client } from "pg";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestPurchaseRejectFollowupDTO } from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.service.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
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
import { checkItem, decisionBody, defectItem, specialTestItem, type CheckRow, type SpecialTestItem } from "../../qc/incoming/incoming.decision-body.fixture.js";
import { decide, finalRequestOf, finish, seedSampledLot } from "../../qc/incoming/incoming.decision-lot.fixture.js";
import { SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";
import { publishNamedVersion, type SeededPlanIncoming } from "../../qc/incoming/incoming.sampling-plan.fixture.js";
import { recordSplit, splitBody, type SplitRow } from "../../qc/incoming/incoming.split-decision.fixture.js";
import type { ItemTrackingPoFixture as TrackingPoFixture } from "../tracking/tracking.fixture.js";

// Receipt flow T6 support: one COUNT incoming of a 1000-unit PO item, 600 arrived and received, 580 counted, then a
// decision of 550 GOOD and 30 REJECT by DECIDER. The REJECT creates one PENDING follow-up (BR6).
const P = PERMISSIONS.purchase;

export const cleanupRejectFollowup = cleanupCoverage;

/**
 * The user who makes the QC decision. He holds the QC category key (the QC decision check, qc/category-scope BR2) and the order key
 * too, so only BR16 can refuse him. Real account id: routes need it.
 */
export const DECIDER: RequestUser = { id: TEST_SUPERADMIN_ID, role: "staff", perms: [P.localRead, PERMISSIONS.qc.categoryLocalRead, P.localOrder], email: "decider@test.local", is_system: false };
/** DECIDER with the QC correct key: a DECISION correction needs qc:incoming:correct in the service (BR15). Same account and email, so BR16 checks stay the same. */
export const DECISION_CORRECTOR: RequestUser = { ...DECIDER, perms: [...DECIDER.perms, PERMISSIONS.qc.incomingCorrect] };
/** A Purchasing user with the order key who did not decide. Real account id: routes need it. */
export const BUYER: RequestUser = { id: TEST_STAFF_ID, role: "staff", perms: [P.localRead, P.localOrder], email: "buyer@test.local", is_system: false };
/** Service-level actors with fake ids (no route token). */
export const BUYER_A: RequestUser = { id: "rf-buyer-a", role: "staff", perms: [P.localRead, P.localOrder], email: "rf-buyer-a@test.local", is_system: false };
export const BUYER_B: RequestUser = { id: "rf-buyer-b", role: "staff", perms: [P.localRead, P.localOrder], email: "rf-buyer-b@test.local", is_system: false };
/** A QC user who reads the lot: the QC category key plus the Purchase read key (Role QC + Purchase read). No order key. */
export const QC_ONLY: RequestUser = { id: TEST_STAFF_ID, role: "staff", perms: [P.localRead, PERMISSIONS.qc.categoryLocalRead], email: "qc-only@test.local", is_system: false };

export type RejectScenario = {
    po: TrackingPoFixture;
    incomingSlug: string;
    followupSlug: string;
};

export const decideLot = async (incomingSlug: string, input: SplitRow, actor: RequestUser = DECIDER) => {
    const current = await incomingOf(incomingSlug);
    return (await recordSplit(incomingSlug, splitBody(current, current.items![0]!.lots[0]!, { reason: "Kemasan rusak", ...input }), actor)).incoming;
};

/** `followupSlug` is empty without a REJECT. `null` leaves the counted lot without a decision. */
export const seedRejectScenario = async (decision: SplitRow | null = { good: 550, reject: 30 }): Promise<RejectScenario> => {
    const po = await seedCountPo(1000);
    const warehouse = await seedCoverageWarehouse();
    const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
    await receivePhysical(po, incomingSlug, 600);
    await countLot(incomingSlug, countedAs(580, "Kurang 20 saat hitung"));
    if (decision) await decideLot(incomingSlug, decision);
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

// ─── special-test BR13 (T16 of docs/plans/2026-12-21-qc-special-test.md) ──────────────────────────────────────────────
// L1 of docs/modules/qc/special-test/README.md: the counted PCS lot of 1.000, a DIRECT lot in Gudang QC of a LOCAL PO. The visual
// default "Umum AQL 4,0" (Level II) gives n 80, Ac 7 / Re 8; the Default Uji Khusus "Uji Khusus AQL 1,0" (Level S2) gives n 13,
// Ac 0 / Re 1.

const UJI_KHUSUS = { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" } as const;

/** L1, with "Uji Khusus AQL 1,0" (version 2) marked "Default Uji Khusus" by a publisher. */
export const seedSpecialTestLot = async (observer: Client): Promise<SeededPlanIncoming> => {
    const seeded = await seedSampledLot(observer, { place: "QC_WAREHOUSE" });
    const special = await publishNamedVersion(observer, 2, UJI_KHUSUS);
    const { version } = await samplingStandardService.detail(special.slug);
    await samplingStandardService.setSpecialDefault(special.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
    return seeded;
};

/** A check of lot 0 on a fresh detail read. `tests` gets the key of the special plan that the detail shows for the lot. */
export const specialCheckOf = async (seeded: SeededPlanIncoming, entry: CheckRow, tests: (key: string) => SpecialTestItem[] = () => []): Promise<DecideIncomingInput> => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    const row = view.items!.flatMap((item) => item.lots).find((lot) => lot.slug === seeded.lot_slugs[0])!;
    const special_tests = tests(row.special_plan!.plan_key);
    return decisionBody(view, [checkItem(row, { ...entry, ...(special_tests.length > 0 && { special_tests }) })]);
};

/** Three visual lines of 1 (Jumlah cacat 3) with the photos at positions 1, 2, and 3. */
export const VISUAL_THREE = [defectItem(1, "Tutup bocor", [1]), defectItem(1, "Cetakan miring", [2]), defectItem(1, "Label sobek", [3])];
/** "Uji Bocor" with "Uji merusak sampel" (13 pcs) and one baris issue of 1 with the photo at `photo`. */
export const destructiveTest = (key: string, photo: number): SpecialTestItem =>
    specialTestItem(key, { name: "Uji Bocor", destructive: true, defects: [defectItem(1, "Bocor", [photo])] });

/**
 * AC31 on L1: the visual lines of VISUAL_THREE and the destructive test of 13 with its line of 1 (photo 4), saved as Release with a
 * reason, then Keputusan Akhir without samples. REJECT counts the visual lines only: 3. GOOD is 1.000 − 13 − 3 = 984.
 */
export const seedAc31Lot = async (observer: Client): Promise<SeededPlanIncoming> => {
    const seeded = await seedSpecialTestLot(observer);
    await decide(seeded, await specialCheckOf(seeded, { deviation_reason: "Disetujui kepala QC", defects: VISUAL_THREE }, (key) => [destructiveTest(key, 4)]));
    await finish(seeded, await finalRequestOf(seeded));
    return seeded;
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
