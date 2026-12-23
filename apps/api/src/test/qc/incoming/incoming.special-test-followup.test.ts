import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { startDecisionQuantities } from "@erp/shared/qc/incoming/decision-calculation";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import { legacyStockMovement } from "../../fixtures/legacy-rows.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { loadDecisionHistory, toDecisionLot } from "../../../modules/application/qc/incoming/internal/incoming-decision-rules.shared.js";
import { lockItemLots } from "../../../modules/application/qc/internal/qc.shared.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { traceStatements } from "../../fixtures/statements.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupQcItemFixture, seedFixtureWarehouse } from "../qc-item.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { countBody, countItem } from "./incoming.count-body.fixture.js";
import { checkItem, decisionBody, defectItem, NEW_SAMPLE, recheckRow, specialTestItem, type CheckRow, type SpecialTestItem } from "./incoming.decision-body.fixture.js";
import { decide, decisionsOf, finalRequestOf, finish, seedSampledLot, THREE } from "./incoming.decision-lot.fixture.js";
import { jakartaDate, LOCAL_PURCHASE_KEYS, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { BASE, send, token as staffToken } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// The follow-ups of a check with a special test (docs/modules/qc/special-test/README.md BR16, BR20, BR21, BR26, BR27; AC49, AC50;
// flow.md → Change 2026-12-22; docs/plans/2026-12-22-qc-no-destructive-test.md T7). L1 (README → Acceptance criteria): the counted
// PCS lot of 1.000, a DIRECT lot in Gudang QC. The visual default "Umum AQL 4,0" (Level II) gives n 80, Ac 7 / Re 8; the Default Uji
// Khusus "Uji Khusus AQL 1,0" (Level S2) gives n 13, Ac 0 / Re 1. No check posts a Goods Issue, so the lot keeps 1.000 undecided.
// AC49: Hold with the visual lines of 3 and the special test "Uji Bocor" (13 pcs) with its line of 1, each line with a photo.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
// The fixture warehouse of a Penyerahan goes after the QC rows and the item stock that reference it.
const cleanup = async () => {
    await cleanupPlanIncoming();
    await cleanupQcItemFixture();
};
beforeEach(async () => {
    await cleanup();
    put.mockReset().mockImplementation(async () => {});
    del.mockReset().mockImplementation(async () => {});
});
afterEach(cleanup);

const UJI_KHUSUS = { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" } as const;

/** L1 (one lot, or `lots` lots of 1.000), with "Uji Khusus AQL 1,0" (version 2) marked "Default Uji Khusus". */
const seedL1 = async (lots = 1): Promise<SeededPlanIncoming> => {
    const seeded = await seedSampledLot(observer, { place: "QC_WAREHOUSE", lots });
    const special = await publishNamedVersion(observer, 2, UJI_KHUSUS);
    const { version } = await samplingStandardService.detail(special.slug);
    await samplingStandardService.setSpecialDefault(special.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
    return seeded;
};

const lotOf = async (seeded: SeededPlanIncoming, index = 0) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return { view, row: view.items!.flatMap((item) => item.lots).find((candidate) => candidate.slug === seeded.lot_slugs[index])! };
};
/** A check of lot 0 on a fresh detail read; `tests` gets the `special_plan` key that the detail shows for the lot. */
const checkOf = async (seeded: SeededPlanIncoming, entry: CheckRow, tests?: (key: string) => SpecialTestItem[]): Promise<DecideIncomingInput> => {
    const { view, row } = await lotOf(seeded);
    return decisionBody(view, [checkItem(row, { ...entry, ...(tests && { special_tests: tests(row.special_plan!.plan_key) }) })]);
};
/** "Uji Bocor" with one baris issue of 1 (its Re) and the photo at `photo`. */
const leaking = (key: string, row: Partial<SpecialTestItem> = {}, photo = 1): SpecialTestItem =>
    specialTestItem(key, { defects: [defectItem(1, "Bocor", [photo])], ...row });

/** AC49 on lot 0: Hold with the visual lines of 3 and the special test of 13 with its line of 1. */
const saveAc49 = async (seeded: SeededPlanIncoming) => decide(seeded, await checkOf(seeded, { result: "HOLD", defects: THREE }, (key) => [leaking(key, {}, 3)]));
/** Cek ulang of lot 0 with one visual issue and the special test without an issue (full-inspection BR15). */
const saveRecheck = async (seeded: SeededPlanIncoming, row?: CheckRow) => decide(seeded, await checkOf(seeded, recheckRow(row), (key) => [specialTestItem(key)]));
/** "Tolak seluruh lot" of lot 0 from the follow-up of its HOLD. */
const rejectLotOf = async (seeded: SeededPlanIncoming) => decide(seeded, await checkOf(seeded, { result: "REJECT_LOT", total_reject_qty: undefined }));

const lotQuantities = async (lotId: string) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: lotId } });
    return { hold: Number(lot.hold_qty), good: Number(lot.good_qty), reject: Number(lot.reject_qty), issued: Number(lot.issued_permanent_qty), status: lot.quality_status };
};
const holdBalance = async (seeded: SeededPlanIncoming): Promise<number> => {
    const rows = await prisma.itemStockBalance.findMany({ where: { item_id: seeded.item_ids[0]!, warehouse_id: seeded.qc_warehouse_id, stock_condition: "HOLD" } });
    return rows.reduce((total, row) => total + Number(row.qty), 0);
};
/** The base of "Hasil sortir" of lot 0 as the follow-up opens it: Diperiksa (good_qty) and the open issue (reject_qty), BR26. */
const sortingBaseOf = (seeded: SeededPlanIncoming) => prisma.$transaction(async (tx) => {
    const [lot] = await lockItemLots(tx, [seeded.lot_ids[0]!]);
    return startDecisionQuantities(toDecisionLot(lot!, await loadDecisionHistory(tx, lot!.id), null));
});
/** The decision rows of lot 0 that the detail shows, oldest first (Riwayat). */
const decisionViewsOf = async (seeded: SeededPlanIncoming) => (await lotOf(seeded)).row.decisions;

/** The movement counts of both ledgers: the QC stock posts on the item ledger, never on stock_movements (back-merge BR2). */
const movementCounts = async () => ({ legacy_movements: await legacyStockMovement.count(), item_stock_movements: await prisma.itemStockMovement.count() });
const readsOf = (statements: readonly string[], table: string): number =>
    statements.filter((text) => new RegExp(`FROM\\s+(?:"public"\\.)?"?${table}"?(?!\\w)`).test(text)).length;

describe("the follow-up of a Hold with a special test (BR26, BR27)", () => {
    test("AC49: the Hold holds 1.000, and the follow-up sorts 996 with the open issue 4; its Release posts no Goods Issue and keeps 1.000 undecided", async () => {
        const seeded = await seedL1();
        await saveAc49(seeded);
        const [hold] = await decisionsOf(seeded.lot_ids[0]!);
        expect([hold!.result, Number(hold!.held_qty)]).toEqual(["HOLD", 1000]);
        // BR26: the 3 visual issues and the 1 of the special test are open; nothing left the lot.
        expect(await sortingBaseOf(seeded)).toEqual({ good_qty: 996, reject_qty: 4 });
        const movements = await movementCounts();

        await decide(seeded, await checkOf(seeded, { deviation_reason: "Sudah disortir" }));

        const [, release] = await decisionsOf(seeded.lot_ids[0]!);
        expect(release).toMatchObject({ result: "RELEASED", sample_decision_id: hold!.id });
        expect(await prisma.qCDecisionSpecialTest.count({ where: { decision_id: release!.id } })).toBe(0);
        expect(await prisma.qCIssue.count()).toBe(0);
        expect(await movementCounts()).toEqual(movements);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 1000, issued: 0 });
        expect(await holdBalance(seeded)).toBe(1000);
    });

    test("AC50: after the Hold of AC49, 'Tolak seluruh lot' rejects 1.000 and the lot status is REJECT", async () => {
        const seeded = await seedL1();
        await saveAc49(seeded);

        await rejectLotOf(seeded);

        const [hold, rejected] = await decisionsOf(seeded.lot_ids[0]!);
        expect(rejected).toMatchObject({ result: "DECIDED", sample_decision_id: hold!.id });
        expect([Number(rejected!.good_qty), Number(rejected!.reject_qty)]).toEqual([0, 1000]);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toEqual({ hold: 0, good: 0, reject: 1000, issued: 0, status: "REJECT" });
        expect(await prisma.qCIssue.count()).toBe(0);
        // The BA of the HOLD names its special test and the whole undecided quantity.
        const [heldView] = await decisionViewsOf(seeded);
        expect(heldView).toMatchObject({ result: "HOLD", ba_number: hold!.ba_number, held_qty: 1000 });
        expect(heldView!.special_tests).toMatchObject([{ position: 1, name: "Uji Bocor", defect_qty: 1 }]);
    });

    test("BR16: after the Hold of AC49, 'Mulai Cek 2' takes a new sample with its own special test; no Goods Issue, 1.000 undecided", async () => {
        const seeded = await seedL1();
        await saveAc49(seeded);
        const [hold] = await decisionsOf(seeded.lot_ids[0]!);
        const { row } = await lotOf(seeded);
        // The held lot that can start a new check shows its live plans with their keys (BR16: the form starts the tests empty).
        expect(row.sampling_plan).toMatchObject({ state: "APPLICABLE", sample_size: 80 });
        expect(row.special_plan).toMatchObject({ sample_size: 13, ac: 0 });

        // Mulai Cek 2: the new visual key, no visual issue, and the same special test with Total Issue 0.
        await decide(seeded, await checkOf(seeded, { ...NEW_SAMPLE, sampling_plan_key: row.sampling_plan!.plan_key! }, (key) => [specialTestItem(key)]));

        const [, second] = await decisionsOf(seeded.lot_ids[0]!);
        expect(second).toMatchObject({ result: "RELEASED", sample_decision_id: null });
        const tests = await prisma.qCDecisionSpecialTest.findMany({ where: { decision: { lot_id: seeded.lot_ids[0]! } }, orderBy: { decision: { created_at: "asc" } }, select: { decision_id: true, name: true } });
        expect(tests).toEqual([{ decision_id: hold!.id, name: "Uji Bocor" }, { decision_id: second!.id, name: "Uji Bocor" }]);
        expect(await prisma.qCIssue.count()).toBe(0);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 1000, issued: 0 });
        expect(await holdBalance(seeded)).toBe(1000);
    });
});

/**
 * Review be r1 B1: a COUNT lot of 30 (visual n 13, Ac 1; special n 13, Ac 0). The HOLD with the visual 3 and the special line of 1
 * holds 30. A manual Goods Issue of 18 from HOLD leaves 12, below the visual n 13 of the stored plan.
 */
const seedHeldCount30 = async (): Promise<SeededPlanIncoming> => {
    await seedL1();
    const seeded = await seedPlanIncoming([pcsItem(countedLot("30"))], { coverage_rule: "COUNT", hold_balance: true });
    await saveAc49(seeded);
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! }, select: { version: true } });
    await issueService.create({
        type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", idempotency_key: crypto.randomUUID(), reason: "Sampel uji",
        items: [{ lot_slug: seeded.lot_slugs[0]!, expected_lot_version: lot.version, source_condition: "HOLD", qty: 18 }],
    }, SYSTEM_ACTOR);
    expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 12, issued: 18, status: "HOLD" });
    return seeded;
};

describe("BR21 bounds only a check that takes a new sample (review be r1 B1)", () => {
    test("B1: after a manual Goods Issue takes the HOLD of a COUNT lot of 30 to 12, the Release with a reason from the follow-up saves", async () => {
        const seeded = await seedHeldCount30();
        const [hold] = await decisionsOf(seeded.lot_ids[0]!);

        await decide(seeded, await checkOf(seeded, { deviation_reason: "Sudah disortir" }));

        const [, release] = await decisionsOf(seeded.lot_ids[0]!);
        expect(release).toMatchObject({ result: "RELEASED", sample_decision_id: hold!.id });
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 12 });
    });

    test("B1: a HOLD on the provisional plan of 1.000 (n 80), then a count of 50: 'Tolak seluruh lot' saves and rejects the 50", async () => {
        await seedL1();
        const seeded = await seedPlanIncoming([pcsItem({ received: "1000" })], { coverage_rule: "COUNT", hold_balance: true });
        await decide(seeded, await checkOf(seeded, { result: "HOLD", defects: THREE, deviation_reason: "Perlu sortir" }));
        const [hold] = await decisionsOf(seeded.lot_ids[0]!);
        expect(hold!.sampling_plan).toMatchObject({ sample_size: 80 });
        const { view, row } = await lotOf(seeded);
        await incomingService.recordCounts(seeded.slug, countBody(view, [countItem(row, { actual_qty: 50, unit: "PCS" })]), SYSTEM_ACTOR);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 50, status: "HOLD" });

        // The cacat sampel 3 is at most Ac 7, so the rejection goes against the recommendation and names its reason.
        await decide(seeded, await checkOf(seeded, { result: "REJECT_LOT", total_reject_qty: undefined, deviation_reason: "Hasil hitung kurang" }));

        const rejected = (await decisionsOf(seeded.lot_ids[0]!)).at(-1)!;
        expect([rejected.result, Number(rejected.reject_qty), rejected.sample_decision_id]).toEqual(["DECIDED", 50, hold!.id]);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 0, good: 0, reject: 50, status: "REJECT" });
    });
});

describe("a correction of a check with a special test (BR20, BR27)", () => {
    // QA final r1 Q2: a non-system user through the route, so the key check of qc:incoming:correct runs (is_system skips it).
    test("a non-system user with qc:incoming:correct and the PO category read corrects a Cek ulang with a special test; no stock moves, and Riwayat keeps the test; without qc:incoming:correct it answers 403", async () => {
        const seeded = await seedL1();
        await saveRecheck(seeded);
        const [check] = await decisionsOf(seeded.lot_ids[0]!);
        const movements = await movementCounts();
        const path = `${BASE}/${seeded.slug}/corrections`;
        const correction = async () => ({
            expected_version: (await incomingService.detail(seeded.slug, SYSTEM_ACTOR)).version, idempotency_key: crypto.randomUUID(),
            correction_kind: "DECISION", source_event_slug: check!.slug, reason: "Salah input",
        });

        // qc:incoming:count passes the route gate (the BR15 union), so only the service check of qc:incoming:correct refuses this token.
        const refused = await send(await staffToken([PERMISSIONS.qc.incomingCount, PERMISSIONS.qc.categoryLocalRead]), "POST", path, await correction());
        expect([refused.status, ((await refused.json()) as { code: string }).code]).toEqual([403, "FORBIDDEN"]);
        expect(await prisma.qCIncomingCorrection.count()).toBe(0);

        const corrected = await send(await staffToken([PERMISSIONS.qc.incomingCorrect, PERMISSIONS.qc.categoryLocalRead]), "POST", path, await correction());

        expect(corrected.status).toBe(201);
        expect(await prisma.qCIncomingCorrection.findFirstOrThrow({ where: { decision_id: check!.id } }))
            .toMatchObject({ kind: "DECISION", reason: "Salah input", posting_group_id: null, created_by: "staff@test.local", created_by_id: TEST_STAFF_ID });
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 1000, issued: 0, status: null });
        expect(await holdBalance(seeded)).toBe(1000);
        expect(await movementCounts()).toEqual(movements);
        const [view] = await decisionViewsOf(seeded);
        expect(view).toMatchObject({ slug: check!.slug, reversed: true });
        expect(view!.special_tests).toMatchObject([{ position: 1, name: "Uji Bocor", defect_qty: 0 }]);
    });
});

describe("the waiting issue of a Cek ulang with a special test (full-inspection A10)", () => {
    test("a COUNT lot of 30 with the visual issue of the Cek ulang keeps more than 1 unit: 30 and 29 are refused, 28 is saved", async () => {
        await seedL1();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("30"))], { coverage_rule: "COUNT", hold_balance: true });
        await saveRecheck(seeded);
        const { row } = await lotOf(seeded);
        const take = (qty: number) => issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji", idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: row.slug, expected_lot_version: row.version, source_condition: "HOLD", qty }],
        }, SYSTEM_ACTOR);

        for (const qty of [30, 29]) await expect(take(qty)).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });

        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 30, issued: 0 });
        await take(28);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 2, issued: 28 });
    });
});

describe("the answer of a final decision shows the special plans of the other lots (T12 note (a), D09)", () => {
    test("a final decision of lot 0 answers lot 1 with its special plan of 13 and reads qc_sampling_standards once", async () => {
        const seeded = await seedL1(2);
        await decide(seeded, await checkOf(seeded, {}));
        const request = await finalRequestOf(seeded);

        const { result, statements } = await traceStatements(() => finish(seeded, request));

        const other = result.incoming.items!.flatMap((item) => item.lots).find((lot) => lot.slug === seeded.lot_slugs[1]!)!;
        expect(other.special_plan).toMatchObject({ sample_size: 13, ac: 0 });
        expect(readsOf(statements, "qc_sampling_standards")).toBe(1);
    });
});
