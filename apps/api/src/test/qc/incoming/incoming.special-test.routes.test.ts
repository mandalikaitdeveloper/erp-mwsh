import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { seedCountedItemLot as seedCountedLot } from "../qc-item.fixture.js";
import { connectTestClient, type StandardRow } from "../sampling-standard/sampling-standard.fixture.js";
import {
    checkItem, decisionBody, decisionForm, defectItem, recheckRow, RELEASE_WITH_REASON, sendDecision, specialTestItem, type CheckRow, type SpecialTestItem,
} from "./incoming.decision-body.fixture.js";
import { seedSampledLot } from "./incoming.decision-lot.fixture.js";
import { LOCAL_PURCHASE_KEYS, QC_INCOMING_KEYS, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { BASE, token } from "./incoming.routes.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";
import { countedLot, decisionStateOf, pcsItem, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// T13 of docs/plans/2026-12-21-qc-special-test.md through POST /api/app/qc/incoming/:slug/decisions: the parse of the special
// tests (AC4–AC8, AB1), the permissions (AC16, AB3, AB4), and the codes of the service rules at their paths
// (docs/modules/qc/special-test/api.md → Error cases). Data: L1 of incoming.special-test.test.ts (1.000 pcs; visual 80 pcs,
// Ac 7; "Uji Khusus AQL 1,0" 13 pcs, Ac 0; "Kritis AQL 0,65" 20 pcs, Ac 0).

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
// `seedCountedItemLot` (the KG lot without a plan) adds tracking rows beside the plan lots.
const cleanup = cleanupItemAndPlanIncoming;
beforeEach(async () => {
    await cleanup();
    put.mockReset().mockImplementation(async () => {});
    del.mockReset().mockImplementation(async () => {});
});
afterEach(cleanup);

const UJI_KHUSUS = { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" } as const;
const KRITIS_065 = { name: "Kritis AQL 0,65", aql: 0.65, default_level: "S2" } as const;
const ANY_KEY = "a".repeat(64);

const DECIDE_KEYS = [...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS];
const decider = () => token(DECIDE_KEYS);
const chooser = () => token([...DECIDE_KEYS, PERMISSIONS.qc.incomingSamplingChoose]);

const markSpecialDefault = async (standard: StandardRow): Promise<void> => {
    const { version } = await samplingStandardService.detail(standard.slug);
    await samplingStandardService.setSpecialDefault(standard.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
};
const seedL1 = async (input: { lots?: number; mark?: boolean } = {}) => {
    const seeded = await seedSampledLot(observer, { place: "QC_WAREHOUSE", ...(input.lots && { lots: input.lots }) });
    const ujiKhusus = await publishNamedVersion(observer, 2, UJI_KHUSUS);
    const kritis = await publishNamedVersion(observer, 3, KRITIS_065);
    if (input.mark !== false) await markSpecialDefault(ujiKhusus);
    return { seeded, ujiKhusus, kritis, path: `${BASE}/${seeded.slug}/decisions` };
};

type Lots = { slug: string; lot_slugs: string[] };
const specialCheckOf = async (seeded: Lots, entry: CheckRow, tests: (key: string) => SpecialTestItem[], lot = 0): Promise<DecideIncomingInput> => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    const row = view.items!.flatMap((item) => item.lots).find((candidate) => candidate.slug === seeded.lot_slugs[lot])!;
    return decisionBody(view, [checkItem(row, { ...entry, special_tests: tests(row.special_plan?.plan_key ?? ANY_KEY) })]);
};

type ErrorBody = { code: string; details?: Array<{ path: unknown; message: string }> };
/** The status, code, and detail paths and messages of one send. */
const answerOf = async (res: Response) => {
    const body = (await res.json()) as ErrorBody;
    return { status: res.status, code: body.code, details: (body.details ?? []).map((issue) => [issue.path, issue.message]) };
};
/** The send of a payload that the test edits as raw JSON (a field the DTO type does not allow). */
const sendRaw = async (t: string, path: string, request: DecideIncomingInput, edit: (item: Record<string, unknown>) => Record<string, unknown>) => {
    const { photos, ...payload } = request;
    const item = edit(JSON.parse(JSON.stringify(payload.decision_items[0])) as Record<string, unknown>);
    return app.request(path, { method: "POST", headers: { Authorization: `Bearer ${t}` }, body: decisionForm({ ...payload, decision_items: [item], photos }) });
};
const savedStateOf = async (seeded: SeededPlanIncoming) => ({
    ...(await decisionStateOf(seeded)),
    special_tests: await prisma.qCDecisionSpecialTest.count(),
    issues: await prisma.qCIssue.count(),
});

describe("T13 POST /qc/incoming/:slug/decisions with special tests: the parse (BR2–BR4, AB1)", () => {
    test("AC4, AC5, AC6, AC7, AC8, AB5: refused at their paths with nothing saved; three valid tests answer 201 and are stored", async () => {
        const { seeded, path } = await seedL1();
        const t = await decider();
        const before = await savedStateOf(seeded);
        const tests = (...rows: Array<Partial<SpecialTestItem>>) => async () => specialCheckOf(seeded, {}, (key) => rows.map((row) => specialTestItem(key, row)));
        const refusedAt = async (request: () => Promise<DecideIncomingInput>, edit: (item: Record<string, unknown>) => Record<string, unknown> = (item) => item) =>
            answerOf(await sendRaw(t, path, await request(), edit));

        // AC4, AB5: four tests, each with a valid photo. The parse refuses them before any file is stored.
        const withPhoto = (name: string, position: number): Partial<SpecialTestItem> => ({ name, defects: [defectItem(1, "Bocor", [position])] });
        put.mockClear();
        const four = await refusedAt(tests(withPhoto("A", 1), withPhoto("B", 2), withPhoto("C", 3), withPhoto("D", 4)));
        expect(put.mock.calls).toEqual([]);
        expect(four).toEqual({ status: 422, code: "VALIDATION_ERROR", details: [[["decision_items", 0, "special_tests"], "Paling banyak 3 uji khusus"]] });
        // AC5: the tick with every card removed.
        expect(await refusedAt(tests(), (item) => ({ ...item, special_tests: [] })))
            .toEqual({ status: 422, code: "VALIDATION_ERROR", details: [[["decision_items", 0, "special_tests"], "Tambahkan minimal satu uji khusus"]] });
        // AC6: the same name without case and outer spaces, on the second card.
        expect(await refusedAt(tests({ name: "Uji Bocor" }, { name: " uji bocor " })))
            .toEqual({ status: 422, code: "VALIDATION_ERROR", details: [[["decision_items", 0, "special_tests", 1, "name"], "Nama uji sudah dipakai"]] });
        // AC7: an empty name.
        expect(await refusedAt(tests({ name: "   " })))
            .toEqual({ status: 422, code: "VALIDATION_ERROR", details: [[["decision_items", 0, "special_tests", 0, "name"], "Nama uji wajib diisi"]] });
        // AC8: no Total Issue.
        const withoutTotal = (item: Record<string, unknown>) => ({ ...item, special_tests: (item.special_tests as Array<Record<string, unknown>>).map(({ total_issue_qty: _total, ...test }) => test) });
        // QA final r1 Q7: the status and the code together with the field path, so a 400 at the same path fails.
        expect(await refusedAt(tests({}), withoutTotal))
            .toEqual({ status: 422, code: "VALIDATION_ERROR", details: [[["decision_items", 0, "special_tests", 0, "total_issue_qty"], expect.any(String)]] });
        expect(await savedStateOf(seeded)).toEqual(before);

        const saved = await sendDecision(t, path, await tests({ name: "Uji A", total_issue_qty: 0 }, { name: "Uji B", total_issue_qty: 0 }, { name: "Uji C", total_issue_qty: 0 })());
        expect(saved.status).toBe(201);
        expect(ResponseQCIncomingSchema.safeParse(((await saved.json()) as { data: unknown }).data).success).toBe(true);
        expect((await prisma.qCDecisionSpecialTest.findMany({ orderBy: { position: "asc" } })).map((row) => row.name)).toEqual(["Uji A", "Uji B", "Uji C"]);
        expect(await prisma.qCIssue.count()).toBe(0);
    });

    test("AB1: destroyed_qty or a Goods Issue line on a valid Cek ulang with a special test are refused at the field; without them it saves and posts no Goods Issue", async () => {
        const { seeded, path } = await seedL1();
        const t = await decider();
        // Cek ulang with one visual issue and "Uji Bocor" without an issue (full-inspection BR15).
        const recheck = () => specialCheckOf(seeded, recheckRow(), (key) => [specialTestItem(key)]);
        const before = await savedStateOf(seeded);

        for (const [name, value] of [["destroyed_qty", 13], ["issue_lines", [{ qty: 13, source_condition: "HOLD" }]]] as const) {
            const extra = (item: Record<string, unknown>) => ({ ...item, special_tests: (item.special_tests as Array<Record<string, unknown>>).map((test) => ({ ...test, [name]: value })) });
            expect(await answerOf(await sendRaw(t, path, await recheck(), extra)))
                .toEqual({ status: 422, code: "VALIDATION_ERROR", details: [[["decision_items", 0, "special_tests", 0], `Unrecognized key: "${name}"`]] });
        }
        expect(await savedStateOf(seeded)).toEqual(before);

        expect((await sendDecision(t, path, await recheck())).status).toBe(201);
        expect(await prisma.qCIssue.count()).toBe(0);
    });

    test("AC58, AB13: the old tick destructive, true or false, is refused at special_tests.0 before any file is stored; without it the Hold answers 201", async () => {
        const { seeded, path } = await seedL1();
        const t = await decider();
        // A Hold at the Re of "Uji Bocor" (1 issue, Ac 0): an old tab would send the tick to take its 13 units out of the lot.
        const hold = () => specialCheckOf(seeded, { result: "HOLD", defects: [defectItem(1, "Penyok", [1])] }, (key) => [specialTestItem(key, { defects: [defectItem(1, "Bocor", [2])] })]);
        const before = await savedStateOf(seeded);

        for (const destructive of [true, false]) {
            const tick = (item: Record<string, unknown>) => ({ ...item, special_tests: (item.special_tests as Array<Record<string, unknown>>).map((test) => ({ ...test, destructive })) });
            put.mockClear();
            expect(await answerOf(await sendRaw(t, path, await hold(), tick)))
                .toEqual({ status: 422, code: "VALIDATION_ERROR", details: [[["decision_items", 0, "special_tests", 0], 'Unrecognized key: "destructive"']] });
            expect(put.mock.calls).toEqual([]);
        }
        expect(await savedStateOf(seeded)).toEqual(before);

        expect((await sendDecision(t, path, await hold())).status).toBe(201);
        expect(await prisma.qCIssue.count()).toBe(0);
    });
});

describe("T13 POST /qc/incoming/:slug/decisions with special tests: who may send it (S01, S05, BR7)", () => {
    test("401 without a token; AB4 403 without the PO category grant; AC16, AB3 403 for a named version without qc:incoming:sampling-choose; AC15 201 with it", async () => {
        const { seeded, kritis, path } = await seedL1();
        const before = await savedStateOf(seeded);
        const { lots } = await incomingService.samplingPlans(seeded.slug, { standard: kritis.slug, purpose: "SPECIAL" }, SYSTEM_ACTOR);
        const chosen = () => specialCheckOf(seeded, {}, () => [
            specialTestItem(lots[0]!.sampling_plan.plan_key, { name: "Uji Pecah", sampling_standard_slug: kritis.slug, sampling_reason: "Botol kaca baru" }),
        ]);

        expect((await app.request(path, { method: "POST", body: decisionForm(await chosen()) })).status).toBe(401);
        // AB4: the choose key passes the check of the named version, so only the PO category check can refuse this token.
        const withoutCategory = await token([...QC_INCOMING_KEYS, PERMISSIONS.qc.incomingSamplingChoose]);
        expect(await answerOf(await sendDecision(withoutCategory, path, await chosen()))).toMatchObject({ status: 403, code: "FORBIDDEN" });
        expect(await answerOf(await sendDecision(await decider(), path, await chosen()))).toMatchObject({ status: 403, code: "FORBIDDEN" });
        expect(await savedStateOf(seeded)).toEqual(before);

        expect((await sendDecision(await chooser(), path, await chosen())).status).toBe(201);
        expect(await prisma.qCDecisionSpecialTest.findMany({ select: { name: true, sample_size: true, ac: true, standard_id: true, chosen_reason: true } }))
            .toEqual([{ name: "Uji Pecah", sample_size: 20, ac: 0, standard_id: kritis.id, chosen_reason: "Botol kaca baru" }]);
    });

    // QA final r1 Q3: the narrowest token of a check. Without release, correct, count, or any qc:issue key, an extra key check on
    // the save of Cek ulang answers 403 here.
    test("AC48: a token with only qc:incoming:decide and the PO category read saves a Cek ulang with a special test with 201: no Goods Issue and 1.000 undecided", async () => {
        const { seeded, path } = await seedL1();
        const t = await token([PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.categoryLocalRead]);
        const recheck = await specialCheckOf(seeded, recheckRow(), (key) => [specialTestItem(key)]);

        const saved = await sendDecision(t, path, recheck);

        expect(saved.status).toBe(201);
        expect(await prisma.qCDecision.findMany({ where: { lot_id: seeded.lot_ids[0]! }, select: { result: true, created_by: true } })).toEqual([{ result: "RECHECK", created_by: "staff@test.local" }]);
        expect(await prisma.qCIssue.count()).toBe(0);
        const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! } });
        expect([Number(lot.hold_qty), Number(lot.issued_permanent_qty), lot.quality_status]).toEqual([1000, 0, null]);
        const hold = await prisma.itemStockBalance.findMany({ where: { item_id: seeded.item_ids[0]!, warehouse_id: seeded.qc_warehouse_id, stock_condition: "HOLD" } });
        expect(hold.reduce((total, row) => total + Number(row.qty), 0)).toBe(1000);
    });

    // review be r2 B10: each PO category check refuses on its own. The first runs before a file is stored, the second under the PO lock.
    test("AB4, AB5: a valid photo without the PO category grant answers 403 before any file is stored; the same request with it answers 201", async () => {
        const { seeded, path } = await seedL1();
        const before = await savedStateOf(seeded);
        const withPhoto = () => specialCheckOf(seeded, RELEASE_WITH_REASON, (key) => [specialTestItem(key, { defects: [defectItem(1, "Bocor", [1])] })]);
        put.mockClear();

        const refused = await answerOf(await sendDecision(await token(QC_INCOMING_KEYS), path, await withPhoto()));

        expect(refused).toMatchObject({ status: 403, code: "FORBIDDEN" });
        expect(put.mock.calls).toEqual([]);
        expect(await savedStateOf(seeded)).toEqual(before);
        expect((await sendDecision(await decider(), path, await withPhoto())).status).toBe(201);
        expect(put.mock.calls).toHaveLength(1);
    });

    test("AB4: a supplier that becomes Fragrance while the save waits on the PO lock answers 403 with no decision", async () => {
        const { seeded, path } = await seedL1();
        const before = await savedStateOf(seeded);
        const request = await specialCheckOf(seeded, {}, (key) => [specialTestItem(key)]);
        const { supplier_id } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: seeded.po_id }, select: { supplier_id: true } });
        // The holder changes the category under the PO lock. The first check still reads the committed LOCAL supplier.
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${seeded.po_id} FOR UPDATE`;
            await tx.supplier.update({ where: { id: supplier_id }, data: { is_fragrance: true } });
        });

        const sent = Promise.resolve(sendDecision(await decider(), path, request)).then(answerOf);
        await waitForLockWaiters(1);
        await held.release();

        expect(await sent).toMatchObject({ status: 403, code: "FORBIDDEN" });
        expect(await savedStateOf(seeded)).toEqual(before);
    });
});

describe("T13 POST /qc/incoming/:slug/decisions with special tests: the codes of the service rules", () => {
    test("AC17 QC_SPECIAL_DEFAULT_MISSING and AC18 QC_SPECIAL_TEST_NOT_ALLOWED answer 422 at their paths", async () => {
        const { seeded, path } = await seedL1({ mark: false });
        const t = await decider();
        const kg = await seedCountedLot({ qty: 100 });

        expect(await answerOf(await sendDecision(t, path, await specialCheckOf(seeded, {}, () => [specialTestItem(ANY_KEY)]))))
            .toMatchObject({ status: 422, code: "QC_SPECIAL_DEFAULT_MISSING", details: [[["decision_items", 0, "special_tests", 0], expect.any(String)]] });
        const kgLot = { slug: kg.incoming.slug, lot_slugs: [kg.lotSlug] };
        expect(await answerOf(await sendDecision(t, `${BASE}/${kg.incoming.slug}/decisions`, await specialCheckOf(kgLot, {}, () => [specialTestItem(ANY_KEY)]))))
            .toMatchObject({ status: 422, code: "QC_SPECIAL_TEST_NOT_ALLOWED", details: [[["decision_items", 0, "special_tests"], expect.any(String)]] });
        expect(await prisma.qCDecision.count()).toBe(0);
    });

    test("AC10: a move of the mark after the open answers 409 SAMPLING_PLAN_CHANGED", async () => {
        const { seeded, kritis, path } = await seedL1();
        const opened = await specialCheckOf(seeded, {}, (key) => [specialTestItem(key)]);
        await markSpecialDefault(kritis);

        expect(await answerOf(await sendDecision(await decider(), path, opened))).toMatchObject({ status: 409, code: "SAMPLING_PLAN_CHANGED" });
        expect(await prisma.qCDecision.count()).toBe(0);
    });

    test("AC29: 39 sample units of a lot of 30 answer 422 QC_SPECIAL_SAMPLE_ABOVE_LOT with 'Jumlah sampel semua uji melebihi sisa lot'; 26 answer 201", async () => {
        await seedL1();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("30"))], { coverage_rule: "COUNT", hold_balance: true });
        const path = `${BASE}/${seeded.slug}/decisions`;
        const t = await decider();

        expect(await answerOf(await sendDecision(t, path, await specialCheckOf(seeded, {}, (key) => [specialTestItem(key, { name: "Uji A" }), specialTestItem(key, { name: "Uji B" })]))))
            .toEqual({ status: 422, code: "QC_SPECIAL_SAMPLE_ABOVE_LOT", details: [[["decision_items", 0, "special_tests"], "Jumlah sampel semua uji melebihi sisa lot"]] });
        expect((await sendDecision(t, path, await specialCheckOf(seeded, {}, (key) => [specialTestItem(key, { name: "Uji A" })]))).status).toBe(201);
    });

    test("AC22 201 with 5 + 5 photos; AC23 422 QC_DEFECT_PHOTO_LIMIT with 'Paling banyak 5 foto per uji' and no stored file; AC24 422 QC_HOLD_PHOTO_REQUIRED", async () => {
        const { seeded, path } = await seedL1({ lots: 2 });
        const t = await decider();

        expect(await answerOf(await sendDecision(t, path, await specialCheckOf(seeded, RELEASE_WITH_REASON, (key) => [
            specialTestItem(key, { defects: [defectItem(1, "Bocor", [1, 2, 3]), defectItem(1, "Retak", [4, 5, 6])] }),
        ])))).toEqual({ status: 422, code: "QC_DEFECT_PHOTO_LIMIT", details: [[["decision_items", 0, "special_tests", 0, "defects"], "Paling banyak 5 foto per uji"]] });
        expect(put.mock.calls).toEqual([]);
        expect(await answerOf(await sendDecision(t, path, await specialCheckOf(seeded, { result: "HOLD", defects: [defectItem(1, "Penyok", [1])] }, (key) => [
            specialTestItem(key, { defects: [defectItem(1, "Bocor", [])] }),
        ])))).toEqual({ status: 422, code: "QC_HOLD_PHOTO_REQUIRED", details: [[["decision_items", 0, "special_tests", 0, "defects", 0, "photos"], "Foto wajib untuk Hold"]] });
        expect(await prisma.qCDecision.count()).toBe(0);

        const saved = await sendDecision(t, path, await specialCheckOf(seeded, { ...RELEASE_WITH_REASON, defects: [defectItem(5, "Penyok", [1, 2, 3, 4, 5])] }, (key) => [
            specialTestItem(key, { defects: [defectItem(1, "Bocor", [6, 7, 8, 9, 10])] }),
        ]));
        expect(saved.status).toBe(201);
        expect(await prisma.qCDecisionDefectPhoto.count()).toBe(10);
    });

    test("AC43: visual Total Issue 0 and a special test with Jumlah cacat 1 open Hold through the parse and the service (BR24)", async () => {
        const { seeded, path } = await seedL1();

        const res = await sendDecision(await decider(), path, await specialCheckOf(seeded, { result: "HOLD" }, (key) => [specialTestItem(key, { defects: [defectItem(1, "Bocor")] })]));

        expect(res.status).toBe(201);
        expect(await prisma.qCDecision.findFirstOrThrow({ select: { result: true, recommendation: true, deviation_reason: true } }))
            .toEqual({ result: "HOLD", recommendation: "HOLD", deviation_reason: null });
    });
});
