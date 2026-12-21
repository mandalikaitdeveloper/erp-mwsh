import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupDirectScenario, qtyAt, seedDirectScenario, type Scenario } from "./incoming.direct.fixture.js";
import { receiveInDirectFlow } from "./incoming.direct-destination.fixture.js";
import { countBody, countedAs, countItem, NO_WEIGHT } from "./incoming.count-body.fixture.js";
import { recordSplit, splitBody } from "./incoming.split-decision.fixture.js";
import { PLAN_UNIT_PREFIX, publishNamedVersion } from "./incoming.sampling-plan.fixture.js";

// Merge of PR #879 into sampling-standard-simplify (plan addendum T28): a DIRECT lot (arrival-document BR17, BR18) takes
// the sampling plan of the default version or of a chosen PUBLISHED version, like a COUNT lot (simplify BR11–BR13).
// On ITEM rows (back-merge T6e, BR13): the RM item gets the unit PCS by id (BR16), so its lot has a plan; the lot is put at its destination
// W1 (`receiveInDirectFlow`), so the stock moves stay at W1.

const observer = await connectTestClient();
afterAll(async () => {
    await observer.end();
});
const cleanup = async () => {
    await cleanupDirectScenario();
    await prisma.unit.deleteMany({ where: { slug: { startsWith: PLAN_UNIT_PREFIX } } });
};
beforeEach(cleanup);
afterEach(cleanup);

const REASON = "Supplier baru, botol kaca";

const lotOf = (s: Scenario) => prisma.qCLot.findFirstOrThrow({
    where: { incoming: { slug: s.incoming.slug }, item_id: s.itemIds[0]! },
    select: { id: true, slug: true, version: true },
});

/** The RM item in PCS, received as 60 at W1 and counted as 58: the lot holds 58 for the decision. */
const countedDirectLot = async (): Promise<Scenario> => {
    const s = await seedDirectScenario();
    // The lot unit is found by id (lot-unit.shared.ts, BR16): the line unit and the item unit both become one PCS unit row.
    const pcs = await prisma.unit.create({ data: { slug: `${PLAN_UNIT_PREFIX}direct-${crypto.randomUUID().slice(0, 8)}`, name: "PCS" }, select: { id: true } });
    await prisma.item.update({ where: { id: s.itemIds[0]! }, data: { unit_id: pcs.id } });
    await prisma.purchaseOrderItem.update({ where: { id: s.poItemIds[0]! }, data: { unit_id: pcs.id, item_unit_ratio_n: 1, item_unit_ratio_d: 1 } });
    await receiveInDirectFlow(s, [{ index: 0, qty: 60 }]);
    const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
    await incomingService.recordCounts(s.incoming.slug, countBody(incoming, [countItem(await lotOf(s), { ...countedAs(58, "Selisih hitung"), ...NO_WEIGHT })]), SYSTEM_ACTOR);
    return s;
};

/** The row id of the scenario Incoming; the detail DTO carries only its slug. */
const incomingIdOf = async (s: Scenario): Promise<string> =>
    (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: s.incoming.slug }, select: { id: true } })).id;

const storedPlanOf = async (s: Scenario) => prisma.qCDecisionSamplingPlan.findFirstOrThrow({
    where: { decision: { incoming_id: await incomingIdOf(s) } },
    select: { standard_id: true, sample_size: true, ac: true, was_default: true, chosen_reason: true },
});

describe("T28: the sampling plan of a DIRECT lot (simplify BR11–BR13, arrival-document BR18)", () => {
    test("T28 a DIRECT lot decided with the chosen 'Longgar AQL 6,5' stores the plan of that version, was_default false, and the reason; the reject moves GOOD to REJECT at W1", async () => {
        await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
        // Ac 2 for the lot of 58, so a REJECT of 2 needs no HOLD (lot-inspection BR39).
        const longgar = await publishNamedVersion(observer, 2, { name: "Longgar AQL 6,5", aql: 6.5 });
        const s = await countedDirectLot();
        const lot = await lotOf(s);
        const plans = await incomingService.samplingPlans(s.incoming.slug, { standard: longgar.slug }, SYSTEM_ACTOR);
        const chosen = plans.lots.find((row) => row.lot_slug === lot.slug)?.sampling_plan;
        expect(chosen?.state).toBe("APPLICABLE");
        if (chosen?.state !== "APPLICABLE") return;
        const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);

        await recordSplit(s.incoming.slug, splitBody(incoming, lot, {
            good: 56, reject: 2, reason: "Cacat", sampling_plan_key: chosen.plan_key, sampling_standard_slug: longgar.slug, sampling_reason: REASON,
        }), SYSTEM_ACTOR);

        expect(await storedPlanOf(s)).toEqual({
            standard_id: longgar.id, sample_size: chosen.sample_size, ac: chosen.ac, was_default: false, chosen_reason: REASON,
        });
        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "GOOD")).toBe(56);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "REJECT")).toBe(2);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id, "HOLD")).toBe(0);
        expect(await qtyAt(s.itemIds[1]!, s.f1.id, "GOOD")).toBe(0);
    });

    test("T28 a DIRECT lot decided without a version stores the plan of the default, was_default true, and no reason", async () => {
        const umum = await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
        const s = await countedDirectLot();
        const lot = await lotOf(s);
        const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
        const live = incoming.items?.flatMap((item) => item.lots).find((row) => row.slug === lot.slug)?.sampling_plan;
        expect(live).toMatchObject({ state: "APPLICABLE" });
        if (live?.state !== "APPLICABLE") return;

        await recordSplit(s.incoming.slug, splitBody(incoming, lot, { good: 58, reject: 0, sampling_plan_key: live.plan_key }), SYSTEM_ACTOR);

        expect(await storedPlanOf(s)).toEqual({ standard_id: umum.id, sample_size: live.sample_size, ac: live.ac, was_default: true, chosen_reason: null });
    });
});
