import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { balanceOf, cleanupQcIncoming, jakartaPeriod, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { fgBalance, receiveRequest, seedDirectScenario, type Scenario } from "./incoming.direct.fixture.js";
import { giveRmUnit, PLAN_UNIT_PREFIX, publishNamedVersion } from "./incoming.sampling-plan.fixture.js";

// Merge of PR #879 into sampling-standard-simplify (plan addendum T28): a DIRECT lot (arrival-document BR17, BR18) takes
// the sampling plan of the default version or of a chosen PUBLISHED version, like a COUNT lot (simplify BR11–BR13).
// RM-1 gets the unit PCS, so its lot has a plan; the stock moves stay on the destination Gudang RM A.

const observer = await connectTestClient();
afterAll(async () => {
    await observer.end();
});
const cleanup = async () => {
    await cleanupQcIncoming();
    await prisma.unit.deleteMany({ where: { slug: { startsWith: PLAN_UNIT_PREFIX } } });
};
beforeEach(cleanup);
afterEach(cleanup);

const REASON = "Supplier baru, botol kaca";

const lotOf = (s: Scenario) => prisma.qCLot.findFirstOrThrow({
    where: { incoming: { slug: s.incoming.slug }, rm_id: s.po.rm_ids[0]! },
    select: { id: true, slug: true, version: true },
});

/** RM-1 in PCS, received as 60 to Gudang RM A and counted as 58: the lot holds 58 for the decision. */
const countedDirectLot = async (): Promise<Scenario> => {
    const s = await seedDirectScenario();
    // The lot unit is the snapshot of the Incoming item, else the RM unit (lot-unit.shared.ts): both become PCS.
    await giveRmUnit(s.po.rm_ids[0]!, "PCS");
    await prisma.qCIncomingItem.updateMany({ where: { incoming_id: await incomingIdOf(s), rm_id: s.po.rm_ids[0]! }, data: { uom_snapshot: "PCS" } });
    await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }]), SYSTEM_ACTOR);
    const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
    const lot = await lotOf(s);
    await incomingService.recordCounts(s.incoming.slug, {
        expected_version: incoming.version,
        expected_po_version: incoming.po.version,
        idempotency_key: crypto.randomUUID(),
        count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: 58, reason: "Selisih hitung" }],
    }, SYSTEM_ACTOR);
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
    test("T28 a DIRECT lot decided with the chosen 'Kritis AQL 1,0' stores the plan of that version, was_default false, and the reason; the reject moves GOOD to REJECT of Gudang RM A", async () => {
        await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
        const kritis = await publishNamedVersion(observer, 2, { name: "Kritis AQL 1,0", aql: 1 });
        const s = await countedDirectLot();
        const lot = await lotOf(s);
        const plans = await incomingService.samplingPlans(s.incoming.slug, { standard: kritis.slug }, SYSTEM_ACTOR);
        const chosen = plans.lots.find((row) => row.lot_slug === lot.slug)?.sampling_plan;
        expect(chosen?.state).toBe("APPLICABLE");
        if (chosen?.state !== "APPLICABLE") return;
        const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);

        await incomingService.recordDecisions(s.incoming.slug, {
            expected_version: incoming.version,
            idempotency_key: crypto.randomUUID(),
            decision_items: [{
                lot_slug: lot.slug, expected_lot_version: lot.version, good_qty: 55, reject_qty: 3, reason: "Cacat",
                sampling_plan_key: chosen.plan_key, sampling_standard_slug: kritis.slug, sampling_reason: REASON,
            }],
        }, SYSTEM_ACTOR);

        expect(await storedPlanOf(s)).toEqual({
            standard_id: kritis.id, sample_size: chosen.sample_size, ac: chosen.ac, was_default: false, chosen_reason: REASON,
        });
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(55);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "REJECT", jakartaPeriod())).toBe(3);
        expect(await balanceOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "HOLD", jakartaPeriod())).toBeNull();
        expect(await fgBalance(s.ktFgId, s.gudangFgA.id, "GOOD")).toBe(0);
    });

    test("T28 a DIRECT lot decided without a version stores the plan of the default, was_default true, and no reason", async () => {
        const umum = await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
        const s = await countedDirectLot();
        const lot = await lotOf(s);
        const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
        const live = incoming.items?.flatMap((item) => item.lots).find((row) => row.slug === lot.slug)?.sampling_plan;
        expect(live).toMatchObject({ state: "APPLICABLE" });
        if (live?.state !== "APPLICABLE") return;

        await incomingService.recordDecisions(s.incoming.slug, {
            expected_version: incoming.version,
            idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, good_qty: 58, reject_qty: 0, sampling_plan_key: live.plan_key }],
        }, SYSTEM_ACTOR);

        expect(await storedPlanOf(s)).toEqual({ standard_id: umum.id, sample_size: live.sample_size, ac: live.ac, was_default: true, chosen_reason: null });
    });
});
