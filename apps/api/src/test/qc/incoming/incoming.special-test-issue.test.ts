import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { startDecisionQuantities } from "@erp/shared/qc/incoming/decision-calculation";
import prisma from "../../../config/prisma.js";
import { LEGACY_STOCK_MOVEMENTS_TABLE } from "../../fixtures/legacy-rows.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { loadDecisionHistory, toDecisionLot } from "../../../modules/application/qc/incoming/internal/incoming-decision-rules.shared.js";
import * as qcShared from "../../../modules/application/qc/internal/qc.shared.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { traceStatements } from "../../fixtures/statements.js";
import { connectTestClient, type StandardRow } from "../sampling-standard/sampling-standard.fixture.js";
import { checkItem, decisionBody, defectItem, destroyingTestItem, recheckRow, RELEASE_WITH_REASON, specialTestItem, type CheckRow, type SpecialTestItem } from "./incoming.decision-body.fixture.js";
import { seedSampledLot, THREE } from "./incoming.decision-lot.fixture.js";
import { jakartaDate, LOCAL_PURCHASE_KEYS, QC_INCOMING_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupPlanIncoming, countedLot, decisionStateOf, pcsItem, publishNamedVersion, seedPlanIncoming, wireOf, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// T14 of docs/plans/2026-12-21-qc-special-test.md: the Goods Issue of the destroyed units of a check (docs/modules/qc/special-test/
// README.md BR11, BR12, BR21; api.md → Destructive Goods Issue; flow.md → Check with special tests; plan N3).
// L1 (README → Acceptance criteria): the counted PCS lot of 1.000, a DIRECT lot in Gudang QC. The visual default "Umum AQL 4,0"
// (Level II) gives n 80, Ac 7 / Re 8; the Default Uji Khusus "Uji Khusus AQL 1,0" (Level S2) gives n 13, Ac 0 / Re 1.
// A destructive test of 13 takes 13 HOLD units: 1.000 − 13 = 987 undecided. Two destructive tests take 26: 1.000 − 26 = 974.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(async () => {
    await cleanupPlanIncoming();
    put.mockReset().mockImplementation(async () => {});
    del.mockReset().mockImplementation(async () => {});
});
afterEach(cleanupPlanIncoming);

const UJI_KHUSUS = { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" } as const;
const ANY_KEY = "a".repeat(64);
/** The read of the last QCG number in nextQcNumbers (qc.shared.ts → Document numbers): one per number allocation. */
const QCG_NUMBER_READ = /FROM\s+qc_issues\s+WHERE\s+issue_number\s+LIKE/;
const insertInto = (table: string): RegExp => new RegExp(`INSERT\\s+INTO\\s+(?:"public"\\.)?"?${table}"?(?!\\w)`);
const DECIDE_KEYS = [...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS];

const markSpecialDefault = async (standard: StandardRow): Promise<void> => {
    const { version } = await samplingStandardService.detail(standard.slug);
    await samplingStandardService.setSpecialDefault(standard.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
};

/** L1, with "Uji Khusus AQL 1,0" (version 2) marked "Default Uji Khusus". */
const seedL1 = async () => {
    const seeded = await seedSampledLot(observer, { place: "QC_WAREHOUSE" });
    await markSpecialDefault(await publishNamedVersion(observer, 2, UJI_KHUSUS));
    return seeded;
};
/** A COUNT lot in Gudang QC (not DIRECT) with the versions of L1. `lot` gives its quantities. */
const seedCountLot = async (lot: Parameters<typeof pcsItem>[0]) => {
    await seedL1();
    return seedPlanIncoming([pcsItem(lot)], { coverage_rule: "COUNT", hold_balance: true });
};

type Lots = { slug: string; lot_slugs: string[] };
const lotOf = async (seeded: Lots) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return { view, row: view.items!.flatMap((item) => item.lots).find((candidate) => candidate.slug === seeded.lot_slugs[0])! };
};
const specialCheckOf = async (seeded: Lots, entry: CheckRow, tests: (key: string) => SpecialTestItem[]): Promise<DecideIncomingInput> => {
    const { view, row } = await lotOf(seeded);
    return decisionBody(view, [checkItem(row, { ...entry, special_tests: tests(row.special_plan?.plan_key ?? ANY_KEY) })]);
};
const decideAs = (seeded: { slug: string }, request: DecideIncomingInput, actor: qcShared.QCActor = SYSTEM_ACTOR) =>
    incomingService.recordDecisions(seeded.slug, request, actor);

/** "Uji Bocor" with "Uji merusak sampel" and one baris issue of 1 with the photo at `photo`. */
const destructive = (key: string, row: Partial<SpecialTestItem> = {}, photo = 1): SpecialTestItem =>
    specialTestItem(key, { destructive: true, defects: [defectItem(1, "Bocor", [photo])], ...row });
/** AC25: Cek ulang with one visual issue and one destructive test of 13 without an issue (full-inspection BR15). */
const recheckOf = (seeded: Lots, tests: (key: string) => SpecialTestItem[] = (key) => [destroyingTestItem(key)]) =>
    specialCheckOf(seeded, recheckRow(), tests);

const refusalOf = async (call: Promise<unknown>) => {
    const error = await call.then(() => null, (reason: unknown) => reason);
    expect(error).not.toBeNull();
    const { statusCode, code, details } = error as { statusCode: number; code: string; details?: Array<{ path: unknown; reason?: unknown }> };
    return { statusCode, code, details: (details ?? []).map(({ path, reason }) => ({ path, ...(reason !== undefined && { reason }) })) };
};

const issuesOf = (lotId: string) => prisma.qCIssue.findMany({
    where: { items: { some: { lot_id: lotId } } },
    orderBy: { issue_number: "asc" },
    include: { items: { select: { lot_id: true, source_condition: true, issued_qty: true } }, special_test: { select: { name: true, decision_id: true } } },
});
const lotQuantities = async (lotId: string) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: lotId } });
    return { hold: Number(lot.hold_qty), issued: Number(lot.issued_permanent_qty), special: Number(lot.special_sample_qty), status: lot.quality_status };
};
const holdBalance = async (seeded: SeededPlanIncoming): Promise<number> => {
    const rows = await prisma.itemStockBalance.findMany({ where: { item_id: seeded.item_ids[0]!, warehouse_id: seeded.qc_warehouse_id, stock_condition: "HOLD" } });
    return rows.reduce((total, row) => total + Number(row.qty), 0);
};
/** Nothing of a refused check is stored: the decision state, no special test, no Goods Issue, the lot balance. */
const savedStateOf = async (seeded: SeededPlanIncoming) => ({
    ...(await decisionStateOf(seeded)),
    special_tests: await prisma.qCDecisionSpecialTest.count(),
    issues: await prisma.qCIssue.count(),
    lot: await lotQuantities(seeded.lot_ids[0]!),
});

describe("T14 the save of a check posts the destroyed units (BR11, plan N3)", () => {
    test("AC25, AC27, AC39: Cek ulang on L1 (DIRECT, Gudang QC) by a user without qc:issue posts one CONSUMPTION SAMPLING Goods Issue of 13 from HOLD; 987 undecided", async () => {
        const seeded = await seedL1();
        // AC27: qc:incoming:decide and the PO category grant only, no qc:issue key.
        const actor = staffActor(DECIDE_KEYS);
        expect(actor.perms.some((key) => key.startsWith("qc:issue"))).toBe(false);

        await decideAs(seeded, await recheckOf(seeded), actor);

        const [decision] = await prisma.qCDecision.findMany({ where: { lot_id: seeded.lot_ids[0]! }, include: { special_tests: true } });
        expect(decision).toMatchObject({ result: "RECHECK", held_qty: null });
        const issues = await issuesOf(seeded.lot_ids[0]!);
        expect(issues).toHaveLength(1);
        expect(issues[0]).toMatchObject({
            type: "CONSUMPTION", purpose: "SAMPLING", status: "POSTED", qc_warehouse_id: seeded.qc_warehouse_id,
            recipient_name: "QC", reason: "Uji khusus merusak", purpose_detail: "Uji khusus merusak: Uji Bocor",
            decision_id: decision!.id, special_test_id: decision!.special_tests[0]!.id, special_test: { name: "Uji Bocor", decision_id: decision!.id },
            created_by: actor.email,
        });
        expect(issues[0]!.issue_number).toMatch(/^QCG-\d{6}-\d{5}$/);
        expect(issues[0]!.items.map((item) => [item.lot_id, item.source_condition, Number(item.issued_qty)])).toEqual([[seeded.lot_ids[0]!, "HOLD", 13]]);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toEqual({ hold: 987, issued: 13, special: 13, status: null });
        expect(await holdBalance(seeded)).toBe(987);
        const { row } = await lotOf(seeded);
        expect(row.special_sample_qty).toBe(13);
    });

    test("AC39: a manual HOLD Goods Issue on the DIRECT lot in Gudang QC is still refused after the destructive check", async () => {
        const seeded = await seedL1();
        await decideAs(seeded, await recheckOf(seeded));
        const before = await lotQuantities(seeded.lot_ids[0]!);
        const { row } = await lotOf(seeded);

        await expect(issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji", idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: row.slug, expected_lot_version: row.version, source_condition: "HOLD", qty: 1 }],
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "QC_ISSUE_CONDITION_INVALID" });
        expect(await lotQuantities(seeded.lot_ids[0]!)).toEqual(before);
        expect(await issuesOf(seeded.lot_ids[0]!)).toHaveLength(1);
    });

    test("AC32: Hold with visual baris issue 3 and the destructive 'Uji Bocor' (13 pcs, baris issue 1) stores the BA number, held 987, one Goods Issue of 13; the sorting base is 984", async () => {
        const seeded = await seedL1();

        await decideAs(seeded, await specialCheckOf(seeded, { result: "HOLD", defects: THREE }, (key) => [destructive(key, {}, 3)]));

        const [decision] = await prisma.qCDecision.findMany({ where: { lot_id: seeded.lot_ids[0]! } });
        expect(decision).toMatchObject({ result: "HOLD", recommendation: "HOLD", deviation_reason: null });
        expect(Number(decision!.held_qty)).toBe(987);
        expect(decision!.ba_number).toMatch(/^BA-QC-KUA-/);
        const issues = await issuesOf(seeded.lot_ids[0]!);
        expect(issues.map((issue) => [issue.decision_id, issue.items.map((item) => Number(item.issued_qty))])).toEqual([[decision!.id, [13]]]);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toEqual({ hold: 987, issued: 13, special: 13, status: "HOLD" });
        // BR13, BR14: the sorting base is 987 undecided − 3 open visual issue; the destructive line is not in REJECT.
        const base = await prisma.$transaction(async (tx) => {
            const [lot] = await qcShared.lockItemLots(tx, [seeded.lot_ids[0]!]);
            return startDecisionQuantities(toDecisionLot(lot!, await loadDecisionHistory(tx, lot!.id), null));
        });
        expect(base).toEqual({ good_qty: 984, reject_qty: 3 });
    });

    test("N3: a Release with a reason on a COUNT lot posts its Goods Issue of 13 from HOLD; the check itself does not wait for the final decision", async () => {
        const seeded = await seedCountLot(countedLot("1000"));

        await decideAs(seeded, await specialCheckOf(seeded, { deviation_reason: "Disetujui kepala QC" }, (key) => [destructive(key)]));

        const [decision] = await prisma.qCDecision.findMany({ where: { lot_id: seeded.lot_ids[0]! } });
        expect(decision).toMatchObject({ result: "RELEASED", recommendation: "HOLD", deviation_reason: "Disetujui kepala QC" });
        expect((await issuesOf(seeded.lot_ids[0]!)).map((issue) => issue.items.map((item) => [item.source_condition, Number(item.issued_qty)]))).toEqual([[["HOLD", 13]]]);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toEqual({ hold: 987, issued: 13, special: 13, status: null });
        expect(await holdBalance(seeded)).toBe(987);
    });

    test("BR22: after the destroyed units left, 'Tolak seluruh lot' rejects the 987 rest and the lot status is REJECT (987 + 13 = 1.000)", async () => {
        const seeded = await seedL1();
        await decideAs(seeded, await specialCheckOf(seeded, { result: "HOLD", defects: THREE }, (key) => [destructive(key, {}, 3)]));

        const { view, row } = await lotOf(seeded);
        await decideAs(seeded, decisionBody(view, [checkItem(row, { result: "REJECT_LOT", total_reject_qty: undefined })]));

        const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! } });
        expect([lot.quality_status, Number(lot.hold_qty), Number(lot.reject_qty), Number(lot.special_sample_qty)]).toEqual(["REJECT", 0, 987, 13]);
    });

    test("two destructive tests post two Goods Issues of 13 from one number allocation; 974 undecided", async () => {
        const seeded = await seedL1();
        const request = await recheckOf(seeded, (key) => [destroyingTestItem(key, { name: "Uji A" }), destroyingTestItem(key, { name: "Uji B" })]);

        const { statements } = await traceStatements(() => decideAs(seeded, request));

        // One allocation reads the last QCG number once for both Goods Issues; an allocation per test reads it twice.
        expect(statements.filter((text) => QCG_NUMBER_READ.test(text))).toHaveLength(1);
        const issues = await issuesOf(seeded.lot_ids[0]!);
        expect(issues.map((issue) => [issue.special_test?.name, issue.purpose_detail, issue.items.map((item) => Number(item.issued_qty))])).toEqual([
            ["Uji A", "Uji khusus merusak: Uji A", [13]],
            ["Uji B", "Uji khusus merusak: Uji B", [13]],
        ]);
        const [first, second] = issues.map((issue) => Number(issue.issue_number.slice(-5)));
        expect(second).toBe(first! + 1);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toEqual({ hold: 974, issued: 26, special: 26, status: null });
    });

    test("flow.md → Failure: a refusal after the stock write rolls back the decision, the tests, the Goods Issue, the stock, and the audit", async () => {
        const seeded = await seedL1();
        // An old photo that no corrected decision of this lot holds. createDefects refuses it after postSpecialTestIssues.
        const unknownPhoto = { defect_qty: 1, reason: "Bocor", photos: [{ photo_slug: `qdp-${crypto.randomUUID()}` }] };
        const request = await specialCheckOf(seeded, RELEASE_WITH_REASON, (key) => [destructive(key, { defects: [unknownPhoto] })]);
        const before = await savedStateOf(seeded);

        const { result: refused, statements } = await traceStatements(() => refusalOf(decideAs(seeded, request)));

        expect(refused).toEqual({
            statusCode: 422, code: "QC_DEFECT_PHOTO_INVALID", details: [{ path: ["decision_items", 0, "special_tests", 0, "defects", 0, "photos", 0] }],
        });
        // The Goods Issue and its item ledger movement were written before the refusal, so only the rollback removes them. The
        // destroyed units post on the item ledger, never on stock_movements (back-merge BR2).
        const issueInsert = statements.findIndex((text) => insertInto("qc_issues").test(text));
        expect(issueInsert).toBeGreaterThan(-1);
        expect(statements.findIndex((text) => insertInto("item_stock_movements").test(text))).toBeGreaterThan(-1);
        expect(statements.findIndex((text) => insertInto(LEGACY_STOCK_MOVEMENTS_TABLE).test(text))).toBe(-1);
        expect(statements.slice(issueInsert)).toContain("ROLLBACK");
        expect(await savedStateOf(seeded)).toEqual(before);
        expect(await holdBalance(seeded)).toBe(1000);
    });
});

describe("T14 a destructive test is refused where it would destroy the lot or its destination stock (BR12, BR21, AB6)", () => {
    test("AC28, AB6: a counted lot of 10 with a full-inspection special plan refuses destructive: true with FULL_INSPECTION, before BR21; no Goods Issue", async () => {
        const seeded = await seedCountLot(countedLot("10"));
        const { row } = await lotOf(seeded);
        // Cell n 13 on a lot of 10: the special plan is a full inspection of 10, so with the visual n the samples are above 10 (BR21).
        expect(row.special_plan).toMatchObject({ sample_size: 10 });
        expect(row.special_plan!.full_inspection).not.toBeNull();
        expect(row.sampling_plan).toMatchObject({ state: "APPLICABLE" });
        expect(row.sampling_plan!.state === "APPLICABLE" && row.sampling_plan!.sample_size + 10 > 10).toBe(true);
        const before = await savedStateOf(seeded);

        expect(await refusalOf(decideAs(seeded, await recheckOf(seeded)))).toEqual({
            statusCode: 422, code: "QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED",
            details: [{ path: ["decision_items", 0, "special_tests", 0, "destructive"], reason: "FULL_INSPECTION" }],
        });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AC38: a lot that is not counted yet refuses destructive: true with NOT_COUNTED; no Goods Issue", async () => {
        const seeded = await seedCountLot({ received: "1000" });
        const { row } = await lotOf(seeded);
        expect(row.special_test_blockers).toEqual(["NOT_COUNTED"]);
        const before = await savedStateOf(seeded);

        expect(await refusalOf(decideAs(seeded, await recheckOf(seeded)))).toEqual({
            statusCode: 422, code: "QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED",
            details: [{ path: ["decision_items", 0, "special_tests", 0, "destructive"], reason: "NOT_COUNTED" }],
        });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AC39: an older lot whose stock is in the destination warehouse refuses destructive: true with DESTINATION; a non-destructive test saves without a Goods Issue", async () => {
        const seeded = await seedCountLot(countedLot("1000"));
        await prisma.qCLot.update({ where: { id: seeded.lot_ids[0]! }, data: { stock_place: "DESTINATION" } });
        expect((await lotOf(seeded)).row.special_test_blockers).toEqual(["DESTINATION"]);
        const before = await savedStateOf(seeded);

        expect(await refusalOf(decideAs(seeded, await recheckOf(seeded, (key) => [specialTestItem(key, { name: "Uji Pecah" }), destroyingTestItem(key)])))).toEqual({
            statusCode: 422, code: "QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED",
            details: [{ path: ["decision_items", 0, "special_tests", 1, "destructive"], reason: "DESTINATION" }],
        });
        expect(await savedStateOf(seeded)).toEqual(before);

        await decideAs(seeded, await specialCheckOf(seeded, RELEASE_WITH_REASON, (key) => [specialTestItem(key, { defects: [defectItem(1, "Bocor", [1])] })]));
        expect(await prisma.qCDecisionSpecialTest.count({ where: { decision: { lot_id: seeded.lot_ids[0]! } } })).toBe(1);
        expect(await prisma.qCIssue.count()).toBe(0);
    });

    test("AB6: a COUNT lot of 30 with the visual 13 and two destructive tests of 13 (39) is refused with QC_SPECIAL_SAMPLE_ABOVE_LOT; no Goods Issue", async () => {
        const seeded = await seedCountLot(countedLot("30"));
        const before = await savedStateOf(seeded);

        const refused = await refusalOf(decideAs(seeded, await recheckOf(seeded, (key) => [destroyingTestItem(key, { name: "Uji A" }), destroyingTestItem(key, { name: "Uji B" })])));
        expect(refused).toEqual({ statusCode: 422, code: "QC_SPECIAL_SAMPLE_ABOVE_LOT", details: [{ path: ["decision_items", 0, "special_tests"] }] });
        expect(await savedStateOf(seeded)).toEqual(before);
    });
});

describe("T14 the idempotency key covers the Goods Issues of the check (AB2, S11)", () => {
    test("AB2: the same key twice replays the first result; one decision and one Goods Issue", async () => {
        const seeded = await seedL1();
        const request = await recheckOf(seeded);

        const first = await decideAs(seeded, request);
        const second = await decideAs(seeded, request);

        expect([first.replayed, second.replayed]).toEqual([false, true]);
        expect(wireOf(second.incoming)).toEqual(wireOf(first.incoming));
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(1);
        expect(await issuesOf(seeded.lot_ids[0]!)).toHaveLength(1);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 987, special: 13 });
    });

    test("AB2: the same key with changed special_tests is refused with IDEMPOTENCY_CONFLICT; nothing more is posted", async () => {
        const seeded = await seedL1();
        const request = await recheckOf(seeded);
        await decideAs(seeded, request);
        const changed: DecideIncomingInput = {
            ...request,
            decision_items: request.decision_items.map((item) => ({ ...item, special_tests: item.special_tests!.map((test) => ({ ...test, name: "Uji Retak" })) })),
        };

        expect(await refusalOf(decideAs(seeded, changed))).toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await issuesOf(seeded.lot_ids[0]!)).toHaveLength(1);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 987, special: 13 });
    });

    test("AB2: another actor's request with the same key is its own command: a second check after Cek ulang posts its own Goods Issue", async () => {
        const seeded = await seedL1();
        const first = await recheckOf(seeded);
        await decideAs(seeded, first);
        const other = { ...(await recheckOf(seeded)), idempotency_key: first.idempotency_key };

        const answer = await decideAs(seeded, other, staffActor(DECIDE_KEYS));

        expect(answer.replayed).toBe(false);
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(2);
        expect(await issuesOf(seeded.lot_ids[0]!)).toHaveLength(2);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 974, issued: 26, special: 26 });
    });
});
