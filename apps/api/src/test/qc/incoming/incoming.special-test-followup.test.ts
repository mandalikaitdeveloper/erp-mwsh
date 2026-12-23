import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ResponseQCIssueSchema } from "@erp/shared/qc/issue/issue.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { legacyStockMovement } from "../../fixtures/legacy-rows.js";
import * as s3Lib from "../../../lib/s3.js";
import { encryptAccess } from "../../../lib/paseto.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import type { FinalDecisionInput } from "../../../modules/application/qc/incoming/incoming.final-decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { QueryQCIssueSchema } from "../../../modules/application/qc/issue/issue.schema.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { statementsOf, traceStatements } from "../../fixtures/statements.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupQcItemFixture, seedFixtureWarehouse } from "../qc-item.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { countBody, countItem } from "./incoming.count-body.fixture.js";
import { checkItem, decisionBody, defectItem, destroyingTestItem, NEW_SAMPLE, recheckRow, specialTestItem, type CheckRow, type SpecialTestItem } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, decisionsOf, finalRequestOf, finish, seedSampledLot, THREE } from "./incoming.decision-lot.fixture.js";
import { jakartaDate, LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { BASE, send, token as staffToken } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// T15 of docs/plans/2026-12-21-qc-special-test.md: the follow-ups of a check with a destructive special test (docs/modules/qc/
// special-test/README.md BR16, BR19, BR22, BR23; AC33, AC35, AC40, AC41, AC42; AB8, AB10; flow.md → Later decisions, corrections,
// and reversals). L1 (README → Acceptance criteria): the counted PCS lot of 1.000, a DIRECT lot in Gudang QC. The visual default
// "Umum AQL 4,0" (Level II) gives n 80, Ac 7 / Re 8; the Default Uji Khusus "Uji Khusus AQL 1,0" (Level S2) gives n 13, Ac 0 / Re 1.
// AC25: Cek ulang with one visual issue and one destructive test of 13: 1.000 − 13 = 987 undecided, special balance 13.
// AC32: Hold with visual 3 and the destructive test of 13 (Total Issue 1 ≥ Re 1): held 987.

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
/** A Goods Issue reverser (README → Personas): qc:issue:reverse and the PO category grant. */
const REVERSER = staffActor([PERMISSIONS.qc.issueRead, PERMISSIONS.qc.issueReverse, ...LOCAL_PURCHASE_KEYS]);
const LOT_DECIDED = { statusCode: 409, code: "QC_SPECIAL_SAMPLE_LOT_DECIDED" };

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
/** "Uji Bocor" with "Uji merusak sampel" and one baris issue of 1 with the photo at `photo`. */
const destructive = (key: string, row: Partial<SpecialTestItem> = {}, photo = 1): SpecialTestItem =>
    specialTestItem(key, { destructive: true, defects: [defectItem(1, "Bocor", [photo])], ...row });

/**
 * AC25 on lot 0: Cek ulang with one visual issue and one destructive test of 13 without an issue (full-inspection BR15). The visual issue
 * stays in REJECT (full-inspection BR19), so a Release after it ends with GOOD 986 and REJECT 1. `row` changes the visual lines.
 */
const saveAc25 = async (seeded: SeededPlanIncoming, row?: CheckRow) => decide(seeded, await checkOf(seeded, recheckRow(row), (key) => [destroyingTestItem(key)]));
/** AC32 on lot 0: Hold with the visual lines of 3 and the destructive test of 13 with its line of 1. */
const saveAc32 = async (seeded: SeededPlanIncoming) => decide(seeded, await checkOf(seeded, { result: "HOLD", defects: THREE }, (key) => [destructive(key, {}, 3)]));
/** The check after Cek ulang that releases lot 0 with no issue, so it waits for Keputusan Akhir. */
const saveRelease = async (seeded: SeededPlanIncoming) => decide(seeded, await checkOf(seeded, {}));
/** "Tolak seluruh lot" of lot 0 from the follow-up of its HOLD. */
const rejectLotOf = async (seeded: SeededPlanIncoming) => decide(seeded, await checkOf(seeded, { result: "REJECT_LOT", total_reject_qty: undefined }));

const lotQuantities = async (lotId: string) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: lotId } });
    return {
        hold: Number(lot.hold_qty), good: Number(lot.good_qty), reject: Number(lot.reject_qty), issued: Number(lot.issued_permanent_qty),
        special: Number(lot.special_sample_qty), status: lot.quality_status,
    };
};
const holdBalance = async (seeded: SeededPlanIncoming): Promise<number> => {
    const rows = await prisma.itemStockBalance.findMany({ where: { item_id: seeded.item_ids[0]!, warehouse_id: seeded.qc_warehouse_id, stock_condition: "HOLD" } });
    return rows.reduce((total, row) => total + Number(row.qty), 0);
};
const specialIssuesOf = (lotId: string) => prisma.qCIssue.findMany({
    where: { special_test_id: { not: null }, items: { some: { lot_id: lotId } } },
    orderBy: { issue_number: "asc" },
    include: { items: { select: { source_condition: true, issued_qty: true } } },
});
const reverseOf = (issue: { slug: string; version: number }, actor = REVERSER) =>
    issueService.reverse(issue.slug, { expected_version: issue.version, idempotency_key: crypto.randomUUID(), reason: "Salah uji" }, actor);
/** The decision rows of lot 0 that the detail shows, oldest first (Riwayat). */
const decisionViewsOf = async (seeded: SeededPlanIncoming) => (await lotOf(seeded)).row.decisions;

/** The movement counts of both ledgers: the QC stock posts on the item ledger, never on stock_movements (back-merge BR2). */
const movementCounts = async () => ({ legacy_movements: await legacyStockMovement.count(), item_stock_movements: await prisma.itemStockMovement.count() });

/**
 * Everything a refused reversal must leave as it was (AB10, S13): the lot with its batch and balances, its Goods Issues, its decisions
 * and Penyerahan documents, every item ledger row of the item, and the movement counts.
 */
const everything = async (seeded: SeededPlanIncoming) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! } });
    return {
        lot: {
            version: lot.version, supplier_batch: lot.supplier_batch, status: lot.quality_status, stock_place: lot.stock_place,
            quantities: [lot.hold_qty, lot.good_qty, lot.reject_qty, lot.issued_permanent_qty, lot.special_sample_qty, lot.handed_over_qty].map(Number),
        },
        issues: await prisma.qCIssue.findMany({ where: { items: { some: { lot_id: lot.id } } }, orderBy: { issue_number: "asc" }, select: { slug: true, status: true, version: true } }),
        decisions: await prisma.qCDecision.findMany({ where: { lot_id: lot.id }, orderBy: { created_at: "asc" }, select: { slug: true, result: true } }),
        handovers: await prisma.qCHandover.findMany({ where: { items: { some: { lot_id: lot.id } } }, select: { slug: true, status: true, version: true } }),
        stock: (await prisma.itemStockBalance.findMany({ where: { item_id: seeded.item_ids[0]! }, orderBy: [{ warehouse_id: "asc" }, { stock_condition: "asc" }] }))
            .map((row) => [row.warehouse_id, row.stock_condition, Number(row.qty)]),
        movements: await movementCounts(),
    };
};

const readsOf = (statements: readonly string[], table: string): number =>
    statements.filter((text) => new RegExp(`FROM\\s+(?:"public"\\.)?"?${table}"?(?!\\w)`).test(text)).length;

describe("T15 the next decisions after a destructive check (BR16, BR22)", () => {
    test("AC33: after the HOLD of AC32, 'Mulai Cek 2' takes a new sample with its own destructive test: a new Goods Issue of 13 and 987 − 13 = 974 undecided", async () => {
        const seeded = await seedL1();
        await saveAc32(seeded);
        const [hold] = await decisionsOf(seeded.lot_ids[0]!);
        const { row } = await lotOf(seeded);
        // The held lot that can start a new check shows its live plans with their keys (BR16: the form starts the tests empty).
        expect(row.sampling_plan).toMatchObject({ state: "APPLICABLE", sample_size: 80 });
        expect(row.special_plan).toMatchObject({ sample_size: 13, ac: 0 });

        // Mulai Cek 2: the new visual key, no visual issue, and the same destructive test with Total Issue 0.
        await decide(seeded, await checkOf(seeded, { ...NEW_SAMPLE, sampling_plan_key: row.sampling_plan!.plan_key! }, (key) => [destructive(key, { total_issue_qty: 0, defects: [] })]));

        const [, second] = await decisionsOf(seeded.lot_ids[0]!);
        expect(second).toMatchObject({ result: "RELEASED", sample_decision_id: null });
        const tests = await prisma.qCDecisionSpecialTest.findMany({ where: { decision: { lot_id: seeded.lot_ids[0]! } }, orderBy: { decision: { created_at: "asc" } }, select: { decision_id: true, name: true } });
        expect(tests).toEqual([{ decision_id: hold!.id, name: "Uji Bocor" }, { decision_id: second!.id, name: "Uji Bocor" }]);
        const issues = await specialIssuesOf(seeded.lot_ids[0]!);
        expect(issues.map((issue) => [issue.decision_id, issue.status, issue.items.map((item) => [item.source_condition, Number(item.issued_qty)])])).toEqual([
            [hold!.id, "POSTED", [["HOLD", 13]]],
            [second!.id, "POSTED", [["HOLD", 13]]],
        ]);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 974, issued: 26, special: 26 });
        expect(await holdBalance(seeded)).toBe(974);
    });

    test("AC40: after the HOLD of AC32, a Release from the follow-up without a new check posts no Goods Issue; the lot keeps 987 undecided", async () => {
        const seeded = await seedL1();
        await saveAc32(seeded);
        const [hold] = await decisionsOf(seeded.lot_ids[0]!);
        const movements = await movementCounts();

        await decide(seeded, await checkOf(seeded, { deviation_reason: "Sudah disortir" }));

        const [, release] = await decisionsOf(seeded.lot_ids[0]!);
        expect(release).toMatchObject({ result: "RELEASED", sample_decision_id: hold!.id });
        expect(await prisma.qCDecisionSpecialTest.count({ where: { decision_id: release!.id } })).toBe(0);
        expect((await specialIssuesOf(seeded.lot_ids[0]!)).map((issue) => issue.decision_id)).toEqual([hold!.id]);
        expect(await prisma.qCIssue.count()).toBe(1);
        expect(await movementCounts()).toEqual(movements);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 987, issued: 13, special: 13 });
        expect(await holdBalance(seeded)).toBe(987);
    });

    test("AC41: after the HOLD of AC32, 'Tolak seluruh lot' rejects 987, the lot is REJECT (987 + 13 = 1.000), and the HOLD still names its 13 destroyed units", async () => {
        const seeded = await seedL1();
        await saveAc32(seeded);

        await rejectLotOf(seeded);

        const [hold, rejected] = await decisionsOf(seeded.lot_ids[0]!);
        expect(rejected).toMatchObject({ result: "DECIDED", sample_decision_id: hold!.id });
        expect([Number(rejected!.good_qty), Number(rejected!.reject_qty)]).toEqual([0, 987]);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toEqual({ hold: 0, good: 0, reject: 987, issued: 13, special: 13, status: "REJECT" });
        // The BA of the HOLD reads its special test with the Goods Issue of 13 ("Unit rusak karena uji: 13 pcs").
        const [heldView] = await decisionViewsOf(seeded);
        expect(heldView).toMatchObject({ result: "HOLD", ba_number: hold!.ba_number, held_qty: 987 });
        expect(heldView!.special_tests).toMatchObject([{ position: 1, name: "Uji Bocor", destructive: true, issue: { qty: 13, status: "POSTED" } }]);
    });

    test("AC41: after the AC25 check is corrected (AC35) and a new HOLD, 'Tolak seluruh lot' still compares with 1.000 − 13: REJECT 987, lot REJECT", async () => {
        const seeded = await seedL1();
        await saveAc25(seeded);
        const [check] = await decisionsOf(seeded.lot_ids[0]!);
        await correctDecisionOf(seeded, check!.slug);
        // The new HOLD is a first check again, without a special test: visual 9 reaches Re 8, so the plan asks for the HOLD.
        await decide(seeded, await checkOf(seeded, { result: "HOLD", defects: [defectItem(9, "Tutup bocor")] }));
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 987, special: 13, status: "HOLD" });

        await rejectLotOf(seeded);

        const rejected = (await decisionsOf(seeded.lot_ids[0]!)).at(-1)!;
        expect([rejected.result, Number(rejected.reject_qty)]).toEqual(["DECIDED", 987]);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toEqual({ hold: 0, good: 0, reject: 987, issued: 13, special: 13, status: "REJECT" });
        expect((await specialIssuesOf(seeded.lot_ids[0]!)).map((issue) => issue.status)).toEqual(["POSTED"]);
    });
});

/**
 * Review be r1 B1: a COUNT lot of 30 (visual n 13, Ac 1; special n 13, Ac 0). The HOLD with the visual 3 and a destructive test of 13
 * holds 30 − 13 = 17. A manual Goods Issue of 5 from HOLD leaves 12, below the visual n 13 of the stored plan.
 */
const seedHeldCount30 = async (): Promise<SeededPlanIncoming> => {
    await seedL1();
    const seeded = await seedPlanIncoming([pcsItem(countedLot("30"))], { coverage_rule: "COUNT", hold_balance: true });
    await saveAc32(seeded);
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! }, select: { version: true } });
    await issueService.create({
        type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", idempotency_key: crypto.randomUUID(), reason: "Sampel uji",
        items: [{ lot_slug: seeded.lot_slugs[0]!, expected_lot_version: lot.version, source_condition: "HOLD", qty: 5 }],
    }, SYSTEM_ACTOR);
    expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 12, issued: 18, special: 13, status: "HOLD" });
    return seeded;
};

describe("T15 BR21 bounds only a check that takes a new sample (review be r1 B1)", () => {
    test("B1: after a manual Goods Issue takes the HOLD of a COUNT lot of 30 to 12, the Release with a reason from the follow-up saves", async () => {
        const seeded = await seedHeldCount30();
        const [hold] = await decisionsOf(seeded.lot_ids[0]!);

        await decide(seeded, await checkOf(seeded, { deviation_reason: "Sudah disortir" }));

        const [, release] = await decisionsOf(seeded.lot_ids[0]!);
        expect(release).toMatchObject({ result: "RELEASED", sample_decision_id: hold!.id });
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 12, special: 13 });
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

describe("T15 a correction keeps the Goods Issue of the destroyed units (BR19)", () => {
    // QA final r1 Q2: a non-system user through the route, so the key check of qc:incoming:correct runs (is_system skips it).
    test("AC35, AB8: a non-system user with qc:incoming:correct and the PO category read corrects the AC25 check with a reason; the Goods Issue of 13 stays POSTED and the lot keeps 987 undecided; without qc:incoming:correct it answers 403", async () => {
        const seeded = await seedL1();
        await saveAc25(seeded);
        const [check] = await decisionsOf(seeded.lot_ids[0]!);
        const [issue] = await specialIssuesOf(seeded.lot_ids[0]!);
        const movements = await movementCounts();
        const path = `${BASE}/${seeded.slug}/corrections`;
        const correction = async () => ({
            expected_version: (await incomingService.detail(seeded.slug, SYSTEM_ACTOR)).version, idempotency_key: crypto.randomUUID(),
            correction_kind: "DECISION", source_event_slug: check!.slug, reason: "Salah input",
        });
        const before = await everything(seeded);

        // qc:incoming:count passes the route gate (the BR15 union), so only the service check of qc:incoming:correct refuses this token.
        const refused = await send(await staffToken([PERMISSIONS.qc.incomingCount, PERMISSIONS.qc.categoryLocalRead]), "POST", path, await correction());
        expect([refused.status, ((await refused.json()) as { code: string }).code]).toEqual([403, "FORBIDDEN"]);
        expect(await prisma.qCIncomingCorrection.count()).toBe(0);
        expect(await everything(seeded)).toEqual(before);

        const corrected = await send(await staffToken([PERMISSIONS.qc.incomingCorrect, PERMISSIONS.qc.categoryLocalRead]), "POST", path, await correction());

        expect(corrected.status).toBe(201);
        expect(await prisma.qCIncomingCorrection.findFirstOrThrow({ where: { decision_id: check!.id } }))
            .toMatchObject({ kind: "DECISION", reason: "Salah input", posting_group_id: null, created_by: "staff@test.local", created_by_id: TEST_STAFF_ID });
        expect(await prisma.qCIssue.findUniqueOrThrow({ where: { id: issue!.id } })).toMatchObject({ status: "POSTED", version: issue!.version });
        // AB8: the correction does not give the destroyed units back; no stock moves.
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 987, issued: 13, special: 13, status: null });
        expect(await holdBalance(seeded)).toBe(987);
        expect(await movementCounts()).toEqual(movements);
        // Riwayat: the corrected check still shows its test and its Goods Issue of 13 ("Goods Issue uji khusus tetap keluar: 13 Pcs").
        const [view] = await decisionViewsOf(seeded);
        expect(view).toMatchObject({ slug: check!.slug, reversed: true });
        expect(view!.special_tests).toMatchObject([{ destructive: true, issue: { slug: issue!.slug, qty: 13, status: "POSTED" } }]);
    });
});

describe("T15 the status after a loan return leaves the destroyed units out of the whole (BR22, review be r1 B2)", () => {
    const lotVersion = async (lotId: string): Promise<number> => (await prisma.qCLot.findUniqueOrThrow({ where: { id: lotId }, select: { version: true } })).version;

    test("B2: a COUNT lot of 1.000 with a destructive test of 13, GOOD 986, and REJECT 1 of the Cek ulang (full-inspection BR19): the full loan return leaves no status, and its reversal gives RELEASE back", async () => {
        await seedL1();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))], { coverage_rule: "COUNT", hold_balance: true });
        const lotId = seeded.lot_ids[0]!;
        await saveAc25(seeded);
        await saveRelease(seeded);
        await finish(seeded, await finalRequestOf(seeded));
        expect(await lotQuantities(lotId)).toMatchObject({ good: 986, hold: 0, reject: 1, special: 13, status: "RELEASE" });
        const loan = (await issueService.create({
            type: "LOAN", purpose: "PRODEV", occurred_on: jakartaDate(), recipient_name: "Lab R&D", custodian_location: "Lab R&D", due_date: jakartaDate(7),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: seeded.lot_slugs[0]!, expected_lot_version: await lotVersion(lotId), source_condition: "GOOD", qty: 986 }],
        }, SYSTEM_ACTOR)).issue;

        // An older lot gets its loan back as HOLD: GOOD 0, HOLD 986, REJECT 1, so no unit carries the RELEASE (I13, BR22).
        const returned = (await issueService.recordReturns(loan.slug, {
            expected_version: loan.version, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: loan.items![0]!.slug, qty: 986, expected_lot_version: await lotVersion(lotId) }],
        }, SYSTEM_ACTOR)).issue;
        expect(await lotQuantities(lotId)).toMatchObject({ good: 0, hold: 986, reject: 1, special: 13, status: null });

        await issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, { expected_version: returned.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR);
        // The reversal opens the loan again: the 986 are out on loan, not HOLD, so the lot is RELEASE again.
        expect(await lotQuantities(lotId)).toMatchObject({ good: 0, hold: 0, reject: 1, special: 13, status: "RELEASE" });
    });
});

describe("T15 a reversal of a destructive Goods Issue only while the lot is undecided (BR23)", () => {
    test("AC42: before the final decision, a user with qc:issue:reverse reverses the Goods Issue of the AC25 check: 1.000 undecided and special balance 0", async () => {
        const seeded = await seedL1();
        await saveAc25(seeded);
        const [issue] = await specialIssuesOf(seeded.lot_ids[0]!);

        const { issue: reversed, replayed } = await reverseOf(issue!);

        expect(replayed).toBe(false);
        expect(reversed).toMatchObject({ slug: issue!.slug, status: "REVERSED", special_test: { name: "Uji Bocor" }, reversal_blocked: null });
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 1000, issued: 0, special: 0, status: null });
        expect(await holdBalance(seeded)).toBe(1000);
        // The stored test keeps its data; Riwayat shows its Goods Issue as reversed.
        const [view] = await decisionViewsOf(seeded);
        expect(view!.special_tests).toMatchObject([{ destructive: true, issue: { slug: issue!.slug, qty: 13, status: "REVERSED" } }]);
    });

    test("AC42: a second reversal is refused and the stock comes back once", async () => {
        const seeded = await seedL1();
        await saveAc25(seeded);
        const [issue] = await specialIssuesOf(seeded.lot_ids[0]!);
        const { issue: reversed } = await reverseOf(issue!);
        const before = await everything(seeded);

        await expect(reverseOf(reversed)).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        await expect(reverseOf(issue!)).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });

        expect(await everything(seeded)).toEqual(before);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 1000, special: 0 });
        expect(await holdBalance(seeded)).toBe(1000);
    });

    test("AC42, AB10: after the final decision of L1 the same reversal is refused with 409 QC_SPECIAL_SAMPLE_LOT_DECIDED; the lot, its batch, and the stock stay", async () => {
        const seeded = await seedL1();
        await saveAc25(seeded);
        await saveRelease(seeded);
        await finish(seeded, await finalRequestOf(seeded));
        const [issue] = await specialIssuesOf(seeded.lot_ids[0]!);
        const detail = await issueService.detail(issue!.slug, REVERSER);
        expect(detail).toMatchObject({ status: "POSTED", special_test: { name: "Uji Bocor" }, reversal_blocked: "LOT_DECIDED" });
        const before = await everything(seeded);

        await expect(reverseOf(issue!)).rejects.toMatchObject(LOT_DECIDED);

        expect(await everything(seeded)).toEqual(before);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 0, special: 13 });
    });

    test("AB10: after 'Tolak seluruh lot' the reversal is refused with 409 QC_SPECIAL_SAMPLE_LOT_DECIDED; the lot stays REJECT (987 + 13)", async () => {
        const seeded = await seedL1();
        await saveAc32(seeded);
        await rejectLotOf(seeded);
        const [issue] = await specialIssuesOf(seeded.lot_ids[0]!);
        expect((await issueService.detail(issue!.slug, REVERSER)).reversal_blocked).toBe("LOT_DECIDED");
        const before = await everything(seeded);

        await expect(reverseOf(issue!)).rejects.toMatchObject(LOT_DECIDED);

        expect(await everything(seeded)).toEqual(before);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ reject: 987, special: 13, status: "REJECT" });
    });

    test("AB10: after the Penyerahan of the final decision the reversal is refused with 409; the Penyerahan, the batch, and the destination stock stay", async () => {
        const seeded = await seedL1();
        const gudang = await seedFixtureWarehouse("gudang-rm", "RAW_MATERIAL");
        await saveAc25(seeded);
        await saveRelease(seeded);
        await finish(seeded, await finalRequestOf(seeded, { destination_warehouse_slug: gudang.slug }));
        const [handover] = await prisma.qCHandover.findMany({ where: { items: { some: { lot_id: seeded.lot_ids[0]! } } }, include: { items: true } });
        expect([handover?.status, handover?.items.map((item) => Number(item.qty))]).toEqual(["SENT", [986]]);
        const [issue] = await specialIssuesOf(seeded.lot_ids[0]!);
        const before = await everything(seeded);

        await expect(reverseOf(issue!)).rejects.toMatchObject(LOT_DECIDED);

        expect(await everything(seeded)).toEqual(before);
    });

    test("AB10: a lot without a final decision whose undecided quantity is 0 refuses the reversal with 409", async () => {
        // A COUNT lot of 30 allows a manual HOLD debit: the visual 13 and the destructive 13 fit (BR21); 30 − 13 = 17 undecided. Without a visual issue
        // nothing waits, so all 17 can leave (full-inspection A10).
        await seedL1();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("30"))], { coverage_rule: "COUNT", hold_balance: true });
        await saveAc25(seeded, { defects: [] });
        const { row } = await lotOf(seeded);
        await issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji", idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: row.slug, expected_lot_version: row.version, source_condition: "HOLD", qty: 17 }],
        }, SYSTEM_ACTOR);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 0, issued: 30, special: 13 });
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]!, result: "DECIDED" } })).toBe(0);
        const [issue] = await specialIssuesOf(seeded.lot_ids[0]!);
        expect((await issueService.detail(issue!.slug, REVERSER)).reversal_blocked).toBe("LOT_DECIDED");
        const before = await everything(seeded);

        await expect(reverseOf(issue!)).rejects.toMatchObject(LOT_DECIDED);

        expect(await everything(seeded)).toEqual(before);
    });

    test("full-inspection A10: the same lot with the visual issue of the Cek ulang keeps more than 1 unit: 17 and 16 are refused, 15 is saved", async () => {
        await seedL1();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("30"))], { coverage_rule: "COUNT", hold_balance: true });
        await saveAc25(seeded);
        const { row } = await lotOf(seeded);
        const take = (qty: number) => issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji", idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: row.slug, expected_lot_version: row.version, source_condition: "HOLD", qty }],
        }, SYSTEM_ACTOR);
        const before = await everything(seeded);

        for (const qty of [17, 16]) await expect(take(qty)).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });

        expect(await everything(seeded)).toEqual(before);
        await take(15);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 2, issued: 28, special: 13 });
    });

    test("the route answers 409 QC_SPECIAL_SAMPLE_LOT_DECIDED with the reason in the envelope", async () => {
        const seeded = await seedL1();
        await saveAc32(seeded);
        await rejectLotOf(seeded);
        const [issue] = await specialIssuesOf(seeded.lot_ids[0]!);
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: REVERSER.perms, is_system: false, email: "staff@test.local" });

        const res = await app.request(`/api/app/qc/issue/${issue!.slug}/reverse`, {
            method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify({ expected_version: issue!.version, idempotency_key: crypto.randomUUID(), reason: "Salah uji" }),
        });

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "QC_SPECIAL_SAMPLE_LOT_DECIDED" });
    });
});

describe("T15 held-lock races of a reversal and the decision that closes the lot (BR23, T07)", () => {
    const holdIncoming = (id: string) => holdLock(async (tx) => {
        await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${id}::uuid FOR UPDATE`;
    });
    const outcome = (call: Promise<unknown>) => call.then(() => "saved", (error: { code?: string }) => error.code ?? String(error));
    type Closing = { name: string; seed: (seeded: SeededPlanIncoming) => Promise<void>; close: (seeded: SeededPlanIncoming) => Promise<() => Promise<unknown>> };
    const closings: Closing[] = [
        {
            name: "the final decision",
            seed: async (seeded) => {
                await saveAc25(seeded);
                await saveRelease(seeded);
            },
            close: async (seeded) => {
                const request: FinalDecisionInput = await finalRequestOf(seeded);
                return () => finish(seeded, request);
            },
        },
        {
            name: "'Tolak seluruh lot'",
            seed: async (seeded) => {
                await saveAc32(seeded);
            },
            close: async (seeded) => {
                const request = await checkOf(seeded, { result: "REJECT_LOT", total_reject_qty: undefined });
                return () => decide(seeded, request);
            },
        },
    ];

    for (const closing of closings) {
        test(`a reversal queued first wins against ${closing.name}: the lot is undecided with 1.000, the closing request is refused`, async () => {
            const seeded = await seedL1();
            await closing.seed(seeded);
            const [issue] = await specialIssuesOf(seeded.lot_ids[0]!);
            const close = await closing.close(seeded);
            const holder = await holdIncoming(seeded.id);

            const reversing = outcome(reverseOf(issue!));
            await waitForLockWaiters(1);
            const closingCall = outcome(close());
            await waitForLockWaiters(2);
            await holder.release();

            expect(await Promise.all([reversing, closingCall])).toEqual(["saved", "STALE_VERSION"]);
            expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]!, result: "DECIDED" } })).toBe(0);
            expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 1000, good: 0, reject: 0, issued: 0, special: 0 });
            expect(await holdBalance(seeded)).toBe(1000);
            expect(await prisma.qCHandover.count()).toBe(0);
        });

        test(`${closing.name} queued first wins against a reversal: the reversal is refused with 409 and the Goods Issue stays POSTED`, async () => {
            const seeded = await seedL1();
            await closing.seed(seeded);
            const [issue] = await specialIssuesOf(seeded.lot_ids[0]!);
            const close = await closing.close(seeded);
            const holder = await holdIncoming(seeded.id);

            const closingCall = outcome(close());
            await waitForLockWaiters(1);
            const reversing = outcome(reverseOf(issue!));
            await waitForLockWaiters(2);
            await holder.release();

            expect(await Promise.all([closingCall, reversing])).toEqual(["saved", "QC_SPECIAL_SAMPLE_LOT_DECIDED"]);
            expect(await prisma.qCIssue.findUniqueOrThrow({ where: { id: issue!.id } })).toMatchObject({ status: "POSTED", version: issue!.version });
            const lot = await lotQuantities(seeded.lot_ids[0]!);
            expect([lot.hold, lot.good + lot.reject, lot.special, lot.issued]).toEqual([0, 987, 13, 13]);
            expect(await holdBalance(seeded)).toBe(0);
        });
    }
});

describe("T15 the Goods Issue reads name the lot and the special test (api.md → Goods Issue list and detail)", () => {
    test("the list gives lot_code and special_test per row with a statement count that does not grow with the page", async () => {
        const seeded = await seedL1();
        await saveAc25(seeded);
        const list = (lot: string) => issueService.list(QueryQCIssueSchema.parse({ lot_slug: lot, take: 25 }), SYSTEM_ACTOR);
        const one = await statementsOf(() => list(seeded.lot_slugs[0]!));
        // Two more Goods Issues on the lot: the destructive tests of two checks after Cek ulang (1.000 − 3 × 13 = 961 undecided).
        await decide(seeded, await checkOf(seeded, recheckRow(), (key) => [destroyingTestItem(key, { name: "Uji Retak" })]));
        await decide(seeded, await checkOf(seeded, recheckRow(), (key) => [destroyingTestItem(key, { name: "Uji Tekan" })]));
        const { row } = await lotOf(seeded);

        const { result, statements } = await traceStatements(() => list(seeded.lot_slugs[0]!));

        expect(result.items).toHaveLength(3);
        expect(statements.length).toBe(one);
        // The special tests of the page come in one statement (no per-row read).
        expect(readsOf(statements, "qc_decision_special_tests")).toBe(1);
        for (const item of result.items) expect(ResponseQCIssueSchema.safeParse(item).success).toBe(true);
        // Newest first; a list row has no reversal_blocked (detail only).
        expect(result.items.map((item) => [item.lot_code, item.special_test, "reversal_blocked" in item])).toEqual([
            [row.lot_code, { name: "Uji Tekan" }, false],
            [row.lot_code, { name: "Uji Retak" }, false],
            [row.lot_code, { name: "Uji Bocor" }, false],
        ]);
    });

    test("the detail of an undecided lot's Goods Issue gives special_test and reversal_blocked null; 401 on the list and the detail without a token", async () => {
        const seeded = await seedL1();
        await saveAc25(seeded);
        const [issue] = await specialIssuesOf(seeded.lot_ids[0]!);

        expect(await issueService.detail(issue!.slug, REVERSER)).toMatchObject({ special_test: { name: "Uji Bocor" }, reversal_blocked: null, lot_code: expect.stringMatching(/^LOT-/) });
        expect((await app.request("/api/app/qc/issue")).status).toBe(401);
        expect((await app.request(`/api/app/qc/issue/${issue!.slug}`)).status).toBe(401);
    });
});

describe("T15 the answer of a final decision shows the special plans of the other lots (T12 note (a), D09)", () => {
    test("a final decision of lot 0 answers lot 1 with its special plan of 13 and reads qc_sampling_standards once", async () => {
        const seeded = await seedL1(2);
        await decide(seeded, await checkOf(seeded, {}));
        const request = await finalRequestOf(seeded);

        const { result, statements } = await traceStatements(() => finish(seeded, request));

        const other = result.incoming.items!.flatMap((item) => item.lots).find((lot) => lot.slug === seeded.lot_slugs[1]!)!;
        expect(other.special_plan).toMatchObject({ sample_size: 13, ac: 0 });
        expect(other.special_test_blockers).toEqual([]);
        expect(readsOf(statements, "qc_sampling_standards")).toBe(1);
    });
});
