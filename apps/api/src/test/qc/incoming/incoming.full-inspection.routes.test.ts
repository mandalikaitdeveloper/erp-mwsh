import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { QCFullInspectionCheckDTO } from "@erp/shared/enums";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import type { CountIncomingInput } from "../../../modules/application/qc/incoming/incoming.count.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { boxEntry, countBody, fortyBoxes, weighedBoxes } from "./incoming.count-body.fixture.js";
import { defectItem, NEW_SAMPLE, type SpecialTestItem } from "./incoming.decision-body.fixture.js";
import { requestOf } from "./incoming.decision-lot.fixture.js";
import { LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    correctNewest, DESTRUCTIVE_AT_RE, inOrder, issues, newSample, PLAIN_HOLD, save, seedDirectLot, seedDirectSpecialLot, seedReceivedLots, sendAs, sortResult, STAFF, withTest,
} from "./incoming.full-inspection.fixture.js";
import { auth, BASE, OVER_JSON_LIMIT, send, token } from "./incoming.routes.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";
import { countedLot, pcsItem, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";
import { recordSplit, splitBody } from "./incoming.split-decision.fixture.js";

// bun run --cwd apps/api test src/test/qc/incoming/incoming.full-inspection.routes.test.ts
// T11 of docs/plans/2026-12-22-qc-full-inspection-main.md: POST /qc/incoming/:slug/full-inspections, the move of an open HOLD to "Sortir 100%"
// or "Hitung 100%" (docs/modules/qc/full-inspection/README.md BR4, BR12–BR14, AC16, AC29, AB5; api.md; notes N8 and N17 of the first plan). The lot has
// 1.000 pcs: the visual sample is 80 (Ac 7 / Re 8), and a count opens 8 of its 40 boxes.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(cleanupItemAndPlanIncoming);
afterEach(cleanupItemAndPlanIncoming);

type Seeded = Pick<SeededPlanIncoming, "id" | "slug" | "item_ids" | "lot_ids" | "lot_slugs">;
type Entry = Omit<CountIncomingInput["count_items"][0], "lot_slug" | "expected_lot_version">;

/** Kepala QC with only the keys of the move: no `qc:incoming:read`, no key of a check, and no category `receive`. */
const MOVE_KEYS = [PERMISSIONS.qc.incomingRelease, PERMISSIONS.qc.categoryLocalRead];
const COUNTER = staffActor([PERMISSIONS.qc.incomingCount, ...LOCAL_PURCHASE_KEYS]);
const HELD_COUNT: Entry = { ...fortyBoxes(998), outcome: "HOLD" };

const readLot = async (seeded: Seeded) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return { view, row: view.items![0]!.lots[0]! };
};
const countRequest = async (seeded: Seeded, entry: Entry): Promise<CountIncomingInput> => {
    const { view, row } = await readLot(seeded);
    return countBody(view, [boxEntry(row, entry)]);
};
const count = async (seeded: Seeded, entry: Entry, actor: QCActor = COUNTER) => incomingService.recordCounts(seeded.slug, await countRequest(seeded, entry), actor);

/** A received lot that is not counted. */
const seedUncounted = (qty = 1000, unit?: string): Promise<Seeded> => seedReceivedLots([qty], unit);
const seedHeldCount = async (entry: Entry = HELD_COUNT, qty?: number, unit?: string): Promise<Seeded> => {
    const seeded = await seedUncounted(qty, unit);
    await count(seeded, entry);
    return seeded;
};
const seedHeldQuality = async (): Promise<SeededPlanIncoming> => {
    const seeded = await seedDirectLot(observer);
    await save(seeded, PLAIN_HOLD, STAFF);
    return seeded;
};
/** A plain HOLD with 3 visual issues and one special test of 13 (Ac 0 / Re 1). */
const seedHeldTest = async (row: Partial<SpecialTestItem>): Promise<SeededPlanIncoming> => {
    const seeded = await seedDirectSpecialLot(observer);
    await save(seeded, { ...(await withTest(seeded, { result: "HOLD", ...issues(3) }, row)), deviation_reason: "Tunggu supplier" }, STAFF);
    return seeded;
};
const HELD: ReadonlyArray<{ check: QCFullInspectionCheckDTO; seed: () => Promise<Seeded>; ba: RegExp }> = [
    { check: "QUALITY", seed: seedHeldQuality, ba: /^BA-QC-KUA-/ },
    { check: "COUNT", seed: seedHeldCount, ba: /^BA-QC-KTS-/ },
];

const pathOf = (seeded: Pick<Seeded, "slug">) => `${BASE}/${seeded.slug}/full-inspections`;
type Body = Record<string, unknown>;
const bodyOf = async (seeded: Seeded, check: QCFullInspectionCheckDTO, extra: Body = {}): Promise<Body> => {
    const { view, row } = await readLot(seeded);
    return { expected_version: view.version, idempotency_key: crypto.randomUUID(), lot_slug: row.slug, expected_lot_version: row.version, check, ...extra };
};
type Answer = { status: number; code?: string | undefined; paths: unknown[]; data: unknown };
const post = async (seeded: Pick<Seeded, "slug">, body: Body, bearer?: string): Promise<Answer> => {
    const res = await send(bearer ?? await token(MOVE_KEYS), "POST", pathOf(seeded), body);
    const { code, details, data } = (await res.json()) as { code?: string; details?: Array<{ path: unknown }>; data?: unknown };
    return { status: res.status, code, paths: Array.isArray(details) ? details.map((issue) => issue.path) : [], data };
};
const move = async (seeded: Seeded, check: QCFullInspectionCheckDTO, extra: Body = {}) => post(seeded, await bodyOf(seeded, check, extra));
/** The same call as a promise that fails with the code of the answer, for `inOrder`. */
const moveOrThrow = async (seeded: Seeded, body: Body) => {
    const answer = await post(seeded, body);
    if (answer.status !== 201) throw Object.assign(new Error(`move answered ${answer.status}`), { code: answer.code });
};
const incomingOf = (answer: Answer) => ResponseQCIncomingSchema.parse(answer.data);

/** Each stored check with its BA number, held quantity, lines, photos, tests, and boxes: a move changes none of it (BR12, A7). */
const checksOf = async ({ id }: Seeded) => ({
    decisions: await prisma.qCDecision.findMany({
        where: { incoming_id: id }, orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: { sampling_plan: true, special_tests: { orderBy: { position: "asc" } }, defects: { orderBy: { position: "asc" }, include: { photos: true } } },
    }),
    counts: await prisma.qCCount.findMany({
        where: { incoming_id: id }, orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { box_lines: { include: { findings: true } } },
    }),
});
const ordersOf = ({ id }: Seeded) => prisma.qCFullInspection.findMany({ where: { OR: [{ count: { incoming_id: id } }, { decision: { incoming_id: id } }] } });
const versionsOf = async (seeded: Seeded) => {
    const { version } = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.id }, select: { version: true } });
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! }, select: { version: true } });
    return [version, lot.version] as const;
};
/** Everything that a refused move must leave as it was. */
const stateOf = async (seeded: Seeded) => ({
    ...(await checksOf(seeded)),
    orders: (await ordersOf(seeded)).length,
    versions: await versionsOf(seeded),
    lots: await prisma.qCLot.findMany({ where: { incoming_id: seeded.id }, select: { hold_qty: true, good_qty: true, reject_qty: true, special_sample_qty: true, quality_status: true, counted_at: true } }),
    issues: await prisma.qCIssue.count(),
    movements: await prisma.itemStockMovement.count({ where: { item_id: { in: seeded.item_ids } } }),
    events: await prisma.qCAuditEvent.count({ where: { incoming_id: seeded.id } }),
    logs: await prisma.loggingActivity.count({ where: { description: { contains: seeded.slug } } }),
});
/** Each body is refused with this answer, and no row changes. */
const expectRefused = async (seeded: Seeded, bodies: readonly Body[], answer: Partial<Answer>, bearer?: string) => {
    const before = await stateOf(seeded);
    for (const body of bodies) expect(await post(seeded, body, bearer)).toMatchObject(answer);
    expect(await stateOf(seeded)).toEqual(before);
};
const STATE_INVALID = { status: 400, code: "QC_STATE_INVALID" };
const NOT_OFFERED = { status: 422, code: "QC_FULL_INSPECTION_NOT_OFFERED", paths: [["check"]] };
const REASON_REQUIRED = { status: 422, code: "VALIDATION_ERROR", paths: [["reason"]] };
const FORBIDDEN = { status: 403, code: "FORBIDDEN" };

describe("POST /qc/incoming/:slug/full-inspections: access (S01, S05, AB5)", () => {
    test("401 without a token and with a malformed Bearer token; nothing changes", async () => {
        const seeded = await seedHeldQuality();
        const body = JSON.stringify(await bodyOf(seeded, "QUALITY"));
        const before = await stateOf(seeded);

        const statuses = [];
        for (const headers of [{}, auth("not-a-token")]) {
            statuses.push((await app.request(pathOf(seeded), { method: "POST", headers: { ...headers, "content-type": "application/json" }, body })).status);
        }

        expect(statuses).toEqual([401, 401]);
        expect(await stateOf(seeded)).toEqual(before);
    });

    for (const { check, seed } of HELD) {
        test(`AB5: ${check}: 403 for staff with every key of a check but no release key, and 403 without the category read key`, async () => {
            const seeded = await seed();
            const body = await bodyOf(seeded, check);
            const staff = await token([
                PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.incomingCount, PERMISSIONS.qc.incomingCorrect, ...LOCAL_PURCHASE_KEYS,
            ]);
            await expectRefused(seeded, [body], FORBIDDEN, staff);
            const otherCategory = await token([PERMISSIONS.qc.incomingRelease, PERMISSIONS.qc.categoryImportRead, PERMISSIONS.qc.categoryFragranceRead]);
            await expectRefused(seeded, [body], FORBIDDEN, otherCategory);
        });
    }

    test("404 for a lot of another Incoming, an unknown lot, and an unknown Incoming; neither Incoming changes", async () => {
        const [seeded, other] = [await seedHeldQuality(), await seedHeldCount()];
        const body = await bodyOf(seeded, "QUALITY");
        const foreign = await bodyOf(other, "COUNT");
        const before = await stateOf(other);
        const notFound = { status: 404, code: "QC_DOCUMENT_NOT_FOUND" };

        await expectRefused(seeded, [{ ...body, lot_slug: foreign.lot_slug, expected_lot_version: foreign.expected_lot_version, check: "COUNT" }, { ...body, lot_slug: "lot-unknown" }], notFound);
        expect(await post({ slug: "qci-unknown" }, body)).toMatchObject(notFound);

        expect(await stateOf(other)).toEqual(before);
    });
});

describe("the move of an open HOLD (BR12, BR13, AC16, N8)", () => {
    for (const { check, seed, ba } of HELD) {
        test(`AC16: ${check}: Kepala QC without receive gets 201; one order, one audit event, one log, both versions + 1, and the BA stays`, async () => {
            const seeded = await seed();
            const before = await stateOf(seeded);
            const event = { incoming_id: seeded.id, event_type: "INCOMING_UPDATED" as const };

            const answer = await move(seeded, check);

            expect(answer.status).toBe(201);
            const after = await stateOf(seeded);
            const [version, lotVersion] = before.versions;
            // Every other part of the state is as before: the checks with their BA, the quantities, the Goods Issues, and the ledger.
            expect(after).toEqual({ ...before, orders: 1, versions: [version + 1, lotVersion + 1], events: before.events + 1, logs: before.logs + 1 });
            const held = check === "QUALITY" ? after.decisions[0]! : after.counts[0]!;
            expect(held.ba_number).toMatch(ba);
            const [order] = await ordersOf(seeded);
            expect(order).toMatchObject({
                count_id: check === "COUNT" ? held.id : null, decision_id: check === "QUALITY" ? held.id : null, at_check: false, reason: null, created_by: "staff@test.local",
            });
            const [moved, ...others] = await prisma.qCAuditEvent.findMany({ where: event });
            expect(others).toEqual([]);
            expect(moved).toMatchObject({ lot_id: seeded.lot_ids[0]!, source_id: order!.id, actor_email: "staff@test.local", payload: { kind: "FULL_INSPECTION", check, ba_number: held.ba_number } });

            const lot = incomingOf(answer).items![0]!.lots[0]!;
            const row = check === "QUALITY" ? lot.decisions[0]! : lot.counts[0]!;
            expect(row).toMatchObject({ ba_number: held.ba_number, full_inspection: { at_check: false, reason: null, created_by: "staff@test.local" } });
            expect(answer.data).toMatchObject({ replayed: false });
        });
    }

    test("after the move, staff save the sort result without the release key, and a new sample is refused", async () => {
        const seeded = await seedHeldQuality();
        expect((await move(seeded, "QUALITY")).status).toBe(201);

        await expect(save(seeded, { ...(await newSample(seeded, issues(2))), ...NEW_SAMPLE }, STAFF)).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        await save(seeded, sortResult(991, 91), STAFF);

        expect((await readLot(seeded)).row.decisions.at(-1)).toMatchObject({ result: "RELEASED", checked_qty: 991 });
    });

    test("after the move, staff save the full count without the release key", async () => {
        const seeded = await seedHeldCount();
        expect((await move(seeded, "COUNT")).status).toBe(201);

        await count(seeded, { ...fortyBoxes(995, 40), full_count: true });

        expect((await readLot(seeded)).row).toMatchObject({ accepted_qty: 995 });
    });
});

describe("a lot that has no open HOLD of this check (I2, BR13)", () => {
    test("400 for a check that is open, finished, or held only in the other check", async () => {
        const uncounted = await seedUncounted();
        await expectRefused(uncounted, [await bodyOf(uncounted, "COUNT"), await bodyOf(uncounted, "QUALITY")], STATE_INVALID);
        await count(uncounted, HELD_COUNT);
        await expectRefused(uncounted, [await bodyOf(uncounted, "QUALITY")], STATE_INVALID);
        await count(uncounted, { ...fortyBoxes(998), release_reason: "Diterima apa adanya" }, SYSTEM_ACTOR);
        await expectRefused(uncounted, [await bodyOf(uncounted, "COUNT")], STATE_INVALID);

        const quality = await seedHeldQuality();
        await expectRefused(quality, [await bodyOf(quality, "COUNT")], STATE_INVALID);
        await save(quality, { deviation_reason: "Diterima apa adanya" }, SYSTEM_ACTOR);
        await expectRefused(quality, [await bodyOf(quality, "QUALITY")], STATE_INVALID);
    });

    test("400 for a HOLD that was corrected", async () => {
        const seeded = await seedHeldQuality();
        await correctNewest(seeded);
        await expectRefused(seeded, [await bodyOf(seeded, "QUALITY")], STATE_INVALID);
    });
});

describe("the move is not offered (BR4, AC29, A3)", () => {
    test("AC29: a HOLD of the rest of a lot has no own sample, so it is refused", async () => {
        const seeded = await seedDirectLot(observer);
        const { view, row } = await readLot(seeded);
        await recordSplit(seeded.slug, splitBody(view, row, { good: 600, reject: 0 }), SYSTEM_ACTOR);
        await save(seeded, { result: "HOLD", defects: [], deviation_reason: "Cetakan pudar" });
        // The HOLD keeps the plan of the first sample (80), which is below the 400 that are left.
        expect((await checksOf(seeded)).decisions.at(-1)).toMatchObject({ result: "HOLD", defect_qty: null, sampling_plan: { sample_size: 80 } });
        await expectRefused(seeded, [await bodyOf(seeded, "QUALITY"), await bodyOf(seeded, "QUALITY", { reason: "Sortir saja" })], NOT_OFFERED);
    });

    test("a HOLD without a plan, and a HOLD whose sample covered the lot, are refused", async () => {
        const kg = await seedPlanIncoming([{ rm_unit: "KG", lots: [countedLot("100")] }]);
        await seedDirectLot(observer);
        const small = await seedPlanIncoming([pcsItem(countedLot("3"))], { coverage_rule: "COUNT", hold_balance: true });
        for (const seeded of [kg, small]) {
            await save(seeded, { result: "HOLD", ...issues(3), deviation_reason: "Tunggu supplier" });
            await expectRefused(seeded, [await bodyOf(seeded, "QUALITY")], NOT_OFFERED);
        }
    });

    test("AC29, A3: a KG lot of 501 boxes is refused; one of 500 boxes moves", async () => {
        const above = await seedHeldCount({ ...weighedBoxes(501, 24), outcome: "HOLD" }, 501, "KG");
        await expectRefused(above, [await bodyOf(above, "COUNT")], NOT_OFFERED);

        const limit = await seedHeldCount({ ...weighedBoxes(500, 24), outcome: "HOLD" }, 500, "KG");
        expect((await move(limit, "COUNT")).status).toBe(201);
    });

    test("a count that opened every box is refused", async () => {
        const threeBoxes: Entry = {
            box_lines: [{ box_content_qty: 25, box_count: 3, has_remainder_box: false }], opened_box_count: 3, findings: [{ line_position: 1, box_count: 1, content_qty: 23 }], outcome: "HOLD",
        };
        const seeded = await seedHeldCount(threeBoxes, 75);
        await expectRefused(seeded, [await bodyOf(seeded, "COUNT")], NOT_OFFERED);
    });
});

describe("the reason of the move (BR14)", () => {
    test("a destructive test at its Re needs a reason; with it the order stores the reason, and no second Goods Issue posts", async () => {
        const seeded = await seedHeldTest(DESTRUCTIVE_AT_RE);
        const before = await stateOf(seeded);
        expect(before.issues).toBe(1);
        await expectRefused(seeded, [await bodyOf(seeded, "QUALITY"), await bodyOf(seeded, "QUALITY", { reason: "   " })], REASON_REQUIRED);

        const answer = await move(seeded, "QUALITY", { reason: "  Uji bakar gagal, sortir tutup  " });

        expect(answer.status).toBe(201);
        expect(await ordersOf(seeded)).toMatchObject([{ at_check: false, reason: "Uji bakar gagal, sortir tutup" }]);
        expect(incomingOf(answer).items![0]!.lots[0]!.decisions[0]!.full_inspection).toMatchObject({ reason: "Uji bakar gagal, sortir tutup" });
        const after = await stateOf(seeded);
        expect([after.issues, after.movements, after.lots, after.decisions]).toEqual([before.issues, before.movements, before.lots, before.decisions]);
    });

    const NOT_REQUIRED: ReadonlyArray<[string, Partial<SpecialTestItem>]> = [
        ["a destructive test below its Re", { destructive: true }],
        ["a test at its Re that destroys nothing", { defects: [defectItem(1, "Tutup lepas", [2])] }],
    ];
    for (const [name, row] of NOT_REQUIRED) {
        test(`${name} needs no reason, and a sent reason is stored`, async () => {
            const seeded = await seedHeldTest(row);
            const answer = await move(seeded, "QUALITY", { reason: "  Supplier minta sortir  " });
            expect(answer.status).toBe(201);
            expect(await ordersOf(seeded)).toMatchObject([{ at_check: false, reason: "Supplier minta sortir" }]);
            expect(incomingOf(answer).items![0]!.lots[0]!.decisions[0]!).toMatchObject({ full_inspection: { reason: "Supplier minta sortir" } });
        });
    }

    test("a move without a reason passes when no rule asks for it, also for a test below its Re", async () => {
        const seeded = await seedHeldTest({ destructive: true });
        expect((await move(seeded, "QUALITY")).status).toBe(201);
    });

    test("a count move needs no reason, and a sent reason is stored", async () => {
        const seeded = await seedHeldCount();
        const answer = await move(seeded, "COUNT", { reason: "  Supplier minta hitung ulang  " });
        expect(answer.status).toBe(201);
        expect(await ordersOf(seeded)).toMatchObject([{ at_check: false, reason: "Supplier minta hitung ulang" }]);
        expect(incomingOf(answer).items![0]!.lots[0]!.counts[0]!).toMatchObject({ reason: null, full_inspection: { reason: "Supplier minta hitung ulang" } });
    });
});

describe("the request (H02, S06)", () => {
    test("422 for an unknown check, a hidden field, a NUL, a long reason, and a missing key; nothing changes", async () => {
        const seeded = await seedHeldQuality();
        const body = await bodyOf(seeded, "QUALITY");
        const { idempotency_key: _key, ...withoutKey } = body;
        const cases: Array<[Body, unknown[]]> = [
            [{ ...body, check: "SORT" }, [["check"]]],
            [{ ...body, at_check: true }, [[]]],
            [{ ...body, ba_number: "BA-QC-KUA-1" }, [[]]],
            [{ ...body, lot_slug: "lot\u0000" }, [["lot_slug"]]],
            [{ ...body, reason: "a\u0000b" }, [["reason"]]],
            [{ ...body, reason: "x".repeat(501) }, [["reason"]]],
            [withoutKey, [["idempotency_key"]]],
        ];
        for (const [invalid, paths] of cases) await expectRefused(seeded, [invalid], { status: 422, code: "VALIDATION_ERROR", paths });
    });

    test("413 for a body above 2 MiB, before the parse", async () => {
        const seeded = await seedHeldQuality();
        const before = await stateOf(seeded);
        const headers = { ...auth(await token(MOVE_KEYS)), "content-type": "application/json" };
        const res = await app.request(pathOf(seeded), { method: "POST", headers, body: "{".repeat(OVER_JSON_LIMIT) });
        expect(res.status).toBe(413);
        expect(await stateOf(seeded)).toEqual(before);
    });
});

test("BE-SEC-01: the correction of a moved HOLD with a line break, a tab, and a bell in its reason logs one line without them (S26, L139)", async () => {
    const seeded = await seedHeldQuality();
    expect((await move(seeded, "QUALITY")).status).toBe(201);
    const { view, row } = await readLot(seeded);
    const reason = "Salah input\nFORGED LINE\tx\u0007";
    const corrector = await token([PERMISSIONS.qc.incomingCorrect, ...LOCAL_PURCHASE_KEYS]);

    const res = await send(corrector, "POST", `${BASE}/${seeded.slug}/corrections`, {
        expected_version: view.version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION", source_event_slug: row.decisions[0]!.slug, reason,
    });

    expect(res.status).toBe(201);
    const logs = await prisma.loggingActivity.findMany({ where: { description: { startsWith: "Corrected QC Incoming", contains: seeded.slug } }, select: { description: true } });
    expect(logs).toHaveLength(1);
    expect(logs[0]!.description).toEndWith("(Salah inputFORGED LINEx)");
    // The stored reason stays as the user wrote it: only the log line changes.
    expect(await prisma.qCIncomingCorrection.findMany({ where: { incoming_id: seeded.id }, select: { reason: true } })).toEqual([{ reason }]);
});

describe("replay, versions, and races (S11, D14, T08, N17)", () => {
    for (const { check, seed } of HELD) {
        test(`${check}: a resend gets the first result with 200 and no second log; a new key gets 400, and old versions get 409 STALE_VERSION`, async () => {
            const seeded = await seed();
            const body = await bodyOf(seeded, check);
            const first = await post(seeded, body);
            expect(first.status).toBe(201);
            const before = await stateOf(seeded);

            const replay = await post(seeded, body);

            expect(replay.status).toBe(200);
            expect(replay.data).toEqual({ ...(first.data as object), replayed: true });
            expect(await stateOf(seeded)).toEqual(before);
            await expectRefused(seeded, [await bodyOf(seeded, check)], STATE_INVALID);
            const stale = { status: 409, code: "STALE_VERSION" };
            const fresh = await bodyOf(seeded, check);
            await expectRefused(seeded, [
                { ...body, idempotency_key: crypto.randomUUID() },
                { ...fresh, expected_version: body.expected_version },
                { ...fresh, expected_lot_version: body.expected_lot_version },
            ], stale);
        });

        test(`${check}: five parallel sends of one request move the lot once; the others replay the first result`, async () => {
            const seeded = await seed();
            const body = await bodyOf(seeded, check);
            const before = await stateOf(seeded);
            // Every request passes the first replay lookup before one of them commits, so the lookup under the locks decides.
            const holder = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${seeded.id}::uuid FOR UPDATE`; });
            const sends = Promise.all(Array.from({ length: 5 }, () => post(seeded, body)));
            await waitForLockWaiters(5);
            await holder.release();

            const answers = await sends;

            expect(answers.map((answer) => answer.status).sort()).toEqual([200, 200, 200, 200, 201]);
            const first = answers.find((answer) => answer.status === 201)!.data as object;
            for (const answer of answers) expect(answer.data).toEqual({ ...first, replayed: answer.status === 200 });
            expect(await stateOf(seeded)).toMatchObject({ orders: 1, events: before.events + 1, logs: before.logs + 1 });
        });
    }

    test("the same key with another check, reason, version, or lot gets 409 IDEMPOTENCY_CONFLICT", async () => {
        const seeded = await seedHeldQuality();
        const body = await bodyOf(seeded, "QUALITY");
        expect((await post(seeded, body)).status).toBe(201);
        const changes: Body[] = [
            { check: "COUNT" }, { reason: "Alasan lain" }, { expected_version: Number(body.expected_version) + 1 },
            { expected_lot_version: Number(body.expected_lot_version) + 1 }, { lot_slug: "lot-other" },
        ];
        await expectRefused(seeded, changes.map((change) => ({ ...body, ...change })), { status: 409, code: "IDEMPOTENCY_CONFLICT" });

        const other = await seedHeldCount();
        await expectRefused(other, [body], { status: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("the same key of another account is a new request, so its old versions get 409 STALE_VERSION", async () => {
        const seeded = await seedHeldQuality();
        const body = await bodyOf(seeded, "QUALITY");
        expect((await post(seeded, body)).status).toBe(201);
        const other = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "staff", perms: MOVE_KEYS, is_system: false, email: "superadmin@test.local" });
        await expectRefused(seeded, [body], { status: 409, code: "STALE_VERSION" }, other);
    });

    test("a resend after the account lost the category read key or the release key gets 403, not the stored result", async () => {
        const seeded = await seedHeldQuality();
        const body = await bodyOf(seeded, "QUALITY");
        expect((await post(seeded, body)).status).toBe(201);
        for (const keys of [[PERMISSIONS.qc.incomingRelease], [PERMISSIONS.qc.categoryLocalRead]]) await expectRefused(seeded, [body], FORBIDDEN, await token(keys));
    });

    const rivals: ReadonlyArray<{ name: string; check: QCFullInspectionCheckDTO; seed: () => Promise<{ seeded: Seeded; rival: () => Promise<unknown> }> }> = [
        {
            name: "a Cek lagi of the quality check", check: "QUALITY", seed: async () => {
                const seeded = await seedHeldQuality();
                const request = await requestOf(seeded, { ...(await newSample(seeded, issues(2))), ...NEW_SAMPLE });
                return { seeded, rival: () => sendAs(seeded, request, STAFF) };
            },
        },
        {
            name: "a new count", check: "COUNT", seed: async () => {
                const seeded = await seedHeldCount();
                const request = await countRequest(seeded, { ...fortyBoxes(997), outcome: "RECHECK" });
                return { seeded, rival: () => incomingService.recordCounts(seeded.slug, request, COUNTER) };
            },
        },
    ];
    for (const { name, check, seed } of rivals) {
        test(`the move first: ${name} gets STALE_VERSION, and the lot waits for its result`, async () => {
            const { seeded, rival } = await seed();
            const body = await bodyOf(seeded, check);
            const { decisions, counts } = await checksOf(seeded);

            expect(await inOrder(seeded, () => moveOrThrow(seeded, body), rival)).toEqual(["saved", "STALE_VERSION"]);

            expect(await ordersOf(seeded)).toHaveLength(1);
            expect(await checksOf(seeded)).toEqual({ decisions, counts });
        });

        test(`${name} first: the move gets STALE_VERSION, and no order is stored`, async () => {
            const { seeded, rival } = await seed();
            const body = await bodyOf(seeded, check);

            expect(await inOrder(seeded, rival, () => moveOrThrow(seeded, body))).toEqual(["saved", "STALE_VERSION"]);

            expect(await ordersOf(seeded)).toEqual([]);
        });
    }
});
