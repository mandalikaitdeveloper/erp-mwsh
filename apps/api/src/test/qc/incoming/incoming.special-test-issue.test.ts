import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as qcShared from "../../../modules/application/qc/internal/qc.shared.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { traceStatements } from "../../fixtures/statements.js";
import { connectTestClient, type StandardRow } from "../sampling-standard/sampling-standard.fixture.js";
import { checkItem, decisionBody, defectItem, recheckRow, RELEASE_WITH_REASON, specialTestItem, type CheckRow, type SpecialTestItem } from "./incoming.decision-body.fixture.js";
import { seedSampledLot, THREE } from "./incoming.decision-lot.fixture.js";
import { LOCAL_PURCHASE_KEYS, QC_INCOMING_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupPlanIncoming, decisionStateOf, publishNamedVersion, wireOf } from "./incoming.sampling-plan.fixture.js";

// docs/plans/2026-12-22-qc-no-destructive-test.md T7: a quality check with a special test posts no Goods Issue and moves no stock
// (docs/modules/qc/special-test/README.md BR25, BR27; AC48, AB14; plan N2). L1 (README → Acceptance criteria): the counted PCS lot of
// 1.000, a DIRECT lot in Gudang QC. The visual default "Umum AQL 4,0" (Level II) gives n 80, Ac 7 / Re 8; the Default Uji Khusus
// "Uji Khusus AQL 1,0" (Level S2) gives n 13, Ac 0 / Re 1.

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
const DECIDE_KEYS = [...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS];

const markSpecialDefault = async (standard: StandardRow): Promise<void> => {
    const { version } = await samplingStandardService.detail(standard.slug);
    await samplingStandardService.setSpecialDefault(standard.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
};

/** L1 (one lot, or `lots` lots of 1.000), with "Uji Khusus AQL 1,0" (version 2) marked "Default Uji Khusus". */
const seedL1 = async (lots = 1) => {
    const seeded = await seedSampledLot(observer, { place: "QC_WAREHOUSE", lots });
    await markSpecialDefault(await publishNamedVersion(observer, 2, UJI_KHUSUS));
    return seeded;
};

type Lots = { slug: string; lot_slugs: string[] };
const lotOf = async (seeded: Lots, index = 0) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return { view, row: view.items!.flatMap((item) => item.lots).find((candidate) => candidate.slug === seeded.lot_slugs[index])! };
};
const specialCheckOf = async (seeded: Lots, entry: CheckRow, tests: (key: string) => SpecialTestItem[], index = 0): Promise<DecideIncomingInput> => {
    const { view, row } = await lotOf(seeded, index);
    return decisionBody(view, [checkItem(row, { ...entry, special_tests: tests(row.special_plan!.plan_key) })]);
};
const decideAs = (seeded: { slug: string }, request: DecideIncomingInput, actor: qcShared.QCActor = SYSTEM_ACTOR) =>
    incomingService.recordDecisions(seeded.slug, request, actor);

/** "Uji Bocor" with one baris issue of 1 (its Re) and the photo at `photo`. */
const leaking = (key: string, photo = 1): SpecialTestItem => specialTestItem(key, { defects: [defectItem(1, "Bocor", [photo])] });
/** Cek ulang with one visual issue and "Uji Bocor" without an issue (full-inspection BR15). */
const recheckOf = (seeded: Lots, index = 0) => specialCheckOf(seeded, recheckRow(), (key) => [specialTestItem(key)], index);

const refusalOf = async (call: Promise<unknown>) => {
    const error = await call.then(() => null, (reason: unknown) => reason);
    expect(error).not.toBeNull();
    const { statusCode, code } = error as { statusCode: number; code: string };
    return { statusCode, code };
};

const insertInto = (table: string): RegExp => new RegExp(`INSERT\\s+INTO\\s+(?:"public"\\.)?"?${table}"?(?!\\w)`);

const lotQuantities = async (lotId: string) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: lotId } });
    return { hold: Number(lot.hold_qty), issued: Number(lot.issued_permanent_qty), status: lot.quality_status };
};
const holdBalance = async (seeded: { rm_ids: string[]; qc_warehouse_id: string }): Promise<number> => {
    const rows = await prisma.rMStock.findMany({ where: { rm_id: seeded.rm_ids[0]!, location_id: seeded.qc_warehouse_id, stock_condition: "HOLD" } });
    return rows.reduce((total, row) => total + Number(row.qty), 0);
};

describe("a check with a special test posts no Goods Issue (BR27, plan N2)", () => {
    test("AC48: Cek ulang, Hold, and Release with a special test on L1 post no Goods Issue; each lot keeps 1.000 undecided, and the Hold holds 1.000", async () => {
        const seeded = await seedL1(3);
        // Until T16 refuses it, a request with the old tick of "Uji merusak sampel" saves a normal special test (BR25).
        const oldTick = (test: SpecialTestItem): SpecialTestItem => ({ ...test, destructive: true });
        const movements = await prisma.stockMovement.count();

        await decideAs(seeded, await specialCheckOf(seeded, recheckRow(), (key) => [oldTick(specialTestItem(key))], 0));
        await decideAs(seeded, await specialCheckOf(seeded, { result: "HOLD", defects: THREE }, (key) => [oldTick(leaking(key, 3))], 1));
        await decideAs(seeded, await specialCheckOf(seeded, RELEASE_WITH_REASON, (key) => [oldTick(leaking(key))], 2));

        expect(await prisma.qCIssue.count()).toBe(0);
        expect(await prisma.stockMovement.count()).toBe(movements);
        expect(await Promise.all(seeded.lot_ids.map(lotQuantities))).toEqual([
            { hold: 1000, issued: 0, status: null },
            { hold: 1000, issued: 0, status: "HOLD" },
            { hold: 1000, issued: 0, status: null },
        ]);
        expect(await holdBalance(seeded)).toBe(3000);
        const decisions = await prisma.qCDecision.findMany({ where: { incoming_id: seeded.id }, include: { special_tests: true } });
        const byLot = seeded.lot_ids.map((id) => decisions.find((decision) => decision.lot_id === id)!);
        expect(byLot.map((decision) => [decision.result, decision.held_qty === null ? null : Number(decision.held_qty)])).toEqual([
            ["RECHECK", null], ["HOLD", 1000], ["RELEASED", null],
        ]);
        expect(byLot.map((decision) => decision.special_tests.map((test) => [test.name, test.destructive]))).toEqual([
            [["Uji Bocor", false]], [["Uji Bocor", false]], [["Uji Bocor", false]],
        ]);
    });

    test("AC48: a token with only qc:incoming:decide and the PO category read saves Cek ulang with a special test; no qc:issue key is needed", async () => {
        const seeded = await seedL1();
        const actor = staffActor(DECIDE_KEYS);
        expect(actor.perms.some((key) => key.startsWith("qc:issue"))).toBe(false);

        await decideAs(seeded, await recheckOf(seeded), actor);

        expect(await prisma.qCIssue.count()).toBe(0);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toEqual({ hold: 1000, issued: 0, status: null });
    });

    test("flow.md → Failure: a refusal after the writes of a Hold rolls back the decision, its BA number, the tests, the lines, the lot, and the audit", async () => {
        const seeded = await seedL1();
        // An old photo that no corrected decision of this lot holds. createDefects refuses it after the decision and its tests are written.
        const unknownPhoto = { defect_qty: 1, reason: "Bocor", photos: [{ photo_slug: `qdp-${crypto.randomUUID()}` }] };
        const request = await specialCheckOf(seeded, { result: "HOLD", defects: [defectItem(1, "Penyok", [1])] }, (key) => [specialTestItem(key, { defects: [unknownPhoto] })]);
        const savedState = async () => ({
            ...(await decisionStateOf(seeded)),
            special_tests: await prisma.qCDecisionSpecialTest.count(),
            lines: await prisma.qCDecisionDefect.count(),
            lot: await lotQuantities(seeded.lot_ids[0]!),
        });
        const before = await savedState();

        const { result: refused, statements } = await traceStatements(() => refusalOf(decideAs(seeded, request)));

        expect(refused).toEqual({ statusCode: 422, code: "QC_DEFECT_PHOTO_INVALID" });
        // The decision and its test were written before the refusal, so only the rollback removes them.
        const decisionInsert = statements.findIndex((text) => insertInto("qc_decisions").test(text));
        expect(decisionInsert).toBeGreaterThan(-1);
        expect(statements.findIndex((text) => insertInto("qc_decision_special_tests").test(text))).toBeGreaterThan(decisionInsert);
        expect(statements.slice(decisionInsert)).toContain("ROLLBACK");
        expect(await savedState()).toEqual(before);
        expect(await prisma.qCDecision.count({ where: { ba_number: { not: null } } })).toBe(0);
        expect(await holdBalance(seeded)).toBe(1000);
    });
});

describe("the idempotency key of a check with a special test (AB14, S11)", () => {
    test("AB14: the same key twice replays the first result; one decision and no Goods Issue", async () => {
        const seeded = await seedL1();
        const request = await recheckOf(seeded);

        const first = await decideAs(seeded, request);
        const second = await decideAs(seeded, request);

        expect([first.replayed, second.replayed]).toEqual([false, true]);
        expect(wireOf(second.incoming)).toEqual(wireOf(first.incoming));
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(1);
        expect(await prisma.qCIssue.count()).toBe(0);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 1000 });
    });

    test("AB14: the same key with changed special_tests is refused with IDEMPOTENCY_CONFLICT; nothing more is stored", async () => {
        const seeded = await seedL1();
        const request = await recheckOf(seeded);
        await decideAs(seeded, request);
        const changed: DecideIncomingInput = {
            ...request,
            decision_items: request.decision_items.map((item) => ({ ...item, special_tests: item.special_tests!.map((test) => ({ ...test, name: "Uji Retak" })) })),
        };

        expect(await refusalOf(decideAs(seeded, changed))).toEqual({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(1);
        expect(await prisma.qCDecisionSpecialTest.findMany({ select: { name: true } })).toEqual([{ name: "Uji Bocor" }]);
    });

    test("AB14: another actor's request with the same key is its own command: a second check after Cek ulang stores its own decision", async () => {
        const seeded = await seedL1();
        const first = await recheckOf(seeded);
        await decideAs(seeded, first);
        const other = { ...(await recheckOf(seeded)), idempotency_key: first.idempotency_key };

        const answer = await decideAs(seeded, other, staffActor(DECIDE_KEYS));

        expect(answer.replayed).toBe(false);
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(2);
        expect(await prisma.qCIssue.count()).toBe(0);
        expect(await lotQuantities(seeded.lot_ids[0]!)).toMatchObject({ hold: 1000 });
    });

    test("AB14: a check without a special test, stored before this change with the old lot fields, replays its first answer", async () => {
        const seeded = await seedL1();
        const { view, row } = await lotOf(seeded);
        const request = decisionBody(view, [checkItem(row, { defects: THREE })]);
        const first = await decideAs(seeded, request);
        // The stored answer of a check saved before this change: its lot has the fields of the destructive test.
        const where = { idempotency_scope_idempotency_key: { idempotency_scope: qcShared.qcScope("QC_INCOMING_DECIDE", SYSTEM_ACTOR.id), idempotency_key: request.idempotency_key } };
        const event = await prisma.qCAuditEvent.findUniqueOrThrow({ where, select: { payload: true } });
        const payload = event.payload as Prisma.JsonObject & { result: { items: Array<{ lots: Array<Record<string, unknown>> }> } };
        for (const lot of payload.result.items.flatMap((item) => item.lots)) Object.assign(lot, { special_test_blockers: [], special_sample_qty: 0 });
        await prisma.qCAuditEvent.update({ where, data: { payload } });

        const replay = await decideAs(seeded, request);

        expect(replay.replayed).toBe(true);
        expect(wireOf(replay.incoming.items![0]!.lots[0]!.decisions)).toEqual(wireOf(first.incoming.items![0]!.lots[0]!.decisions));
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(1);
        expect(await prisma.qCIssue.count()).toBe(0);
    });
});
