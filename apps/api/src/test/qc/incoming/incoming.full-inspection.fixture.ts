import { expect } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { Client } from "pg";
import prisma from "../../../config/prisma.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { attachReceiveDocuments } from "../qc.fixture.js";
import { defectItem, specialTestItem, type CheckRow, type SpecialTestItem } from "./incoming.decision-body.fixture.js";
import { decisionsOf, requestOf, seedSampledLot } from "./incoming.decision-lot.fixture.js";
import { createInput, jakartaDate, LOCAL_PURCHASE_KEYS, seedQcContext, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { countedLot, decisionStateOf, pcsItem, publishNamedVersion, seedPlanIncoming, type PlanLotInput, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// "Sortir 100%" and its result (docs/modules/qc/full-inspection/). The lot has 1.000 pcs: the visual sample is 80, Ac 7 / Re 8.
// The Default Uji Khusus is 13, Ac 0 / Re 1.

export const STAFF_KEYS = [PERMISSIONS.qc.incomingDecide, ...LOCAL_PURCHASE_KEYS];
/** QC staff: the key of the check, without the release key. */
export const STAFF = staffActor(STAFF_KEYS);
export const KEPALA_QC = staffActor([...STAFF_KEYS, PERMISSIONS.qc.incomingRelease]);
/** The key of a correction, without the key of the check. */
export const CORRECTOR = staffActor([PERMISSIONS.qc.incomingCorrect, ...LOCAL_PURCHASE_KEYS]);

/** Lots of a DIRECT Incoming in Gudang QC. */
export const seedDirectLot = (observer: Client, lots = 1): Promise<SeededPlanIncoming> => seedSampledLot(observer, { place: "QC_WAREHOUSE", lots });
/** The same lots with a marked "Default Uji Khusus". */
export const seedDirectSpecialLot = async (observer: Client, lots = 1): Promise<SeededPlanIncoming> => {
    const seeded = await seedDirectLot(observer, lots);
    const special = await publishNamedVersion(observer, 2, { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" });
    const { version } = await samplingStandardService.detail(special.slug);
    await samplingStandardService.setSpecialDefault(special.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
    return seeded;
};
/** Lots of an older (COUNT) Incoming: a Goods Issue can take HOLD, and a loan returns as HOLD. Needs a published standard. */
export const seedOlderLots = (...lots: PlanLotInput[]): Promise<SeededPlanIncoming> =>
    seedPlanIncoming([pcsItem(...(lots.length > 0 ? lots : [countedLot("1000")]))], { coverage_rule: "COUNT", hold_balance: true });

/** A Cek ulang of 20 issues without a reason, as the version before this change stored it (BR17). */
export async function seedOlderRecheck(seeded: SeededPlanIncoming): Promise<{ id: string; slug: string }> {
    return prisma.qCDecision.create({
        data: {
            slug: `qcd-${crypto.randomUUID()}`, incoming_id: seeded.id, lot_id: seeded.lot_ids[0]!, result: "RECHECK", good_qty: 0, reject_qty: 0,
            defect_qty: 20, recommendation: "HOLD", occurred_on: new Date(jakartaDate()), created_by: STAFF.email, created_by_id: STAFF.id,
            defects: { create: { position: 1, source: "SAMPLE", defect_qty: 20, reason: "Tutup bocor" } },
        },
        select: { id: true, slug: true },
    });
}

export type ReceivedLots = { id: string; slug: string; po_id: string; qc_warehouse_id: string; rm_ids: string[]; lot_ids: string[]; lot_slugs: string[] };
/**
 * A DIRECT Incoming with one received lot per quantity, not counted yet. The receive service makes it, so the HOLD of each lot is a real
 * posting. The PO orders exactly the sum. `unit` is the unit of the box rules: only a KG lot is weighed (lot-inspection BR16).
 */
export const seedReceivedLots = async (batches: readonly number[] = [1000], unit = "PCS"): Promise<ReceivedLots> => {
    const total = batches.reduce((sum, qty) => sum + qty, 0);
    const ctx = await seedQcContext({ ordered: [total] });
    const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: total }] }), SYSTEM_ACTOR);
    await attachReceiveDocuments(incoming.slug);
    await incomingService.receive(incoming.slug, {
        expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: batches.map((received_qty, index) => ({ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty, supplier_batch: `B-${index + 1}` })),
    }, SYSTEM_ACTOR);
    const { id } = await prisma.qCIncoming.update({ where: { slug: incoming.slug }, data: { coverage_rule: "DIRECT" }, select: { id: true } });
    await prisma.qCIncomingItem.updateMany({ where: { incoming_id: id }, data: { uom_snapshot: unit } });
    const lots = await prisma.qCLot.findMany({ where: { incoming_id: id }, orderBy: { supplier_batch: "asc" }, select: { id: true, slug: true } });
    return {
        id, slug: incoming.slug, po_id: ctx.po.po_id, qc_warehouse_id: ctx.qcWarehouse.id, rm_ids: ctx.po.rm_ids,
        lot_ids: lots.map((lot) => lot.id), lot_slugs: lots.map((lot) => lot.slug),
    };
};

export const issues = (qty: number) => ({ defects: [defectItem(qty, "Tutup bocor")] });
export const SORT: CheckRow = { result: "HOLD", full_inspection: true, ...issues(9) };
export const PLAIN_HOLD: CheckRow = { result: "HOLD", ...issues(9) };
export const REJECT_LOT: CheckRow = { result: "REJECT_LOT", total_reject_qty: undefined };
/** The result of "Sortir 100%": Jumlah diperiksa and the issues of the sort. */
export const sortResult = (checked_qty: number, issueQty = 0): CheckRow => ({ checked_qty, ...(issueQty > 0 && issues(issueQty)) });

export const lotRowOf = async (seeded: SeededPlanIncoming, lot = 0) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return view.items!.flatMap((item) => item.lots).find((row) => row.slug === seeded.lot_slugs[lot])!;
};
export const sendAs = (seeded: SeededPlanIncoming, request: DecideIncomingInput, actor: QCActor) => incomingService.recordDecisions(seeded.slug, request, actor);
export const save = async (seeded: SeededPlanIncoming, entry: CheckRow, actor: QCActor = SYSTEM_ACTOR, lot = 0) => sendAs(seeded, await requestOf(seeded, entry, lot), actor);
/** A check that names the live plan of the lot, so it takes a new sample ("Cek lagi" of a held lot). */
export const newSample = async (seeded: SeededPlanIncoming, entry: CheckRow, lot = 0): Promise<CheckRow> => {
    const plan = (await lotRowOf(seeded, lot)).sampling_plan;
    if (!plan || !("plan_key" in plan)) throw new Error("newSample: the lot has no live plan");
    return { ...entry, sampling_plan_key: plan.plan_key };
};
/** A check with one special test, "Uji Bakar", on the special plan that the detail shows. */
export const withTest = async (seeded: SeededPlanIncoming, entry: CheckRow, row: Partial<SpecialTestItem>, lot = 0): Promise<CheckRow> =>
    ({ ...entry, special_tests: [specialTestItem((await lotRowOf(seeded, lot)).special_plan!.plan_key, { name: "Uji Bakar", ...row })] });
/** A special test of 13 with one issue line at its Re 1, with its own photo. */
export const AT_RE: Partial<SpecialTestItem> = { defects: [defectItem(1, "Tutup lepas", [2])] };
/** special-test AC55: "Sortir 100%" with 3 visual issues and 1 at the Re of a special test of 13, without a reason: 996 are left to sort. */
export const saveSortWithTest = async (seeded: SeededPlanIncoming) => save(seeded, await withTest(seeded, { ...SORT, ...issues(3) }, AT_RE), STAFF);
/**
 * The old payload of "Sortir 100%" with the tick "Uji merusak sampel" and a reason. Only qc/issue/issue.service.test.ts still
 * calls it: T8 of docs/plans/2026-12-22-qc-no-destructive-test.md removes those calls, and then this fixture.
 */
export const saveDestructiveSort = async (seeded: SeededPlanIncoming) =>
    save(seeded, { ...(await withTest(seeded, { ...SORT, ...issues(3) }, { ...AT_RE, destructive: true })), deviation_reason: "Uji bakar gagal" }, STAFF);

export const refusalOf = async (call: Promise<unknown>) => {
    const error = await call.then(() => null, (reason: unknown) => reason);
    expect(error).not.toBeNull();
    const { statusCode, code, details } = error as { statusCode: number; code: string; details?: Array<{ path: unknown }> };
    return { statusCode, code, paths: (details ?? []).map((issue) => issue.path) };
};
export const invalidAt = (...fields: string[]) => ({ statusCode: 422, code: "VALIDATION_ERROR", paths: fields.map((field) => ["decision_items", 0, field]) });
export const STATE_INVALID = { statusCode: 400, code: "QC_STATE_INVALID" };
export const FORBIDDEN = { statusCode: 403, code: "FORBIDDEN" };
export const STALE = { statusCode: 409, code: "STALE_VERSION" };

const outcome = (call: Promise<unknown>) => call.then(() => "saved", (error: { code?: string }) => error.code ?? String(error));
/** Runs the two requests behind the held Incoming row, in the given order: "saved" or the code of each one. */
export const inOrder = async (seeded: { id: string }, first: () => Promise<unknown>, second: () => Promise<unknown>): Promise<string[]> => {
    const holder = await holdLock(async (tx) => {
        await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${seeded.id}::uuid FOR UPDATE`;
    });
    const winner = outcome(first());
    await waitForLockWaiters(1);
    const loser = outcome(second());
    await waitForLockWaiters(2);
    await holder.release();
    return Promise.all([winner, loser]);
};

/** Everything that a refused request must leave as it was. */
export const savedStateOf = async (seeded: SeededPlanIncoming) => ({
    ...(await decisionStateOf(seeded)),
    orders: await prisma.qCFullInspection.count(),
    issues: await prisma.qCIssue.findMany({ orderBy: { issue_number: "asc" }, select: { slug: true, status: true, version: true } }),
    returns: await prisma.qCReturn.count(),
    corrections: await prisma.qCIncomingCorrection.count(),
});
export const newestOf = async (seeded: SeededPlanIncoming, lot = 0) => (await decisionsOf(seeded.lot_ids[lot]!)).at(-1)!;
export const ordersOf = (lotId: string) => prisma.qCFullInspection.findMany({ where: { decision: { lot_id: lotId } } });

/** The correction request of one decision on a fresh detail read. */
export const correctionOf = async (seeded: SeededPlanIncoming, decisionSlug: string, reason = "Salah input") => ({
    expected_version: (await incomingService.detail(seeded.slug, SYSTEM_ACTOR)).version, idempotency_key: crypto.randomUUID(),
    correction_kind: "DECISION" as const, source_event_slug: decisionSlug, reason,
});
/** Corrects the newest check of the lot as `actor`. */
export const correctNewest = async (seeded: SeededPlanIncoming, actor: QCActor = CORRECTOR) => {
    const newest = (await lotRowOf(seeded)).decisions.filter((decision) => !decision.reversed).at(-1)!;
    return incomingService.correct(seeded.slug, await correctionOf(seeded, newest.slug), actor);
};
