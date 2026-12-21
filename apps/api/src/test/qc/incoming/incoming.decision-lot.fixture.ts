import { expect } from "bun:test";
import type { Client } from "pg";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { recordFinalDecision, type FinalDecisionInput } from "../../../modules/application/qc/incoming/incoming.final-decision.service.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.service.js";
import { checkItem, decisionBody, defectItem, type CheckRow, type DefectItem } from "./incoming.decision-body.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import { countedLot, pcsItem, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// The lot of S2 AC42 for the suites of the quality decision: 1.000 pcs under "Umum AQL 4,0": 80 unit, Ac 7 / Re 8.

/** The lot of AC42. `place` QC_WAREHOUSE makes it a lot of the new flow. `batch` null gives lots without a supplier batch. */
export const seedSampledLot = async (observer: Client, input: { place?: "QC_WAREHOUSE"; lots?: number; batch?: null } = {}): Promise<SeededPlanIncoming> => {
    await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
    const lot = () => ({ ...countedLot("1000"), ...(input.batch === null && { supplier_batch: null }) });
    const seeded = await seedPlanIncoming([pcsItem(...Array.from({ length: input.lots ?? 1 }, lot))], { coverage_rule: "COUNT", hold_balance: true });
    if (input.place) {
        await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { coverage_rule: "DIRECT" } });
        await prisma.qCLot.updateMany({ where: { incoming_id: seeded.id }, data: { stock_place: input.place } });
    }
    return seeded;
};

export type Entry = CheckRow;
type Lots = { slug: string; lot_slugs: string[] };
const readLot = async (seeded: Lots, lot: number) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return { view, row: view.items!.flatMap((item) => item.lots).find((candidate) => candidate.slug === seeded.lot_slugs[lot])! };
};
/** The check of one lot on a fresh detail read. The photos are one per position that the baris reject name. */
export const requestOf = async (seeded: Lots, entry: Entry, lot = 0): Promise<DecideIncomingInput> => {
    const { view, row } = await readLot(seeded, lot);
    return decisionBody(view, [checkItem(row, entry)]);
};
export const decide = (seeded: { slug: string }, request: DecideIncomingInput) => incomingService.recordDecisions(seeded.slug, request, SYSTEM_ACTOR);

/** The final decision of one lot on a fresh detail read. */
export const finalRequestOf = async (seeded: Lots, content: Pick<FinalDecisionInput, "samples" | "notes" | "destination_warehouse_slug"> = {}, lot = 0): Promise<FinalDecisionInput> => {
    const { view, row } = await readLot(seeded, lot);
    return { expected_version: view.version, idempotency_key: crypto.randomUUID(), lot_slug: row.slug, expected_lot_version: row.version, ...content };
};
export const finish = (seeded: { slug: string }, request: FinalDecisionInput) => recordFinalDecision(seeded.slug, request, SYSTEM_ACTOR);

export const THREE: DefectItem[] = [defectItem(2, "Tutup bocor", [1]), defectItem(1, "Cetakan miring", [2])];
export const decisionsOf = (lotId: string) => prisma.qCDecision.findMany({
    where: { lot_id: lotId },
    orderBy: { created_at: "asc" },
    include: { sampling_plan: true, defects: { orderBy: { position: "asc" }, include: { photos: { orderBy: { position: "asc" } } } } },
});
export const correctDecisionOf = async (seeded: { slug: string }, decisionSlug: string) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    await incomingService.correct(seeded.slug, {
        expected_version: view.version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION", source_event_slug: decisionSlug, reason: "Salah input",
    }, SYSTEM_ACTOR);
};
export const issuePaths = async (call: Promise<unknown>): Promise<unknown> => {
    const error = await call.then(() => null, (reason: unknown) => reason);
    expect(error).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
    return (error as { details: Array<{ path: unknown }> }).details.map((issue) => issue.path);
};
