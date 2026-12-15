import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import type { QCSamplingPlanDTO, QCSamplingPlanLiveDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { logger } from "../../../lib/logger.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { isPrismaForeignKeyError } from "../../../lib/prisma-errors.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.service.js";
import { decideLot } from "../../purchase/po/reject-followup.fixture.js";
import { cleanupTracking, type ItemTrackingPoFixture as TrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
    commitTemplateDraft,
    connectTestClient,
    matrixOf,
    type MatrixRange,
    type PlanValues,
    type StandardRow,
} from "../sampling-standard/sampling-standard.fixture.js";
import { cleanupCoverage, incomingOf } from "./incoming.coverage.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    cleanupPlanIncoming,
    commitArchive,
    commitDefaultMove,
    countedLot,
    decisionRequestOf,
    decisionStateOf,
    pcsItem,
    planKeysOf,
    publishNamedVersion,
    publishPlanVersion,
    renameItemUnit,
    seedPlanIncoming,
    seedTrackingDecisionLot,
    storeDecisionReplay,
    versionTwoRanges,
    wireOf,
    type DecisionRow,
    type PlanIncomingOptions,
    type PlanItemInput,
    type SeededPlanIncoming,
} from "./incoming.sampling-plan.fixture.js";

// T15 (plan 2026-12-04-qc-sampling-standard): the sampling plan in the decision write
// (docs/modules/qc/sampling-standard/api.md → Plan key; flow.md → Main flow — plan of a lot). The service computes the
// plan of each locked lot, refuses a stale `sampling_plan_key` with 409 SAMPLING_PLAN_CHANGED, and stores the server plan.
// Each test commits its own versions, Incoming, decisions, and plan rows; every hook removes them (cleanupQcRows, L494).

const observer = await connectTestClient();
afterAll(async () => {
    await observer.end();
});
beforeEach(async () => {
    await cleanupPlanIncoming();
});
afterEach(async () => {
    await cleanupPlanIncoming();
});

type LotView = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];

const detailOf = (seeded: SeededPlanIncoming): Promise<ResponseQCIncomingDTO> => incomingService.detail(seeded.slug, SYSTEM_ACTOR);
const lotOf = (view: ResponseQCIncomingDTO, slug: string): LotView => {
    const lot = (view.items ?? []).flatMap((item) => item.lots).find((candidate) => candidate.slug === slug);
    if (!lot) throw new Error(`the detail has no lot ${slug}`);
    return lot;
};

/** `as_default` moves the default to the new version: the default gives the plans (plan 2026-12-09, BR11). */
const publishVersion = (
    versionNumber: number,
    input: { effective_from?: string; full_inspection_limit?: number; ranges?: readonly MatrixRange[]; as_default?: boolean } = {},
): Promise<StandardRow> => publishPlanVersion(observer, versionNumber, input);

/** An Incoming whose lots the service can decide: the fixture posts the GOOD balance of each item at Q. */
const seedDecidable = (items: readonly PlanItemInput[], options: PlanIncomingOptions = {}): Promise<SeededPlanIncoming> =>
    seedPlanIncoming(items, { hold_balance: true, ...options });

const decide = (seeded: SeededPlanIncoming, request: DecideIncomingInput) => incomingService.recordDecisions(seeded.slug, request, SYSTEM_ACTOR);
const requestOf = (seeded: SeededPlanIncoming, rows: readonly DecisionRow[], idempotencyKey?: string): Promise<DecideIncomingInput> =>
    decisionRequestOf(seeded, rows, idempotencyKey);

/** A lower-case digest of 64 characters that no plan has (AB13 key two). */
const INVENTED_KEY = "0123456789abcdef".repeat(4);

/** The plan rows of the decisions of the seeded Incoming, by lot slug. */
const planRowsOf = async (seeded: SeededPlanIncoming) => {
    const rows = await prisma.qCDecisionSamplingPlan.findMany({
        where: { decision: { incoming_id: seeded.id } },
        select: {
            standard_id: true, level: true, lot_min: true, lot_max: true, lot_qty: true, cell_sample_size: true, cell_ac: true,
            sample_size: true, ac: true, full_inspection_reason: true, decision: { select: { lot: { select: { slug: true } } } },
        },
    });
    return new Map(rows.map(({ decision, lot_qty, ...row }) => [decision.lot.slug, { ...row, lot_qty: lot_qty.toFixed(2) }]));
};

/**
 * The stored form of a live applicable plan: the same values, never provisional, without the key (api.md → state table
 * row 1). Since plan 2026-12-09 the stored plan names its version but carries no default mark of today (`is_default`).
 * It keeps whether the version was the default at the decision and the reason of a chosen version (BR13, T13): by
 * default the marks of a decision on the default version.
 */
const storedFormOf = (
    plan: QCSamplingPlanDTO | undefined,
    marks: { was_default: boolean; chosen_reason: string | null } = { was_default: true, chosen_reason: null },
) => {
    if (plan?.state !== "APPLICABLE" || plan.plan_key === undefined) throw new Error("the lot has no live applicable plan");
    const { is_default: _isDefault, ...standard } = plan.standard;
    return {
        state: plan.state, standard, level: plan.level, lot_min: plan.lot_min, lot_max: plan.lot_max,
        lot_qty: plan.lot_qty, is_provisional: false, cell_sample_size: plan.cell_sample_size, cell_ac: plan.cell_ac,
        sample_size: plan.sample_size, ac: plan.ac, re: plan.re, full_inspection: plan.full_inspection,
        ...marks,
    };
};

/** A request with the first item's `sampling_plan_key` replaced, or removed when `key` is undefined (T15.13). */
const withPlanKey = (request: DecideIncomingInput, key: string | undefined): DecideIncomingInput => ({
    ...request,
    decision_items: request.decision_items.map((item, index) => {
        if (index !== 0) return item;
        const copy = { ...item };
        delete copy.sampling_plan_key;
        return key === undefined ? copy : { ...copy, sampling_plan_key: key };
    }),
});

// ─── T15.1–T15.4: the stored plan ─────────────────────────────────────────────

describe("T15.1 stored plan (AC19, AB13 key one)", () => {
    test("T15.1 a decision of a lot of 10.000 under version 1 stores the server plan: n unit 315, Ac 21, the cell values, the range, and lot_qty", async () => {
        const v1 = await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("10000"))]);
        const live = lotOf(await detailOf(seeded), seeded.lot_slugs[0]!).sampling_plan;
        expect(live).toMatchObject({ state: "APPLICABLE", lot_min: 3201, lot_max: 10000, lot_qty: 10000, sample_size: 315, ac: 21 });

        const { incoming, replayed } = await decide(seeded, await requestOf(seeded, [{ lot: 0, good: 10000, sampling_plan_key: live?.plan_key! }]));

        expect(replayed).toBe(false);
        expect((await planRowsOf(seeded)).get(seeded.lot_slugs[0]!)).toEqual({
            standard_id: v1.id, level: "III", lot_min: 3201, lot_max: 10000, lot_qty: "10000.00",
            cell_sample_size: 315, cell_ac: 21, sample_size: 315, ac: 21, full_inspection_reason: null,
        });
        // The answer shows the stored plan on the decision and on the lot without HOLD: the values of the server calculation.
        const decided = lotOf(incoming, seeded.lot_slugs[0]!);
        expect(decided.decisions.at(-1)?.sampling_plan).toEqual(storedFormOf(live));
        expect(decided.sampling_plan).toEqual(storedFormOf(live));
    });

    test("T15.1 after version 2 is active the detail still shows the stored plan of version 1", async () => {
        const v1 = await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("10000"))]);
        const [key] = await planKeysOf(seeded);
        await decide(seeded, await requestOf(seeded, [{ lot: 0, good: 10000, sampling_plan_key: key! }]));

        await publishVersion(2, { ranges: versionTwoRanges(), as_default: true });

        const lot = lotOf(await detailOf(seeded), seeded.lot_slugs[0]!);
        const versionOne = { standard: { slug: v1.slug, version_number: 1 }, sample_size: 315, ac: 21, re: 22, is_provisional: false };
        expect(lot.decisions.at(-1)?.sampling_plan).toMatchObject(versionOne);
        expect(lot.sampling_plan).toMatchObject(versionOne);
    });
});

describe("T15.2 decision without a plan (AC21, AC22)", () => {
    test("T15.2 a lot quantity that is not whole (QTY_NOT_WHOLE): the decision succeeds and no plan row exists", async () => {
        await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("100.50"))]);
        expect(lotOf(await detailOf(seeded), seeded.lot_slugs[0]!).sampling_plan).toMatchObject({ state: "NOT_APPLICABLE", reason: "QTY_NOT_WHOLE" });
        const [key] = await planKeysOf(seeded);

        const { incoming } = await decide(seeded, await requestOf(seeded, [{ lot: 0, good: 100.5, sampling_plan_key: key! }]));

        expect(lotOf(incoming, seeded.lot_slugs[0]!).decisions).toHaveLength(1);
        expect(await prisma.qCDecision.count({ where: { incoming_id: seeded.id } })).toBe(1);
        expect(await prisma.qCDecisionSamplingPlan.count()).toBe(0);
    });

    // Plan 2026-12-09 T11: a future effective date no longer keeps a version out (BR11); only a draft gives no default.
    test("T15.2 no default version (NO_ACTIVE_STANDARD: only a draft exists): the decision succeeds and no plan row exists", async () => {
        await commitTemplateDraft(observer, { default_level: "III", full_inspection_limit: 3 });
        const seeded = await seedDecidable([pcsItem(countedLot("10000"))]);
        expect(lotOf(await detailOf(seeded), seeded.lot_slugs[0]!).sampling_plan).toMatchObject({ state: "NOT_APPLICABLE", reason: "NO_ACTIVE_STANDARD" });
        const [key] = await planKeysOf(seeded);

        const { incoming } = await decide(seeded, await requestOf(seeded, [{ lot: 0, good: 10000, sampling_plan_key: key! }]));

        expect(lotOf(incoming, seeded.lot_slugs[0]!).decisions).toHaveLength(1);
        expect(await prisma.qCDecision.count({ where: { incoming_id: seeded.id } })).toBe(1);
        expect(await prisma.qCDecisionSamplingPlan.count()).toBe(0);
    });
});

describe("T15.3 full inspection (AC31)", () => {
    test("T15.3 the plan of 1.000.000 under the full-inspection limit 1.000.000 is stored with the cause LIMIT", async () => {
        const v1 = await publishVersion(1, { full_inspection_limit: 1_000_000 });
        const seeded = await seedDecidable([pcsItem(countedLot("1000000"))]);
        const [key] = await planKeysOf(seeded);

        await decide(seeded, await requestOf(seeded, [{ lot: 0, good: 1_000_000, sampling_plan_key: key! }]));

        expect((await planRowsOf(seeded)).get(seeded.lot_slugs[0]!)).toEqual({
            standard_id: v1.id, level: "III", lot_min: 500001, lot_max: null, lot_qty: "1000000.00",
            cell_sample_size: 315, cell_ac: 21, sample_size: 1_000_000, ac: 21, full_inspection_reason: "LIMIT",
        });
    });
});

describe("T15.4 bounds", () => {
    test("T15.4 a lot of 999.999.999.999 stores its plan with that lot_qty", async () => {
        const v1 = await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("999999999999"))]);
        const [key] = await planKeysOf(seeded);

        await decide(seeded, await requestOf(seeded, [{ lot: 0, good: 1, sampling_plan_key: key! }]));

        expect((await planRowsOf(seeded)).get(seeded.lot_slugs[0]!)).toEqual({
            standard_id: v1.id, level: "III", lot_min: 500001, lot_max: null, lot_qty: "999999999999.00",
            cell_sample_size: 315, cell_ac: 21, sample_size: 315, ac: 21, full_inspection_reason: null,
        });
    });

    test("T15.4 a lot of 1.000.000.000.000 (QTY_ABOVE_LIMIT) is decided without a plan row", async () => {
        await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("1000000000000"))]);
        expect(lotOf(await detailOf(seeded), seeded.lot_slugs[0]!).sampling_plan).toMatchObject({ state: "NOT_APPLICABLE", reason: "QTY_ABOVE_LIMIT" });
        const [key] = await planKeysOf(seeded);

        await decide(seeded, await requestOf(seeded, [{ lot: 0, good: 1, sampling_plan_key: key! }]));

        expect(await prisma.qCDecision.count({ where: { incoming_id: seeded.id } })).toBe(1);
        expect(await prisma.qCDecisionSamplingPlan.count()).toBe(0);
    });
});

// ─── T15.5–T15.9: the plan check ──────────────────────────────────────────────

describe("T15.5 changed version (AC35, AB13 key two)", () => {
    /** Two items: lot 150 (range 91–150) and lot 10.000 (range 3201–10000, which version 2 changes), one with a REJECT. */
    const twoLots = (keys: readonly string[]): DecisionRow[] => [
        { lot: 0, good: 150, sampling_plan_key: keys[0]! },
        { lot: 1, good: 9_000, reject: 1_000, sampling_plan_key: keys[1]! },
    ];

    test("T15.5 the keys of version 1 after version 2 is active answer 409 SAMPLING_PLAN_CHANGED; nothing is stored for any item", async () => {
        await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("150")), pcsItem(countedLot("10000"))]);
        const request = await requestOf(seeded, twoLots(await planKeysOf(seeded)));
        await publishVersion(2, { ranges: versionTwoRanges(), as_default: true });
        const before = await decisionStateOf(seeded);

        await expect(decide(seeded, request)).rejects.toMatchObject({ code: "SAMPLING_PLAN_CHANGED", statusCode: 409 });

        expect(await decisionStateOf(seeded)).toEqual(before);
    });

    test("T15.5 the next request with the new keys stores the plans of version 2", async () => {
        await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("150")), pcsItem(countedLot("10000"))]);
        const oldKeys = await planKeysOf(seeded);
        const v2 = await publishVersion(2, { ranges: versionTwoRanges(), as_default: true });
        await expect(decide(seeded, await requestOf(seeded, twoLots(oldKeys)))).rejects.toMatchObject({ code: "SAMPLING_PLAN_CHANGED" });
        const newKeys = await planKeysOf(seeded);
        expect(newKeys.map((key, index) => key === oldKeys[index])).toEqual([false, false]);

        const { replayed } = await decide(seeded, await requestOf(seeded, twoLots(newKeys)));

        expect(replayed).toBe(false);
        const plans = await planRowsOf(seeded);
        expect(plans.get(seeded.lot_slugs[0]!)).toEqual({
            standard_id: v2.id, level: "III", lot_min: 91, lot_max: 150, lot_qty: "150.00",
            cell_sample_size: 32, cell_ac: 3, sample_size: 32, ac: 3, full_inspection_reason: null,
        });
        expect(plans.get(seeded.lot_slugs[1]!)).toEqual({
            standard_id: v2.id, level: "III", lot_min: 3201, lot_max: 10000, lot_qty: "10000.00",
            cell_sample_size: 200, cell_ac: 14, sample_size: 200, ac: 14, full_inspection_reason: null,
        });
    });
});

/** One unit change of T15.6 on an item with an empty `uom_snapshot`: the label, the item, and the rename of its unit row (BR16, by id). */
type UnitChange = [label: string, item: PlanItemInput, change: (itemId: string) => Promise<void>];
// Retired (L234): "an empty unit to ROLL" proved an old RM that had no unit. An item and its PO line always carry a unit (BR16).
const UNIT_CHANGES: UnitChange[] = [
    ["PCS to ROLL", { unit: "PCS", lots: [countedLot("150")] }, (itemId) => renameItemUnit(itemId, "ROLL")],
    ["ROLL to ML", { unit: "ROLL", lots: [countedLot("150")] }, (itemId) => renameItemUnit(itemId, "ML")],
];

describe("T15.6 changed unit (AC37, AC38), an empty uom_snapshot", () => {
    test.each(UNIT_CHANGES)("T15.6 %s: the old key answers 409 SAMPLING_PLAN_CHANGED and nothing is stored", async (_label, item, change) => {
        await publishVersion(1);
        const seeded = await seedDecidable([item]);
        const [oldKey] = await planKeysOf(seeded);
        await change(seeded.item_ids[0]!);
        const before = await decisionStateOf(seeded);

        await expect(decide(seeded, await requestOf(seeded, [{ lot: 0, good: 150, sampling_plan_key: oldKey! }])))
            .rejects.toMatchObject({ code: "SAMPLING_PLAN_CHANGED", statusCode: 409 });

        expect(await decisionStateOf(seeded)).toEqual(before);
    });

    test.each(UNIT_CHANGES)("T15.6 %s: the next request with the new key succeeds and stores no plan", async (_label, item, change) => {
        await publishVersion(1);
        const seeded = await seedDecidable([item]);
        const [oldKey] = await planKeysOf(seeded);
        await change(seeded.item_ids[0]!);
        await expect(decide(seeded, await requestOf(seeded, [{ lot: 0, good: 150, sampling_plan_key: oldKey! }])))
            .rejects.toMatchObject({ code: "SAMPLING_PLAN_CHANGED" });
        const [newKey] = await planKeysOf(seeded);
        expect(lotOf(await detailOf(seeded), seeded.lot_slugs[0]!).sampling_plan).toMatchObject({ state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS" });

        const { incoming, replayed } = await decide(seeded, await requestOf(seeded, [{ lot: 0, good: 150, sampling_plan_key: newKey! }]));

        expect(replayed).toBe(false);
        expect(lotOf(incoming, seeded.lot_slugs[0]!).decisions).toHaveLength(1);
        expect(await prisma.qCDecisionSamplingPlan.count()).toBe(0);
    });
});

describe("T15.7 invented key (AB13 key two)", () => {
    test("T15.7 another lower-case digest of 64 characters answers 409 SAMPLING_PLAN_CHANGED; nothing is stored", async () => {
        await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("10000"))]);
        const before = await decisionStateOf(seeded);

        await expect(decide(seeded, await requestOf(seeded, [{ lot: 0, good: 10000, sampling_plan_key: INVENTED_KEY }])))
            .rejects.toMatchObject({ code: "SAMPLING_PLAN_CHANGED", statusCode: 409 });

        expect(await decisionStateOf(seeded)).toEqual(before);
    });
});

describe("T15.8 one stale item of two", () => {
    test("T15.8 one item of two has a stale key: 409 SAMPLING_PLAN_CHANGED, and nothing is stored for the other item either", async () => {
        await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("150")), pcsItem(countedLot("10000"))]);
        const keys = await planKeysOf(seeded);
        await renameItemUnit(seeded.item_ids[1]!, "ROLL");
        // The key of item one is still the key of its plan; only the key of item two is stale.
        expect((await planKeysOf(seeded, [0]))[0]).toBe(keys[0]!);
        const before = await decisionStateOf(seeded);

        await expect(decide(seeded, await requestOf(seeded, [
            { lot: 0, good: 150, sampling_plan_key: keys[0]! },
            { lot: 1, good: 10000, sampling_plan_key: keys[1]! },
        ]))).rejects.toMatchObject({ code: "SAMPLING_PLAN_CHANGED", statusCode: 409 });

        expect(await decisionStateOf(seeded)).toEqual(before);
    });
});

describe("T15.9 item without the field (H06)", () => {
    test("T15.9 an item without sampling_plan_key skips the check; the decision stores the server plan of the version active at the write", async () => {
        await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("10000"))]);
        const request = await requestOf(seeded, [{ lot: 0, good: 10000 }]);
        expect(request.decision_items[0]).not.toHaveProperty("sampling_plan_key");
        const v2 = await publishVersion(2, { ranges: versionTwoRanges(), as_default: true });

        const { replayed } = await decide(seeded, request);

        expect(replayed).toBe(false);
        expect((await planRowsOf(seeded)).get(seeded.lot_slugs[0]!)).toEqual({
            standard_id: v2.id, level: "III", lot_min: 3201, lot_max: 10000, lot_qty: "10000.00",
            cell_sample_size: 200, cell_ac: 14, sample_size: 200, ac: 14, full_inspection_reason: null,
        });
    });
});

// ─── T15.10, T15.13, T15.14: replay and key reuse ─────────────────────────────

describe("T15.10 replay (AC34 server side)", () => {
    test("T15.10 a resend of the same key returns the first result; one decision and one plan row exist", async () => {
        await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("10000"))]);
        const [key] = await planKeysOf(seeded);
        const request = await requestOf(seeded, [{ lot: 0, good: 10000, sampling_plan_key: key! }]);

        const first = await decide(seeded, request);
        const resend = await decide(seeded, request);

        expect([first.replayed, resend.replayed]).toEqual([false, true]);
        expect(wireOf(resend.incoming)).toEqual(wireOf(first.incoming));
        expect(await prisma.qCDecision.count({ where: { incoming_id: seeded.id } })).toBe(1);
        expect(await prisma.qCDecisionSamplingPlan.count()).toBe(1);
    });
});

describe("T15.13 key reuse (AB15)", () => {
    /** Sends `first`, then the same idempotency key with `second`: the resend answers 409 IDEMPOTENCY_CONFLICT and stores nothing. */
    const expectKeyConflict = async (seeded: SeededPlanIncoming, first: DecideIncomingInput, second: DecideIncomingInput): Promise<void> => {
        expect((await decide(seeded, first)).replayed).toBe(false);
        const after = await decisionStateOf(seeded);

        await expect(decide(seeded, second)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });

        expect(await decisionStateOf(seeded)).toEqual(after);
        expect(after.decisions).toBe(1);
    };

    const partialDecision = async () => {
        await publishVersion(1);
        const seeded = await seedDecidable([pcsItem(countedLot("150"))]);
        const [key] = await planKeysOf(seeded);
        return { seeded, key: key!, request: await requestOf(seeded, [{ lot: 0, good: 50, sampling_plan_key: key! }]) };
    };

    test("T15.13 one idempotency key with another sampling_plan_key answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const { seeded, request } = await partialDecision();
        await expectKeyConflict(seeded, request, withPlanKey(request, INVENTED_KEY));
    });

    test("T15.13 a first send with the field and a resend without it answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const { seeded, request } = await partialDecision();
        await expectKeyConflict(seeded, request, withPlanKey(request, undefined));
    });

    test("T15.13 a first send without the field and a resend with it answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const { seeded, key, request } = await partialDecision();
        await expectKeyConflict(seeded, withPlanKey(request, undefined), withPlanKey(request, key));
    });
});

/**
 * T15.14 (AB15, L464): the request hash of an old decision retry, recorded from the code at the fork SHA a0b848780 with
 * /tmp/qc-sampling-standard/be/t15-old-hash.ts. That script imports `qcRequestHash` and `dec` of qc.shared.ts (unchanged
 * since the fork) and copies `decisionItemsHash` of incoming.service.ts:1471-1479 at the fork. The request is `OLD_REQUEST`.
 */
const OLD_DECISION_HASH = "76699d4eceb0d94de96d87b03184c152376a14566f34240f831dc6c4305c5e5c";
const OLD_REQUEST = {
    tag: "t15old",
    slug: "qcsp-in-t15old",
    body: { expected_version: 1, decision_items: [{ lot_slug: "qcsp-lot-t15old-0", expected_lot_version: 1, good_qty: 100, reject_qty: 0 }] },
};

describe("T15.14 old retry (AB15, L464)", () => {
    test("T15.14 a resend without the field of a decision that the code before T15 stored answers 200 with the stored result", async () => {
        const seeded = await seedPlanIncoming([pcsItem({ received: "100", counted: "100", decisions: [{}] })], { tag: OLD_REQUEST.tag });
        expect([seeded.slug, seeded.lot_slugs[0]]).toEqual([OLD_REQUEST.slug, OLD_REQUEST.body.decision_items[0]!.lot_slug]);
        const idempotencyKey = crypto.randomUUID();
        const actor = { id: TEST_STAFF_ID, email: "staff@test.local" };
        const stored = await storeDecisionReplay(seeded, { actor, idempotency_key: idempotencyKey, request_hash: OLD_DECISION_HASH, decision_index: 0 });
        const before = await decisionStateOf(seeded);
        const token = await encryptAccess({
            sub: actor.id, role: "staff", perms: [PERMISSIONS.qc.incomingDecide, PERMISSIONS.purchase.localRead], is_system: false, email: actor.email,
        });

        const res = await app.request(`/api/app/qc/incoming/${OLD_REQUEST.slug}/decisions`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify({ ...OLD_REQUEST.body, idempotency_key: idempotencyKey }),
        });

        expect(res.status).toBe(200);
        // The controller adds the replay mark to the stored result (incoming.controller.ts → decisionHandler).
        expect(((await res.json()) as { data: unknown }).data).toEqual({ ...stored, replayed: true });
        expect(await decisionStateOf(seeded)).toEqual(before);
    });
});

// ─── T15.17: no N+1 (N11, D09, T09) ───────────────────────────────────────────

/** Counts the statements that reach the driver while `run` works, and keeps their SQL text (N11, L473; as T14.11). */
const traceStatements = async <T>(run: () => Promise<T>): Promise<{ result: T; statements: string[] }> => {
    const spy = spyOn(pg.Client.prototype, "query");
    spy.mockClear();
    try {
        const result = await run();
        const statements = spy.mock.calls.map(([query]) => {
            if (typeof query === "string") return query;
            const config: unknown = query;
            return typeof config === "object" && config !== null && "text" in config && typeof config.text === "string" ? config.text : "";
        });
        return { result, statements };
    } finally {
        spy.mockRestore();
    }
};
/** The statements that read FROM a table: Prisma writes `FROM "public"."<table>"`, a raw read `FROM <table>`. */
const readsOf = (statements: readonly string[], table: string): number =>
    statements.filter((text) => new RegExp(`FROM\\s+(?:"public"\\.)?"?${table}"?(?!\\w)`).test(text)).length;
/** The statements that name a table anywhere, a JOIN included. */
const mentionsOf = (statements: readonly string[], table: string): number =>
    statements.filter((text) => new RegExp(`\\b${table}\\b`).test(text)).length;
/** The read of the PO line links of the locked lots (`readLotLines`): the lot ids with their incoming item, PO item, and item keys. */
const lotLineReadsOf = (statements: readonly string[]): number =>
    statements.filter((text) => /^SELECT "public"\."qc_lots"\."id", "public"\."qc_lots"\."incoming_item_id", "public"\."qc_lots"\."incoming_id", "public"\."qc_lots"\."po_item_id", "public"\."qc_lots"\."item_id" FROM "public"\."qc_lots" WHERE "public"\."qc_lots"\."id" IN/.test(text)).length;
const insertsInto = (statements: readonly string[], table: string): number =>
    statements.filter((text) => new RegExp(`INSERT INTO\\s+(?:"public"\\.)?"?${table}"?(?!\\w)`).test(text)).length;
const writesOf = (statements: readonly string[]): string[] => statements.filter((text) => /^\s*(?:INSERT|UPDATE|DELETE)\b/i.test(text));

/** A stored plan row of Level III without a full inspection: n unit and Ac equal the cell values. */
const storedRow = (standard: StandardRow, lotQty: number, range: [number, number | null], sampleSize: number, ac: number): PlanValues => ({
    standard_id: standard.id, level: "III", lot_min: range[0], lot_max: range[1], lot_qty: String(lotQty),
    cell_sample_size: sampleSize, cell_ac: ac, sample_size: sampleSize, ac, full_inspection_reason: null,
});

type DecisionTrace = { result: incomingService.IncomingResult; statements: string[] };
/** The lot that a request leaves in HOLD, with the `plan_key` of its live plan before the request. */
type OpenLot = { slug: string; plan_key: string };

/**
 * Traces the first send and the resend of a small and a large decision (N11). Small: one item with an empty uom_snapshot,
 * one PCS lot to decide, a version with one range. Large: five items of five RMs, each with an empty uom_snapshot and one
 * PCS lot to decide; three more lots with stored plans, one decision correction, and two decided lots without a plan; the
 * template version with 15 ranges. Every decided lot of a request is in row 6, so each request inserts its plan rows. Both
 * inputs have one more counted PCS lot that the request does not decide (F2): it keeps HOLD quantity, so the answer build
 * needs the active version that the request passes.
 */
const traceSmallAndLarge = async (): Promise<{
    small: DecisionTrace; smallReplay: DecisionTrace; large: DecisionTrace; largeReplay: DecisionTrace; plans: number[];
    open: { small: OpenLot; large: OpenLot };
}> => {
    await publishVersion(1, { ranges: matrixOf([[2, null]]) });
    // Lot 0 is decided; lot 1 stays in HOLD.
    const smallSeed = await seedDecidable([pcsItem(countedLot("150"), countedLot("40"))]);
    const smallKeys = await planKeysOf(smallSeed);
    const smallRequest = await requestOf(smallSeed, [{ lot: 0, good: 150, sampling_plan_key: smallKeys[0]! }]);
    const small = await traceStatements(() => decide(smallSeed, smallRequest));
    const smallReplay = await traceStatements(() => decide(smallSeed, smallRequest));
    const smallPlans = await prisma.qCDecisionSamplingPlan.count();
    const smallOpen = { slug: smallSeed.lot_slugs[1]!, plan_key: smallKeys[1]! };
    await cleanupPlanIncoming();

    const template = await publishVersion(1);
    const largeSeed = await seedDecidable([
        pcsItem(countedLot("150"), { received: "150", counted: "150", decisions: [{ corrected: true }, { plan: storedRow(template, 150, [91, 150], 32, 3) }] }),
        pcsItem(countedLot("280"), { received: "280", counted: "280", decisions: [{ plan: storedRow(template, 280, [151, 280], 50, 5) }] }),
        pcsItem(countedLot("10000"), { received: "20", counted: "20", decisions: [{ plan: storedRow(template, 20, [16, 25], 13, 1) }] }),
        pcsItem(countedLot("600000"), { received: "90", counted: "90", decisions: [{}] }),
        pcsItem(countedLot("2"), { received: "60", counted: "60", decisions: [{}] }, countedLot("500")),
    ]);
    // The lots to decide: the first lot of each item (input indexes 0, 2, 4, 6, 8). Lot 10 stays in HOLD.
    const holdLots = [[0, 150], [2, 280], [4, 10_000], [6, 600_000], [8, 2]] as const;
    const largeKeys = await planKeysOf(largeSeed, [...holdLots.map(([lot]) => lot), 10]);
    const largeRequest = await requestOf(largeSeed, holdLots.map(([lot, good], index) => ({ lot, good, sampling_plan_key: largeKeys[index]! })));
    const large = await traceStatements(() => decide(largeSeed, largeRequest));
    const largeReplay = await traceStatements(() => decide(largeSeed, largeRequest));
    const largePlans = await prisma.qCDecisionSamplingPlan.count({ where: { decision: { incoming_id: largeSeed.id } } });
    const largeOpen = { slug: largeSeed.lot_slugs[10]!, plan_key: largeKeys[holdLots.length]! };
    return { small, smallReplay, large, largeReplay, plans: [smallPlans, largePlans], open: { small: smallOpen, large: largeOpen } };
};

describe("T15.17 no N+1 (N11)", () => {
    test("T15.17 first send: an equal statement count for one lot and for five lots of five RMs; one read of the units of the locked lots and one read of the version, the answer build included", async () => {
        const { small, large, plans, open } = await traceSmallAndLarge();

        expect([small.result.replayed, large.result.replayed]).toEqual([false, false]);
        // Small: one new plan row. Large: five new plan rows plus the three stored by the fixture.
        expect(plans).toEqual([1, 8]);
        // The lot that each request leaves in HOLD shows its live plan with its key: the answer build used the passed version (F2).
        expect(lotOf(small.result.incoming, open.small.slug).sampling_plan).toMatchObject({ state: "APPLICABLE", plan_key: open.small.plan_key });
        expect(lotOf(large.result.incoming, open.large.slug).sampling_plan).toMatchObject({ state: "APPLICABLE", plan_key: open.large.plan_key });
        expect(small.statements.length).toBeGreaterThan(0);
        expect(large.statements.length).toBe(small.statements.length);
        for (const trace of [small, large]) {
            // The PO lines (and so the units by id, BR16) of all locked lots: one lot statement for all of them (lot-unit.shared.ts → readLotLines).
            expect(lotLineReadsOf(trace.statements)).toBe(1);
            // The one read of the active version (flow.md): one statement for each of its three tables, the answer build included.
            expect(["qc_sampling_standards", "qc_sampling_ranges", "qc_sampling_cells"].map((table) => readsOf(trace.statements, table))).toEqual([1, 1, 1]);
            // The other mentions: the table lock in SHARE mode before the read (flow.md → Locks step 4, T13), and the
            // stored plans of the answer, which join the labels of their versions.
            expect(mentionsOf(trace.statements, "qc_sampling_standards")).toBe(3);
            expect(trace.statements.filter((text) => /LOCK TABLE\s+"?qc_sampling_standards"?\s+IN SHARE MODE/.test(text))).toHaveLength(1);
            // The plan rows of all decisions: one insert.
            expect(insertsInto(trace.statements, "qc_decision_sampling_plans")).toBe(1);
            // The units by id (BR16): the line units and the item units of the lots are read in batches, so the count of unit reads
            // does not grow with the lots (the five-lot request reads as many times as the one-lot request).
            expect(readsOf(trace.statements, "units")).toBe(readsOf(small.statements, "units"));
        }
    });

    test("T15.17 replay: the resend of the five-lot request sends an equal statement count as the resend of the one-lot request, and no write", async () => {
        const { smallReplay, largeReplay } = await traceSmallAndLarge();

        expect([smallReplay.result.replayed, largeReplay.result.replayed]).toEqual([true, true]);
        expect(smallReplay.statements.length).toBeGreaterThan(0);
        expect(largeReplay.statements.length).toBe(smallReplay.statements.length);
        expect(writesOf(smallReplay.statements)).toEqual([]);
        expect(writesOf(largeReplay.statements)).toEqual([]);
    });

    test("T15.17 no default version: the answer build reuses the null read; the open lot shows NO_ACTIVE_STANDARD and the request reads the version once", async () => {
        // Only a draft exists, so no version is the default and the read of the request returns none (plan 2026-12-09, BR11).
        await commitTemplateDraft(observer, { default_level: "III", full_inspection_limit: 3 });
        // Lot 0 is decided; lot 1 stays in HOLD, so the answer build needs the active version (CODE review be r2, R2-F3).
        const seeded = await seedDecidable([pcsItem(countedLot("150"), countedLot("40"))]);
        const keys = await planKeysOf(seeded);
        const request = await requestOf(seeded, [{ lot: 0, good: 150, sampling_plan_key: keys[0]! }]);

        const { result, statements } = await traceStatements(() => decide(seeded, request));

        expect(result.replayed).toBe(false);
        expect(lotOf(result.incoming, seeded.lot_slugs[1]!).sampling_plan)
            .toMatchObject({ state: "NOT_APPLICABLE", reason: "NO_ACTIVE_STANDARD", plan_key: keys[1]! });
        // The one read of the request (api.md → state table row 5); a second read in the answer build fails this.
        expect(readsOf(statements, "qc_sampling_standards")).toBe(1);
        expect(await prisma.qCDecisionSamplingPlan.count()).toBe(0);
    });
});

// ─── T15.18: Tracking cleanup precondition (N2) ───────────────────────────────

const failureOf = (call: Promise<void>): Promise<unknown> => call.then(() => null, (error: unknown) => error);

/** Every row of one T15.18 fixture that the cleanup must remove, by the ids of the fixture. */
const trackingRowsOf = async (po: TrackingPoFixture, incomingSlug: string) => ({
    po: await prisma.purchaseOrder.count({ where: { id: po.po_id } }),
    incoming: await prisma.qCIncoming.count({ where: { slug: incomingSlug } }),
    receipts: await prisma.purchaseReceipt.count({ where: { po_id: po.po_id } }),
    receipt_items: await prisma.purchaseReceiptItem.count({ where: { po_id: po.po_id } }),
    decisions: await prisma.qCDecision.count({ where: { lot: { incoming: { slug: incomingSlug } } } }),
    plans: await prisma.qCDecisionSamplingPlan.count({ where: { decision: { lot: { incoming: { slug: incomingSlug } } } } }),
});
const TRACKING_GONE = { po: 0, incoming: 0, receipts: 0, receipt_items: 0, decisions: 0, plans: 0 };

describe("T15.18 Tracking cleanup precondition (N2)", () => {
    afterEach(async () => {
        await cleanupCoverage();
    });

    test("T15.18 one: without an active version the decision goes through the service, stores one decision and no plan row, and the whole cleanupCoverage() passes", async () => {
        const { po, incomingSlug } = await seedTrackingDecisionLot();
        const lot = (await incomingOf(incomingSlug)).items![0]!.lots[0]!;
        expect(lot.sampling_plan).toMatchObject({ state: "NOT_APPLICABLE", reason: "NO_ACTIVE_STANDARD" });

        await decideLot(incomingSlug, { good: 600, reject: 0 });

        expect(await trackingRowsOf(po, incomingSlug)).toMatchObject({ po: 1, incoming: 1, decisions: 1, plans: 0 });
        await cleanupCoverage();
        expect(await trackingRowsOf(po, incomingSlug)).toEqual(TRACKING_GONE);
    });

    test("T15.18 two: with an active version the decision has a plan row; a direct cleanupTracking() fails on the plan foreign key and removes nothing; then the whole cleanupCoverage() passes", async () => {
        await publishVersion(1);
        const { po, incomingSlug } = await seedTrackingDecisionLot();
        const lot = (await incomingOf(incomingSlug)).items![0]!.lots[0]!;
        expect(lot.sampling_plan).toMatchObject({ state: "APPLICABLE", lot_qty: 600, sample_size: 125, ac: 10 });

        await decideLot(incomingSlug, { good: 600, reject: 0 });
        const present = await trackingRowsOf(po, incomingSlug);
        expect(present).toMatchObject({ po: 1, incoming: 1, decisions: 1, plans: 1 });
        expect(present.receipts).toBeGreaterThan(0);
        expect(present.receipt_items).toBeGreaterThan(0);

        const failure = await failureOf(cleanupTracking());

        expect(isPrismaForeignKeyError(failure)).toBe(true);
        expect(String(failure)).toContain("qc_decision_sampling_plans_decision_id_fkey");
        expect(await trackingRowsOf(po, incomingSlug)).toEqual(present);

        await cleanupCoverage();

        expect(await trackingRowsOf(po, incomingSlug)).toEqual(TRACKING_GONE);
        // The file leaves no version behind (L494).
        expect(await prisma.qCSamplingStandard.count()).toBe(0);
    });
});

// ─── T13 (plan 2026-12-09-qc-sampling-standard-simplify): the chosen version in the decision write ───────────
// docs/modules/qc/sampling-standard-simplify/api.md → Decision item; flow.md → Main flow — decision with a chosen
// version. An item may name a PUBLISHED version and its reason. The server computes the plan of that version (S10) and
// stores it with the reason and whether the version was the default under the table lock (BR12, BR13).

const UMUM = { name: "Umum AQL 4,0", aql: 4 } as const;
const KRITIS = { name: "Kritis AQL 1,0", aql: 1 } as const;
const REASON = "Botol kaca, supplier baru";

/** "Umum AQL 4,0" first, so it is the default (BR9), then "Kritis AQL 1,0"; both ISO versions at Level II. */
const publishUmumAndKritis = async (): Promise<{ umum: StandardRow; kritis: StandardRow }> => {
    const umum = await publishNamedVersion(observer, 1, UMUM);
    const kritis = await publishNamedVersion(observer, 2, KRITIS);
    return { umum, kritis };
};

/** The live plan of input lot `lot` under `standard`, as the version choice of "Keputusan Kualitas" reads it (T12). */
const chosenPlanOf = async (seeded: SeededPlanIncoming, standard: StandardRow, lot = 0): Promise<QCSamplingPlanLiveDTO> => {
    const plans = await incomingService.samplingPlans(seeded.slug, { standard: standard.slug }, SYSTEM_ACTOR);
    const plan = plans.lots.find((row) => row.lot_slug === seeded.lot_slugs[lot])?.sampling_plan;
    if (!plan) throw new Error(`the version ${standard.slug} gives no plan for the lot ${lot}`);
    return plan;
};

/** The version, the plan values, and the two marks of each stored plan of the seeded Incoming, by lot slug (BR13). */
const markedPlansOf = async (seeded: SeededPlanIncoming) => {
    const rows = await prisma.qCDecisionSamplingPlan.findMany({
        where: { decision: { incoming_id: seeded.id } },
        select: {
            standard_id: true, level: true, lot_min: true, lot_max: true, sample_size: true, ac: true, was_default: true, chosen_reason: true,
            decision: { select: { lot: { select: { slug: true } } } },
        },
    });
    return new Map(rows.map(({ decision, ...row }) => [decision.lot.slug, row]));
};

/** The request with the first item changed by `edit` (the idempotency cases). */
const withFirstItem = (
    request: DecideIncomingInput,
    edit: (item: DecideIncomingInput["decision_items"][number]) => DecideIncomingInput["decision_items"][number],
): DecideIncomingInput => ({ ...request, decision_items: request.decision_items.map((item, index) => (index === 0 ? edit(item) : item)) });

/** Staff keys for a direct request. The PO of the fixture is LOCAL, so `purchase:local:read` is its category grant (S05). */
const DECIDER = [PERMISSIONS.qc.incomingDecide, PERMISSIONS.purchase.localRead];
const CHOOSER = [...DECIDER, PERMISSIONS.qc.incomingSamplingChoose];
const STAFF = { id: TEST_STAFF_ID, email: "staff@test.local" };

/** A direct POST of the decision request through the app (route, then service) by a staff user with `perms`. */
const postDecision = async (seeded: SeededPlanIncoming, request: DecideIncomingInput, perms: readonly string[]): Promise<Response> => {
    const token = await encryptAccess({ sub: STAFF.id, role: "staff", perms: [...perms], is_system: false, email: STAFF.email });
    return app.request(`/api/app/qc/incoming/${seeded.slug}/decisions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(request),
    });
};
const codeOf = async (res: Response): Promise<string> => ((await res.json()) as { code: string }).code;

describe("T13 chosen version (AC14, AC17, BR12, BR13)", () => {
    test("T13 a user with the choose key decides a lot of 1.000 on 'Kritis AQL 1,0' with a reason: 201; the stored plan is n unit 80, Ac 2 of that version with was_default false and the reason; the detail shows them and the actor (AC14, AC17)", async () => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
        const chosen = await chosenPlanOf(seeded, kritis);
        expect(chosen).toMatchObject({ state: "APPLICABLE", level: "II", sample_size: 80, ac: 2, re: 3 });
        const request = await requestOf(seeded, [{ lot: 0, good: 1000, sampling_standard_slug: kritis.slug, sampling_reason: REASON, sampling_plan_key: chosen.plan_key}]);

        const res = await postDecision(seeded, request, CHOOSER);

        expect(res.status).toBe(201);
        expect((await markedPlansOf(seeded)).get(seeded.lot_slugs[0]!)).toEqual({
            standard_id: kritis.id, level: "II", lot_min: 501, lot_max: 1200, sample_size: 80, ac: 2, was_default: false, chosen_reason: REASON,
        });
        // "Riwayat": the version name without the default mark, the reason, and the actor (AC17).
        const decision = lotOf(await detailOf(seeded), seeded.lot_slugs[0]!).decisions.at(-1);
        expect(decision?.created_by).toBe(STAFF.email);
        expect(decision?.sampling_plan).toEqual(storedFormOf(chosen, { was_default: false, chosen_reason: REASON }));
    });

    test("T13 a decision without a version stores the plan of the default 'Umum AQL 4,0' with was_default true and no reason (BR11, BR13)", async () => {
        const { umum } = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
        const [key] = await planKeysOf(seeded);

        await decide(seeded, await requestOf(seeded, [{ lot: 0, good: 1000, sampling_plan_key: key! }]));

        expect((await markedPlansOf(seeded)).get(seeded.lot_slugs[0]!)).toEqual({
            standard_id: umum.id, level: "II", lot_min: 501, lot_max: 1200, sample_size: 80, ac: 7, was_default: true, chosen_reason: null,
        });
    });

    test("L2 a decision that names the default version with a reason stores was_default true and chosen_reason null (BR13, data.md → chosen_reason, api.md → stored plan)", async () => {
        const { umum } = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
        const chosen = await chosenPlanOf(seeded, umum);

        await decide(seeded, await requestOf(seeded, [{ lot: 0, good: 1000, sampling_standard_slug: umum.slug, sampling_reason: REASON, sampling_plan_key: chosen.plan_key}]));

        expect((await markedPlansOf(seeded)).get(seeded.lot_slugs[0]!)).toMatchObject({ standard_id: umum.id, ac: 7, was_default: true, chosen_reason: null });
        // "Riwayat": the default mark and no reason.
        expect(lotOf(await detailOf(seeded), seeded.lot_slugs[0]!).decisions.at(-1)?.sampling_plan).toEqual(storedFormOf(chosen, { was_default: true, chosen_reason: null }));
    });

    test("L2 the request hash keeps the reason of a decision that names the default: a resend with another reason answers 409 IDEMPOTENCY_CONFLICT, the same resend replays (T13 hash rule, L464)", async () => {
        const { umum } = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
        const chosen = await chosenPlanOf(seeded, umum);
        const request = await requestOf(seeded, [{ lot: 0, good: 1000, sampling_standard_slug: umum.slug, sampling_reason: REASON, sampling_plan_key: chosen.plan_key}]);
        expect((await decide(seeded, request)).replayed).toBe(false);
        const after = await decisionStateOf(seeded);

        await expect(decide(seeded, withFirstItem(request, (item) => ({ ...item, sampling_reason: "Supplier baru" })))).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });

        expect(await decisionStateOf(seeded)).toEqual(after);
        expect((await decide(seeded, request)).replayed).toBe(true);
    });
});

describe("T13 choice without the key (AC15, AB1)", () => {
    test.each([["'Kritis AQL 1,0'", "kritis"], ["the default 'Umum AQL 4,0'", "umum"]] as const)(
        "T13 a user with qc:incoming:decide and without qc:incoming:sampling-choose sends %s for a lot: 403 FORBIDDEN; nothing stored",
        async (_label, which) => {
            const versions = await publishUmumAndKritis();
            const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
            // The key of the shown plan travels with the choice (s01-F1, BR14); the key check comes after the permission check.
            const { plan_key } = await chosenPlanOf(seeded, versions[which]);
            const request = await requestOf(seeded, [{ lot: 0, good: 1000, sampling_standard_slug: versions[which].slug, sampling_reason: REASON, sampling_plan_key: plan_key }]);
            const before = await decisionStateOf(seeded);

            const res = await postDecision(seeded, request, DECIDER);

            expect(res.status).toBe(403);
            expect(await codeOf(res)).toBe("FORBIDDEN");
            expect(await decisionStateOf(seeded)).toEqual(before);
        },
    );
});

describe("T13 reason (AC16, AB3)", () => {
    type ReasonCase = [label: string, row: (versionSlug: string) => Pick<DecisionRow, "sampling_standard_slug" | "sampling_reason">];
    const REASON_CASES: ReasonCase[] = [
        ["a version without a reason", (slug) => ({ sampling_standard_slug: slug })],
        ["a reason of only spaces", (slug) => ({ sampling_standard_slug: slug, sampling_reason: "   " })],
        ["a reason of 501 characters", (slug) => ({ sampling_standard_slug: slug, sampling_reason: "a".repeat(501) })],
        ["a reason without a version", () => ({ sampling_reason: REASON })],
        // CODE branch r1 s01-F1 (BR14): a choice without the key of the shown plan cannot skip the plan check.
        ["a version and a reason without sampling_plan_key", (slug) => ({ sampling_standard_slug: slug, sampling_reason: REASON })],
    ];

    test.each(REASON_CASES)("T13 a direct request with %s: 422 VALIDATION_ERROR; nothing stored", async (_label, rowOf) => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
        const request = await requestOf(seeded, [{ lot: 0, good: 1000, ...rowOf(kritis.slug) }]);
        const before = await decisionStateOf(seeded);

        const res = await postDecision(seeded, request, CHOOSER);

        expect(res.status).toBe(422);
        expect(await codeOf(res)).toBe("VALIDATION_ERROR");
        expect(await decisionStateOf(seeded)).toEqual(before);
    });

    test("CODE be r1 F2: a reason with a NUL character for 'Kritis AQL 1,0' answers 422 VALIDATION_ERROR on sampling_reason; no decision, posting, or plan row", async () => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
        const chosen = await chosenPlanOf(seeded, kritis);
        const request = await requestOf(seeded, [{ lot: 0, good: 1000, sampling_standard_slug: kritis.slug, sampling_reason: "Botol\u0000kaca", sampling_plan_key: chosen.plan_key }]);
        const before = await decisionStateOf(seeded);

        const res = await postDecision(seeded, request, CHOOSER);

        expect(res.status).toBe(422);
        const body = (await res.json()) as { code: string; details?: Array<{ path: Array<string | number> }> };
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(body.details?.map((issue) => issue.path)).toEqual([["decision_items", 0, "sampling_reason"]]);
        expect(await decisionStateOf(seeded)).toEqual(before);
        expect(before).toMatchObject({ decisions: 0, plans: 0 });
    });

    test("T13 a reason of 500 characters is accepted and stored whole", async () => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
        const chosen = await chosenPlanOf(seeded, kritis);
        const reason = "a".repeat(500);
        const request = await requestOf(seeded, [{ lot: 0, good: 1000, sampling_standard_slug: kritis.slug, sampling_reason: reason, sampling_plan_key: chosen.plan_key}]);

        const res = await postDecision(seeded, request, CHOOSER);

        expect(res.status).toBe(201);
        expect((await markedPlansOf(seeded)).get(seeded.lot_slugs[0]!)?.chosen_reason).toBe(reason);
    });
});

describe("T13 a version that is not PUBLISHED, and a moved default (AC18, AC19, AC20, AB2, BR14)", () => {
    type ClosedCase = [label: string, slugOf: (versions: { umum: StandardRow; kritis: StandardRow }) => Promise<string>];
    const CLOSED: ClosedCase[] = [
        ["the draft", async () => (await commitTemplateDraft(observer, { name: "Draft Kritis" })).slug],
        ["an archived version", async ({ kritis }) => {
            await commitArchive(observer, kritis);
            return kritis.slug;
        }],
        ["an unknown slug", async () => `qcs-unknown-${crypto.randomUUID()}`],
    ];

    test.each(CLOSED)("T13 a direct request that names %s for a lot: 409 SAMPLING_PLAN_CHANGED; no decision, stock posting, follow-up, or plan (AC20, AB2)", async (_label, slugOf) => {
        const versions = await publishUmumAndKritis();
        // A COUNT Incoming and a REJECT: a decision that passed would also open a follow-up of the PO (BR6).
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))], { coverage_rule: "COUNT" });
        const slug = await slugOf(versions);
        const request = await requestOf(seeded, [{ lot: 0, good: 900, reject: 100, sampling_standard_slug: slug, sampling_reason: REASON }]);
        const before = await decisionStateOf(seeded);

        await expect(decide(seeded, request)).rejects.toMatchObject({ code: "SAMPLING_PLAN_CHANGED", statusCode: 409 });

        expect(await decisionStateOf(seeded)).toEqual(before);
    });

    test("T13 the dialog shows 'Kritis AQL 1,0', another session archives it, and the submit with its plan key: 409 SAMPLING_PLAN_CHANGED; nothing stored; the detail then shows the plan of the default (AC18)", async () => {
        const { umum, kritis } = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
        const chosen = await chosenPlanOf(seeded, kritis);
        const request = await requestOf(seeded, [{ lot: 0, good: 1000, sampling_standard_slug: kritis.slug, sampling_reason: REASON, sampling_plan_key: chosen.plan_key}]);
        await commitArchive(observer, kritis);
        const before = await decisionStateOf(seeded);

        await expect(decide(seeded, request)).rejects.toMatchObject({ code: "SAMPLING_PLAN_CHANGED", statusCode: 409 });

        expect(await decisionStateOf(seeded)).toEqual(before);
        expect(lotOf(await detailOf(seeded), seeded.lot_slugs[0]!).sampling_plan)
            .toMatchObject({ state: "APPLICABLE", standard: { slug: umum.slug, name: UMUM.name, is_default: true }, sample_size: 80, ac: 7 });
    });

    test("T13 the dialog shows the default 'Umum AQL 4,0', another session sets 'Kritis AQL 1,0' as the default, and the submit with the plan key: 409 SAMPLING_PLAN_CHANGED; nothing stored (AC19)", async () => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
        const [key] = await planKeysOf(seeded);
        const request = await requestOf(seeded, [{ lot: 0, good: 1000, sampling_plan_key: key! }]);
        await commitDefaultMove(observer, kritis);
        const before = await decisionStateOf(seeded);

        await expect(decide(seeded, request)).rejects.toMatchObject({ code: "SAMPLING_PLAN_CHANGED", statusCode: 409 });

        expect(await decisionStateOf(seeded)).toEqual(before);
    });
});

describe("T13 a lot without a plan (AC29)", () => {
    /** Lot A: a counted PCS lot of 1.000. Lot B: a counted lot of 150 with the unit ML, so it has no plan (UNIT_NOT_PCS). */
    const seedLotsAAndB = (): Promise<SeededPlanIncoming> => seedDecidable([pcsItem(countedLot("1000")), { unit: "ML", lots: [countedLot("150")] }]);

    test("T13 'Kritis AQL 1,0' with a reason for lot A and lot B without a version: A stores the plan of that version with the reason; B stores no plan, no version, and no reason", async () => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedLotsAAndB();
        const chosen = await chosenPlanOf(seeded, kritis);
        const [, keyOfB] = await planKeysOf(seeded);
        const request = await requestOf(seeded, [
            { lot: 0, good: 1000, sampling_standard_slug: kritis.slug, sampling_reason: REASON, sampling_plan_key: chosen.plan_key},
            { lot: 1, good: 150, sampling_plan_key: keyOfB! },
        ]);

        const { incoming } = await decide(seeded, request);

        const plans = await markedPlansOf(seeded);
        expect([...plans.keys()]).toEqual([seeded.lot_slugs[0]!]);
        expect(plans.get(seeded.lot_slugs[0]!)).toMatchObject({ standard_id: kritis.id, sample_size: 80, ac: 2, was_default: false, chosen_reason: REASON });
        expect(lotOf(incoming, seeded.lot_slugs[1]!).decisions).toHaveLength(1);
        expect(lotOf(incoming, seeded.lot_slugs[1]!).decisions[0]).not.toHaveProperty("sampling_plan");
    });

    test("T13 a direct request that sends a version for lot B: 409 SAMPLING_PLAN_CHANGED; nothing stored for A or B", async () => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedLotsAAndB();
        const request = await requestOf(seeded, [
            { lot: 0, good: 1000 },
            { lot: 1, good: 150, sampling_standard_slug: kritis.slug, sampling_reason: REASON },
        ]);
        const before = await decisionStateOf(seeded);

        await expect(decide(seeded, request)).rejects.toMatchObject({ code: "SAMPLING_PLAN_CHANGED", statusCode: 409 });

        expect(await decisionStateOf(seeded)).toEqual(before);
    });
});

describe("T13 idempotency of a chosen version (S11, T08)", () => {
    /** A lot of 150 decided in part on 'Kritis AQL 1,0' (91–150 × II: 13 / 0 / 1), so a second decision of it could pass. */
    const chosenRequest = async () => {
        const versions = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("150"))]);
        const chosen = await chosenPlanOf(seeded, versions.kritis);
        const request = await requestOf(seeded, [
            { lot: 0, good: 50, sampling_standard_slug: versions.kritis.slug, sampling_reason: REASON, sampling_plan_key: chosen.plan_key},
        ]);
        return { ...versions, seeded, request };
    };

    test("T13 a resend of the same key returns the first result; one decision and one plan row exist", async () => {
        const { seeded, request } = await chosenRequest();

        const first = await decide(seeded, request);
        const resend = await decide(seeded, request);

        expect([first.replayed, resend.replayed]).toEqual([false, true]);
        expect(wireOf(resend.incoming)).toEqual(wireOf(first.incoming));
        expect(await prisma.qCDecision.count({ where: { incoming_id: seeded.id } })).toBe(1);
        expect(await prisma.qCDecisionSamplingPlan.count()).toBe(1);
    });

    type Change = [label: string, change: (request: DecideIncomingInput, umum: StandardRow) => DecideIncomingInput];
    const CHANGES: Change[] = [
        ["another reason", (request) => withFirstItem(request, (item) => ({ ...item, sampling_reason: "Supplier baru" }))],
        ["another version", (request, umum) => withFirstItem(request, (item) => ({ ...item, sampling_standard_slug: umum.slug }))],
        ["no version and no reason", (request) => withFirstItem(request, ({ sampling_standard_slug: _slug, sampling_reason: _reason, ...item }) => item)],
    ];

    test.each(CHANGES)("T13 the same idempotency key with %s answers 409 IDEMPOTENCY_CONFLICT and stores nothing more", async (_label, change) => {
        const { umum, seeded, request } = await chosenRequest();
        expect((await decide(seeded, request)).replayed).toBe(false);
        const after = await decisionStateOf(seeded);

        await expect(decide(seeded, change(request, umum))).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });

        expect(await decisionStateOf(seeded)).toEqual(after);
        expect(after.decisions).toBe(1);
    });
});

/**
 * T13 (L464, api.md → Decision item): the request hash of a decision retry with `sampling_plan_key` and without the two
 * new fields, recorded from the code at 151e268c0 (before T13) with /tmp/qcss-be/t13-old-hash.ts. That script imports
 * `qcRequestHash` and `dec` of qc.shared.ts and copies `decisionItemsHash` of incoming.service.ts:1593-1605 at
 * 151e268c0. The request is `PRE_T13_REQUEST`.
 */
const PRE_T13_DECISION_HASH = "95105f9a587a574045f7f7edc59cbcf850e9aa93e39358c2c065560ea5dfa8de";
const PRE_T13_REQUEST = {
    tag: "t13old",
    slug: "qcsp-in-t13old",
    body: {
        expected_version: 1,
        decision_items: [{ lot_slug: "qcsp-lot-t13old-0", expected_lot_version: 1, good_qty: 100, reject_qty: 0, sampling_plan_key: "ab".repeat(32) }],
    },
};

describe("T13 old retry (L464)", () => {
    test("T13 a resend of a decision stored before T13, with sampling_plan_key and without the new fields, answers 200 with the stored result", async () => {
        const seeded = await seedPlanIncoming([pcsItem({ received: "100", counted: "100", decisions: [{}] })], { tag: PRE_T13_REQUEST.tag });
        expect([seeded.slug, seeded.lot_slugs[0]]).toEqual([PRE_T13_REQUEST.slug, PRE_T13_REQUEST.body.decision_items[0]!.lot_slug]);
        const idempotencyKey = crypto.randomUUID();
        const stored = await storeDecisionReplay(seeded, { actor: STAFF, idempotency_key: idempotencyKey, request_hash: PRE_T13_DECISION_HASH, decision_index: 0 });
        const before = await decisionStateOf(seeded);

        const res = await postDecision(seeded, { ...PRE_T13_REQUEST.body, idempotency_key: idempotencyKey }, DECIDER);

        expect(res.status).toBe(200);
        // The controller adds the replay mark to the stored result (incoming.controller.ts → decisionHandler).
        expect(((await res.json()) as { data: unknown }).data).toEqual({ ...stored, replayed: true });
        expect(await decisionStateOf(seeded)).toEqual(before);
    });
});

// ─── CODE be r1 F3: the request log of the decision route (S03, BR13) ────────
// "Alasan memakai standar ini" is free text that the key filter of the logger does not mask. The request log keeps the
// metadata of a decision request without its body, accepted or refused; the activity log keeps its line.

const LOG_REASON = "Alasan-F3-request-log";
const decisionPathOf = (seeded: SeededPlanIncoming): string => `/api/app/qc/incoming/${seeded.slug}/decisions`;

/** A POST of the decision request with an explicit Content-Length, so the raw-body re-read path of a refusal is reachable. */
const postDecisionWithLength = async (seeded: SeededPlanIncoming, request: DecideIncomingInput, perms: readonly string[]): Promise<Response> => {
    const token = await encryptAccess({ sub: STAFF.id, role: "staff", perms: [...perms], is_system: false, email: STAFF.email });
    const text = JSON.stringify(request);
    return app.request(decisionPathOf(seeded), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(text)) },
        body: text,
    });
};

/** The activity log rows of the seeded Incoming: the controller names its slug. */
const activityOf = (seeded: SeededPlanIncoming) => prisma.loggingActivity.findMany({
    where: { description: { contains: seeded.slug } },
    orderBy: { id: "asc" },
    select: { email: true, activity: true, description: true },
});

describe("CODE be r1 F3 the request log keeps no body of a decision request (S03, BR13)", () => {
    const http = spyOn(logger, "http");
    const warn = spyOn(logger, "warn");
    const requestLogsFor = (path: string): Array<Record<string, unknown>> =>
        ([...http.mock.calls, ...warn.mock.calls] as unknown[][])
            .map((call) => call[1] as Record<string, unknown> | undefined)
            .filter((meta): meta is Record<string, unknown> => meta?.["path"] === path);
    const loggedText = (): string => JSON.stringify([http.mock.calls, warn.mock.calls]);

    afterAll(() => {
        http.mockRestore();
        warn.mockRestore();
    });

    test("F3 an accepted decision on 'Kritis AQL 1,0' with a reason: one log entry with the method, the path, status 201, and the request id, no body, no reason; one activity log row", async () => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
        const chosen = await chosenPlanOf(seeded, kritis);
        const request = await requestOf(seeded, [{ lot: 0, good: 1000, sampling_standard_slug: kritis.slug, sampling_reason: LOG_REASON, sampling_plan_key: chosen.plan_key }]);
        const activityBefore = await activityOf(seeded);
        http.mockClear();
        warn.mockClear();

        const res = await postDecisionWithLength(seeded, request, CHOOSER);

        expect(res.status).toBe(201);
        const entries = requestLogsFor(decisionPathOf(seeded));
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ method: "POST", status: 201, requestId: expect.any(String) });
        expect(entries[0]).not.toHaveProperty("body");
        expect(loggedText()).not.toContain(LOG_REASON);
        expect((await activityOf(seeded)).slice(activityBefore.length)).toEqual([
            { email: STAFF.email, activity: "CREATE", description: expect.stringContaining(seeded.slug) },
        ]);
        expect((await markedPlansOf(seeded)).get(seeded.lot_slugs[0]!)?.chosen_reason).toBe(LOG_REASON);
    });

    type RefusedCase = [label: string, status: number, code: string, perms: readonly string[], row: (versionSlug: string, planKey: string) => Pick<DecisionRow, "sampling_standard_slug" | "sampling_reason" | "sampling_plan_key">];
    const REFUSED_CASES: RefusedCase[] = [
        ["a reason without a version (the refused body is re-read)", 422, "VALIDATION_ERROR", CHOOSER, () => ({ sampling_reason: LOG_REASON })],
        ["a choice without qc:incoming:sampling-choose (refused after validation)", 403, "FORBIDDEN", DECIDER, (slug, planKey) => ({ sampling_standard_slug: slug, sampling_reason: LOG_REASON, sampling_plan_key: planKey })],
    ];

    test.each(REFUSED_CASES)("F3 a refused decision with %s: one log entry with the answer status and the request id, no body, no reason; no activity log row", async (_label, status, code, perms, rowOf) => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedDecidable([pcsItem(countedLot("1000"))]);
        const request = await requestOf(seeded, [{ lot: 0, good: 1000, ...rowOf(kritis.slug, (await chosenPlanOf(seeded, kritis)).plan_key) }]);
        const activityBefore = await activityOf(seeded);
        http.mockClear();
        warn.mockClear();

        const res = await postDecisionWithLength(seeded, request, perms);

        expect(res.status).toBe(status);
        expect(await codeOf(res)).toBe(code);
        const entries = requestLogsFor(decisionPathOf(seeded));
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ method: "POST", status, requestId: expect.any(String) });
        expect(entries[0]).not.toHaveProperty("body");
        expect(loggedText()).not.toContain(LOG_REASON);
        expect(await activityOf(seeded)).toEqual(activityBefore);
    });
});
