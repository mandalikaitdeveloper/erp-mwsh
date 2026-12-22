import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { connectTestClient, type StandardRow } from "../sampling-standard/sampling-standard.fixture.js";
import { checkItem, decisionBody, specialTestItem, type CheckRow } from "./incoming.decision-body.fixture.js";
import { seedSampledLot } from "./incoming.decision-lot.fixture.js";
import { seedHold } from "./incoming.decision-place.fixture.js";
import { LOCAL_PURCHASE_KEYS, QC_INCOMING_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";
import { countedLot, decisionStateOf, pcsItem, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// qc special-test-required BR5–BR9, AC6–AC13, AB1 (docs/modules/qc/special-test-required/api.md → Refusal).
// The counted PCS lot of 1.000 in Gudang QC has a visual plan "Umum AQL 4,0". N5: the staff actor holds the QC and the purchase keys.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(async () => {
    await cleanupItemAndPlanIncoming();
    put.mockReset().mockImplementation(async () => {});
    del.mockReset().mockImplementation(async () => {});
});
afterEach(cleanupItemAndPlanIncoming);

const UJI_KHUSUS = { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" } as const;
const ANY_KEY = "a".repeat(64);
const REQUIRED_CODE = "QC_SPECIAL_TEST_REQUIRED";
const ADD_MESSAGE = "Item ini wajib uji khusus. Tambahkan minimal satu uji khusus.";
const NO_DEFAULT_MESSAGE = "Item ini wajib uji khusus. Minta Kepala QC menetapkan Default Uji Khusus.";
const decideKeys = [...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS];

const markSpecialDefault = async (standard: StandardRow): Promise<void> => {
    const { version } = await samplingStandardService.detail(standard.slug);
    await samplingStandardService.setSpecialDefault(standard.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
};

/** The lot with a plan; `mark` publishes and marks a Default Uji Khusus; `flag` sets "Wajib uji khusus" on its item. */
const seedLot = async (input: { mark?: boolean; flag?: boolean } = {}) => {
    const seeded = await seedSampledLot(observer, { place: "QC_WAREHOUSE" });
    if (input.mark !== false) await markSpecialDefault(await publishNamedVersion(observer, 2, UJI_KHUSUS));
    if (input.flag !== false) await setFlag(seeded, true);
    return seeded;
};
const setFlag = async (seeded: SeededPlanIncoming, value: boolean): Promise<void> => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! }, select: { item_id: true } });
    await prisma.item.update({ where: { id: lot.item_id! }, data: { special_test_required: value } });
};

const lotOf = async (seeded: SeededPlanIncoming) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return { view, row: view.items!.flatMap((item) => item.lots).find((candidate) => candidate.slug === seeded.lot_slugs[0])! };
};
/** A check on a fresh detail read; `withTest` adds one special test on the special plan key. */
const checkOf = async (seeded: SeededPlanIncoming, entry: CheckRow, withTest = false): Promise<DecideIncomingInput> => {
    const { view, row } = await lotOf(seeded);
    return decisionBody(view, [checkItem(row, {
        sampling_plan_key: row.sampling_plan?.plan_key ?? "",
        ...entry,
        ...(withTest && { special_tests: [specialTestItem(row.special_plan?.plan_key ?? ANY_KEY)] }),
    })]);
};
const decideAs = (seeded: { slug: string }, request: DecideIncomingInput, actor: QCActor = SYSTEM_ACTOR) =>
    incomingService.recordDecisions(seeded.slug, request, actor);
const refusalOf = async (call: Promise<unknown>) => {
    const error = await call.then(() => null, (reason: unknown) => reason);
    expect(error).not.toBeNull();
    const { statusCode, code, message, details } = error as { statusCode: number; code: string; message: string; details?: Array<{ path: unknown }> };
    return { statusCode, code, message, paths: (details ?? []).map((issue) => issue.path) };
};
const savedStateOf = async (seeded: SeededPlanIncoming) => ({
    ...(await decisionStateOf(seeded)),
    special_tests: await prisma.qCDecisionSpecialTest.count(),
});

describe("the detail field (AC6)", () => {
    test("AC6 sends special_test_required on the lot: true for a flagged item, false for another", async () => {
        const seeded = await seedLot();
        const flagged = (await lotOf(seeded)).row.special_test_required;
        await setFlag(seeded, false);
        const unflagged = (await lotOf(seeded)).row.special_test_required;

        expect([flagged, unflagged]).toEqual([true, false]);
    });
});

describe("the refusal of a check without a special test (BR6–BR9, AB1)", () => {
    test("AC7, AB1 a Release without special tests is refused with 422 QC_SPECIAL_TEST_REQUIRED and nothing is stored", async () => {
        const seeded = await seedLot();
        const before = await savedStateOf(seeded);

        const refused = await refusalOf(decideAs(seeded, await checkOf(seeded, {})));

        expect(refused).toMatchObject({ statusCode: 422, code: REQUIRED_CODE, message: ADD_MESSAGE, paths: [["decision_items", 0, "special_tests"]] });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AC8 a Release with one special test on the Default Uji Khusus saves and stores the test", async () => {
        const seeded = await seedLot();

        await decideAs(seeded, await checkOf(seeded, {}, true));

        expect(await prisma.qCDecisionSpecialTest.count({ where: { decision: { lot_id: seeded.lot_ids[0]! } } })).toBe(1);
    });

    test("AC9 the rejection of the whole lot (after a HOLD) saves without a special test", async () => {
        const seeded = await seedLot();
        await seedHold(seeded.lot_ids[0]!, 9);

        await decideAs(seeded, await checkOf(seeded, { result: "REJECT_LOT", total_reject_qty: undefined, sampling_plan_key: undefined }));

        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]!, result: "DECIDED" } })).toBe(1);
    });

    test("BR7 a follow-up that reuses the first sample saves without a special test", async () => {
        const seeded = await seedLot();
        await seedHold(seeded.lot_ids[0]!, 9);

        await decideAs(seeded, await checkOf(seeded, { deviation_reason: "Lolos sortir", sampling_plan_key: undefined }));

        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]!, result: "RELEASED" } })).toBe(1);
    });

    test("AC11, BR8 no Default Uji Khusus and no sampling-choose key: 422 with the message to ask the Kepala QC", async () => {
        const seeded = await seedLot({ mark: false });
        const actor = staffActor(decideKeys);
        const before = await savedStateOf(seeded);

        const refused = await refusalOf(decideAs(seeded, await checkOf(seeded, {}), actor));

        expect(refused).toMatchObject({ statusCode: 422, code: REQUIRED_CODE, message: NO_DEFAULT_MESSAGE });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AC12, BR9 a flag turned on after the detail read applies at save", async () => {
        const seeded = await seedLot({ flag: false });
        const opened = await checkOf(seeded, {});

        await setFlag(seeded, true);

        expect(await refusalOf(decideAs(seeded, opened))).toMatchObject({ statusCode: 422, code: REQUIRED_CODE });
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(0);
    });

    test("AC13, BR10 an unflagged item saves a check without a special test as today", async () => {
        const seeded = await seedLot({ flag: false });

        await decideAs(seeded, await checkOf(seeded, {}));

        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]!, result: "RELEASED" } })).toBe(1);
    });

    test("AC10, BR7 a flagged lot without a sampling plan saves without a special test", async () => {
        // No published version means no Rencana Sampling (sampling-standard-simplify BR12).
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))], { coverage_rule: "COUNT", hold_balance: true });
        await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { coverage_rule: "DIRECT" } });
        await prisma.qCLot.updateMany({ where: { incoming_id: seeded.id }, data: { stock_place: "QC_WAREHOUSE" } });
        await setFlag(seeded, true);

        await decideAs(seeded, await checkOf(seeded, { sampling_plan_key: undefined }));

        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]!, result: "RELEASED" } })).toBe(1);
    });

    test("the actor of the QC keys alone (staff) also gets the refusal, not a 403, when the flag holds", async () => {
        const seeded = await seedLot();
        const actor = staffActor([...decideKeys, PERMISSIONS.qc.incomingSamplingChoose]);

        expect(await refusalOf(decideAs(seeded, await checkOf(seeded, {}), actor))).toMatchObject({ statusCode: 422, code: REQUIRED_CODE });
    });
});
