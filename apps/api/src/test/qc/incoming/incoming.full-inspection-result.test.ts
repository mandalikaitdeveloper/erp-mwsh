import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { createHash } from "node:crypto";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as qcShared from "../../../modules/application/qc/internal/qc.shared.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { countBody, countItem } from "./incoming.count-body.fixture.js";
import { sendDecision, type CheckRow } from "./incoming.decision-body.fixture.js";
import { decisionsOf, finalRequestOf, finish, requestOf } from "./incoming.decision-lot.fixture.js";
import { jakartaDate, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    correctionOf, correctNewest, CORRECTOR, FORBIDDEN, invalidAt, issues, KEPALA_QC, lotRowOf, newestOf, newSample, ordersOf, PLAIN_HOLD, refusalOf, REJECT_LOT, save,
    savedStateOf, saveSortWithTest, seedDirectLot, seedDirectSpecialLot, seedOlderLots, sendAs, SORT, sortResult, STAFF, STAFF_KEYS, STALE, STATE_INVALID,
} from "./incoming.full-inspection.fixture.js";
import { BASE, token } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, countedLot, decisionStateOf, pcsItem, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// T9 of docs/plans/2026-12-22-qc-full-inspection-main.md: the result of "Sortir 100%", its correction, and the count correction after it
// (docs/modules/qc/full-inspection/README.md BR5–BR10, A1, A6; api.md → Cases while a HOLD is open; plan N3, N6, N17, N18).
// The Goods Issue guard (A5) is in issue.service.test.ts, and the races are in incoming.full-inspection.race.test.ts.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(cleanupPlanIncoming);
afterEach(cleanupPlanIncoming);

const seedLot = (lots = 1): Promise<SeededPlanIncoming> => seedDirectLot(observer, lots);
/** The lot of AC1: 9 issues with "Sortir 100%", so 991 are left to sort. */
const seedSort = async (): Promise<SeededPlanIncoming> => {
    const seeded = await seedLot();
    await save(seeded, SORT, STAFF);
    return seeded;
};
/** An uncounted lot of 1.000 of an older Incoming. The published standard comes with the first lot. */
const seedUncounted = async (): Promise<SeededPlanIncoming> => {
    await seedLot();
    return seedOlderLots({ received: "1000" });
};
const DOWNSTREAM = { statusCode: 400, code: "QC_DOWNSTREAM_EXISTS" };
const messageOf = async (call: Promise<unknown>): Promise<string> => {
    const error = await call.then(() => null, (reason: unknown) => reason);
    return (error as { details: Array<{ message: string }> }).details[0]!.message;
};
const count = async (seeded: SeededPlanIncoming, qty: number) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return incomingService.recordCounts(seeded.slug, countBody(view, [countItem(view.items![0]!.lots[0]!, { actual_qty: qty, unit: "PCS" })]), SYSTEM_ACTOR);
};
/** Corrects the newest active count of the lot, with a new count when `qty` is given. */
const correctCount = async (seeded: SeededPlanIncoming, qty?: number) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    const lot = view.items![0]!.lots[0]!;
    const source = lot.counts.filter((row) => !row.reversed).at(-1)!;
    return incomingService.correct(seeded.slug, {
        expected_version: view.version, expected_po_version: view.po.version, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT", source_event_slug: source.slug,
        reason: "Salah hitung", ...(qty !== undefined && { count_items: [countItem(lot, { actual_qty: qty, unit: "PCS" })] }),
    }, SYSTEM_ACTOR);
};
/** GOOD and REJECT of the final decision row. */
const finalOf = async (seeded: SeededPlanIncoming) => {
    await finish(seeded, await finalRequestOf(seeded));
    const { result, good_qty, reject_qty } = await newestOf(seeded);
    return [result, Number(good_qty), Number(reject_qty)];
};

describe("the result of Sortir 100% (BR5, BR6, BR7)", () => {
    test("AC7, AC14: staff save 991 checked with 91 issues; no stock moves; the final decision posts 900 and 100", async () => {
        const seeded = await seedSort();
        const hold = await newestOf(seeded);
        const before = await decisionStateOf(seeded);

        const { incoming } = await save(seeded, sortResult(991, 91), STAFF);

        const result = await newestOf(seeded);
        expect(result).toMatchObject({ result: "RELEASED", sample_decision_id: hold.id, defect_qty: null, deviation_reason: null, recheck_reason: null, ba_number: null, posting_group_id: null });
        expect([Number(result.checked_qty), result.defects.map((line) => [line.source, Number(line.defect_qty)])]).toEqual([991, [["SORTING", 91]]]);
        const after = await decisionStateOf(seeded);
        expect([after.movements, after.balances]).toEqual([before.movements, before.balances]);
        const row = await lotRowOf(seeded);
        expect(row).toMatchObject({ hold_qty: 1000, good_qty: 0, reject_qty: 0, quality_status: null });
        for (const lot of [row, incoming.items![0]!.lots[0]!]) expect(lot.decisions.at(-1)).toMatchObject({ result: "RELEASED", checked_qty: 991, full_inspection: null });
        const event = await prisma.qCAuditEvent.findFirstOrThrow({ where: { source_id: result.id } });
        expect(event.payload).toMatchObject({ checked_qty: "991.00" });

        expect(await finalOf(seeded)).toEqual(["DECIDED", 900, 100]);
        const reject = await prisma.rMStock.findMany({ where: { rm_id: seeded.rm_ids[0]!, stock_condition: "REJECT" } });
        expect(reject.map((balance) => Number(balance.qty))).toEqual([100]);
        expect(await lotRowOf(seeded)).toMatchObject({ hold_qty: 0, reject_qty: 100 });
    });

    test("AC8, AB2: 990 checked is refused at checked_qty with the rest 991; so are 992 and 1.000; nothing is stored", async () => {
        const seeded = await seedSort();
        const before = await savedStateOf(seeded);
        for (const checked of [990, 992, 1000]) {
            expect(await refusalOf(save(seeded, sortResult(checked, 91), STAFF))).toEqual(invalidAt("checked_qty"));
            expect(await messageOf(save(seeded, sortResult(checked, 91), STAFF))).toBe("Jumlah diperiksa harus 991");
        }
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AC9: 992 issues are refused; 0 issues give GOOD 991 and REJECT 9", async () => {
        const seeded = await seedSort();
        const before = await savedStateOf(seeded);
        expect(await refusalOf(save(seeded, sortResult(991, 992), STAFF))).toEqual(invalidAt("total_reject_qty"));
        expect(await savedStateOf(seeded)).toEqual(before);

        await save(seeded, sortResult(991), STAFF);
        expect(await finalOf(seeded)).toEqual(["DECIDED", 991, 9]);
    });

    test("AC22: 20 issues of 80, then 980 checked with 150, give GOOD 830 and REJECT 170", async () => {
        const seeded = await seedLot();
        await save(seeded, { ...SORT, ...issues(20) }, STAFF);
        await save(seeded, sortResult(980, 150), STAFF);
        expect(await finalOf(seeded)).toEqual(["DECIDED", 830, 170]);
    });

    test("special-test AC55: after a special-test line of 1 and 3 visual issues the rest is 996; its result posts nothing, and the final decision gives 996 and 4", async () => {
        const seeded = await seedDirectSpecialLot(observer);
        await saveSortWithTest(seeded);
        const before = await savedStateOf(seeded);
        expect(await refusalOf(save(seeded, sortResult(997), STAFF))).toEqual(invalidAt("checked_qty"));
        expect(await savedStateOf(seeded)).toEqual(before);

        await save(seeded, sortResult(996), STAFF);

        const after = await savedStateOf(seeded);
        expect([after.movements, after.balances, after.issues]).toEqual([before.movements, before.balances, before.issues]);
        expect(await finalOf(seeded)).toEqual(["DECIDED", 996, 4]);
    });

    test("the route answers 201 for staff, and 422 at checked_qty with the rest", async () => {
        const seeded = await seedSort();
        const path = `${BASE}/${seeded.slug}/decisions`;
        const staff = await token(STAFF_KEYS);
        const wrong = await sendDecision(staff, path, await requestOf(seeded, sortResult(990, 91)));
        expect([wrong.status, await wrong.json()]).toMatchObject([422, { code: "VALIDATION_ERROR", details: [{ path: ["decision_items", 0, "checked_qty"] }] }]);

        const saved = await sendDecision(staff, path, await requestOf(seeded, sortResult(991, 91)));
        expect(saved.status).toBe(201);
        const answer = ResponseQCIncomingSchema.parse(((await saved.json()) as { data: unknown }).data);
        expect(answer.items![0]!.lots[0]!.decisions.at(-1)).toMatchObject({ checked_qty: 991, result: "RELEASED" });
    });
});

describe("the order of the two checks (A1, A6)", () => {
    test("a result before the count is refused with 400; after a count of 1.000 it is saved", async () => {
        const seeded = await seedUncounted();
        await save(seeded, SORT, STAFF);
        const before = await savedStateOf(seeded);
        expect(await refusalOf(save(seeded, sortResult(991, 91), STAFF))).toMatchObject(STATE_INVALID);
        // The step of the lot answers before the value.
        expect(await refusalOf(save(seeded, sortResult(5), STAFF))).toMatchObject(STATE_INVALID);
        expect(await savedStateOf(seeded)).toEqual(before);

        await count(seeded, 1000);
        await save(seeded, sortResult(991, 91), STAFF);
        expect(Number((await newestOf(seeded)).checked_qty)).toBe(991);
    });

    test("AC30: a count of 9 leaves nothing to sort, so a result is refused with 400; Kepala QC decides without a result", async () => {
        const seeded = await seedUncounted();
        await save(seeded, SORT, STAFF);
        await count(seeded, 9);
        const before = await savedStateOf(seeded);
        for (const entry of [sortResult(9), sortResult(991), sortResult(1, 1)]) {
            for (const actor of [STAFF, KEPALA_QC]) expect(await refusalOf(save(seeded, entry, actor))).toMatchObject(STATE_INVALID);
        }
        expect(await savedStateOf(seeded)).toEqual(before);

        await save(seeded, { deviation_reason: "Tidak ada sisa untuk disortir" }, KEPALA_QC);
        expect(await newestOf(seeded)).toMatchObject({ result: "RELEASED", checked_qty: null });
        expect(await finalOf(seeded)).toEqual(["DECIDED", 0, 9]);
    });

    test("AC28: a count correction after the result is refused, with and without a new count; after the correction of the result it is saved", async () => {
        const seeded = await seedUncounted();
        await save(seeded, SORT, STAFF);
        await count(seeded, 1000);
        await save(seeded, sortResult(991, 91), STAFF);
        const before = await savedStateOf(seeded);
        for (const qty of [undefined, 998]) expect(await refusalOf(correctCount(seeded, qty))).toMatchObject(DOWNSTREAM);
        expect(await savedStateOf(seeded)).toEqual(before);

        await correctNewest(seeded);
        await correctCount(seeded, 998);
        // The rest follows the new count: 998 − 9.
        expect(await refusalOf(save(seeded, sortResult(991, 91), STAFF))).toEqual(invalidAt("checked_qty"));
        await save(seeded, sortResult(989, 91), STAFF);
    });

    test("a Release without a result does not block the count correction", async () => {
        const seeded = await seedUncounted();
        await save(seeded, SORT, STAFF);
        await count(seeded, 1000);
        await save(seeded, { deviation_reason: "Diterima apa adanya" }, KEPALA_QC);
        await correctCount(seeded, 998);
        expect(await lotRowOf(seeded)).toMatchObject({ hold_qty: 998 });
    });
});

describe("the correction of a result (BR17, S13)", () => {
    test("AC27: a corrector reverses the result; the lot waits again with the same BA and order, and a new result is saved", async () => {
        const seeded = await seedSort();
        const hold = await newestOf(seeded);
        await save(seeded, sortResult(991, 91), STAFF);

        await correctNewest(seeded);

        const row = await lotRowOf(seeded);
        expect(row).toMatchObject({ quality_status: "HOLD", hold_qty: 1000 });
        expect(row.decisions).toMatchObject([
            { slug: hold.slug, result: "HOLD", reversed: false, ba_number: hold.ba_number, full_inspection: { at_check: true } },
            { result: "RELEASED", reversed: true, checked_qty: 991 },
        ]);
        expect(await ordersOf(seeded.lot_ids[0]!)).toHaveLength(1);
        // The order counts again: a new sample is refused, and a result is open for staff.
        expect(await refusalOf(save(seeded, { ...(await newSample(seeded, issues(2))), recheck_reason: "Diganti supplier" }, STAFF))).toMatchObject(STATE_INVALID);
        await save(seeded, sortResult(991, 90), STAFF);
        expect(await finalOf(seeded)).toEqual(["DECIDED", 901, 99]);
    });

    test("AB7: a correction needs qc:incoming:correct; with it the reason and the BA stay in the history", async () => {
        const seeded = await seedSort();
        const hold = await newestOf(seeded);
        await save(seeded, sortResult(991, 91), STAFF);
        const result = await newestOf(seeded);
        const before = await savedStateOf(seeded);
        for (const actor of [STAFF, KEPALA_QC]) expect(await refusalOf(correctNewest(seeded, actor))).toMatchObject(FORBIDDEN);
        expect(await savedStateOf(seeded)).toEqual(before);

        await correctNewest(seeded);

        expect(await prisma.qCIncomingCorrection.findFirstOrThrow({ where: { decision_id: result.id } })).toMatchObject({ reason: "Salah input", created_by: CORRECTOR.email, posting_group_id: null });
        const rows = await decisionsOf(seeded.lot_ids[0]!);
        expect(rows.map((row) => [row.slug, row.ba_number, row.checked_qty && Number(row.checked_qty)])).toEqual([[hold.slug, hold.ba_number, null], [result.slug, null, 991]]);
    });

    test("the final decision goes first, then the result, then the HOLD", async () => {
        const seeded = await seedSort();
        const hold = await newestOf(seeded);
        await save(seeded, sortResult(991, 91), STAFF);
        const result = await newestOf(seeded);
        // Tolak seluruh lot is no answer for a lot that waits for its final decision.
        expect(await refusalOf(save(seeded, REJECT_LOT, KEPALA_QC))).toMatchObject(STATE_INVALID);
        // Without a destination the final decision makes no Penyerahan, so only the order of the checks refuses a correction.
        await prisma.qCLot.update({ where: { id: seeded.lot_ids[0]! }, data: { destination_warehouse_id: null } });
        await finish(seeded, await finalRequestOf(seeded));
        const final = await newestOf(seeded);
        const correct = async (slug: string) => incomingService.correct(seeded.slug, await correctionOf(seeded, slug), CORRECTOR);
        for (const slug of [hold.slug, result.slug]) expect(await refusalOf(correct(slug))).toMatchObject(DOWNSTREAM);
        for (const slug of [final.slug, result.slug, hold.slug]) await correct(slug);
        expect(await lotRowOf(seeded)).toMatchObject({ quality_status: null, hold_qty: 1000, good_qty: 0, reject_qty: 0 });
    });

    test("AC33: after the newer HOLD with the order is reversed, the plain Hold is open again and takes no result", async () => {
        const seeded = await seedLot();
        await save(seeded, PLAIN_HOLD, STAFF);
        const plain = await newestOf(seeded);
        await save(seeded, { ...(await newSample(seeded, SORT)), recheck_reason: "Diganti supplier" }, STAFF);

        await correctNewest(seeded);

        const row = await lotRowOf(seeded);
        expect(row.quality_status).toBe("HOLD");
        expect(row.decisions.filter((decision) => !decision.reversed)).toMatchObject([{ slug: plain.slug, full_inspection: null }]);
        expect(await refusalOf(save(seeded, sortResult(991), STAFF))).toMatchObject(FORBIDDEN);
        expect(await refusalOf(save(seeded, sortResult(991), KEPALA_QC))).toMatchObject(STATE_INVALID);
        await save(seeded, { ...(await newSample(seeded, issues(2))), recheck_reason: "Diganti supplier" }, STAFF);
    });

    test.each([["an order", SORT], ["no order", PLAIN_HOLD]] as Array<[string, CheckRow]>)(
        "AC34: a HOLD with %s, a Release without a result, and a count of 0: the correction of the Release is refused; after a count of 998 it is saved",
        async (_label, entry) => {
            const seeded = await seedUncounted();
            await save(seeded, entry, STAFF);
            await save(seeded, { deviation_reason: "Diterima apa adanya" }, KEPALA_QC);
            const release = await newestOf(seeded);
            await count(seeded, 0);
            const before = await savedStateOf(seeded);
            const correct = async () => incomingService.correct(seeded.slug, await correctionOf(seeded, release.slug), CORRECTOR);
            expect(await refusalOf(correct())).toMatchObject(STATE_INVALID);
            expect(await savedStateOf(seeded)).toEqual(before);

            await correctCount(seeded, 998);
            await correct();
            expect(await lotRowOf(seeded)).toMatchObject({ quality_status: "HOLD", hold_qty: 998 });
        },
    );
});

describe("who can save what (api.md → Cases while a HOLD is open, N18)", () => {
    /** A counted lot of 1.000 PCS that goes to an FG warehouse, held by `entry` of staff. */
    const seedFg = async (entry: CheckRow) => {
        await seedLot();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))], { coverage_rule: "COUNT", hold_balance: true });
        await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { destination_kind: "FG" } });
        await save(seeded, entry, STAFF);
        return { seeded, before: await savedStateOf(seeded) };
    };

    test("AB6: a result on a plain Hold is 403 for staff", async () => {
        const seeded = await seedLot();
        await save(seeded, PLAIN_HOLD, STAFF);
        const before = await savedStateOf(seeded);
        expect(await refusalOf(save(seeded, sortResult(991, 91), STAFF))).toMatchObject(FORBIDDEN);
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AB6: the open HOLD answers before the whole units of a lot for an FG warehouse: a result of 991.5 is 403 for staff and 400 for Kepala QC", async () => {
        const { seeded, before } = await seedFg(PLAIN_HOLD);
        const fraction = sortResult(991.5);
        expect(await refusalOf(save(seeded, fraction, STAFF))).toMatchObject(FORBIDDEN);
        expect(await refusalOf(save(seeded, fraction, KEPALA_QC))).toMatchObject(STATE_INVALID);
        // The Release without a result: the key goes before the fraction of its issue.
        const release: CheckRow = { ...issues(1.5), deviation_reason: "Diterima apa adanya" };
        expect(await refusalOf(save(seeded, release, STAFF))).toMatchObject(FORBIDDEN);
        expect(await refusalOf(save(seeded, release, KEPALA_QC))).toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE" });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("a result of 991.5 of a lot for an FG warehouse that waits is refused at checked_qty with QC_FG_QTY_NOT_WHOLE", async () => {
        const { seeded, before } = await seedFg(SORT);
        expect(await refusalOf(save(seeded, sortResult(991.5), STAFF))).toEqual({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE", paths: [["decision_items", 0, "checked_qty"]] });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AC13, AB10: while the lot waits, a new sample is refused with 400, and a result with a new sample with 422", async () => {
        const seeded = await seedSort();
        const before = await savedStateOf(seeded);
        const check = { ...(await newSample(seeded, issues(2))), recheck_reason: "Diganti supplier" };
        expect(await refusalOf(save(seeded, check, KEPALA_QC))).toMatchObject(STATE_INVALID);
        const res = await sendDecision(await token(STAFF_KEYS), `${BASE}/${seeded.slug}/decisions`, await requestOf(seeded, await newSample(seeded, sortResult(991, 91))));
        expect([res.status, await res.json()]).toMatchObject([422, { details: [{ path: ["decision_items", 0, "checked_qty"] }] }]);
        // A caller that skips the parse gets the refusal of the new sample.
        expect(await refusalOf(save(seeded, await newSample(seeded, sortResult(991, 91)), KEPALA_QC))).toMatchObject(STATE_INVALID);
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AB4: without the PO category key each choice, the result, and the correction are 403; a lot of another Incoming is 404; no row changes", async () => {
        const seeded = await seedSort();
        const other = await seedOlderLots();
        const before = [await savedStateOf(seeded), await savedStateOf(other)];
        const outsider = staffActor([PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.incomingRelease, PERMISSIONS.qc.incomingCorrect]);
        for (const entry of [sortResult(991, 91), { deviation_reason: "x" }, REJECT_LOT]) expect(await refusalOf(save(seeded, entry, outsider))).toMatchObject(FORBIDDEN);
        for (const entry of [SORT, PLAIN_HOLD]) expect(await refusalOf(save(other, entry, outsider))).toMatchObject(FORBIDDEN);
        expect(await refusalOf(correctNewest(seeded, outsider))).toMatchObject(FORBIDDEN);

        const request = await requestOf(seeded, sortResult(991, 91));
        const foreign = { ...request, decision_items: [{ ...request.decision_items[0]!, lot_slug: other.lot_slugs[0]! }] } satisfies DecideIncomingInput;
        expect(await refusalOf(sendAs(seeded, foreign, STAFF))).toMatchObject({ statusCode: 404, code: "QC_DOCUMENT_NOT_FOUND" });
        const hold = await newestOf(seeded);
        expect(await refusalOf(incomingService.correct(other.slug, await correctionOf(other, hold.slug), CORRECTOR))).toMatchObject({ statusCode: 404, code: "QC_DOCUMENT_NOT_FOUND" });
        expect([await savedStateOf(seeded), await savedStateOf(other)]).toEqual(before);
    });
});

describe("replay and request hash of a result and of a correction (S11, N17)", () => {
    const CONFLICT = { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" };

    test("AB3: the same result again replays the first answer; another user with the old versions gets 409 STALE_VERSION", async () => {
        const seeded = await seedSort();
        const request = await requestOf(seeded, sortResult(991, 91));
        const first = await sendAs(seeded, request, STAFF);
        const before = await savedStateOf(seeded);
        expect(await sendAs(seeded, request, STAFF)).toEqual({ incoming: first.incoming, replayed: true });
        // The same key of another account is a new request.
        expect(await refusalOf(sendAs(seeded, request, SYSTEM_ACTOR))).toMatchObject(STALE);
        const [item] = request.decision_items;
        expect(await refusalOf(sendAs(seeded, { ...request, decision_items: [{ ...item!, checked_qty: 990 }] }, STAFF))).toMatchObject(CONFLICT);
        const { checked_qty: _checked, ...without } = item!;
        expect(await refusalOf(sendAs(seeded, { ...request, decision_items: [without] }, STAFF))).toMatchObject(CONFLICT);
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    /** The first answer of the version before this change: none of the new fields. */
    const olderAnswer = async (seeded: SeededPlanIncoming) => {
        const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
        return qcShared.toQcResultJson({
            ...view,
            items: view.items!.map((item) => ({
                ...item,
                lots: item.lots.map((lot) => ({ ...lot, decisions: lot.decisions.map(({ full_inspection: _order, checked_qty: _checked, recheck_reason: _reason, ...decision }) => decision) })),
            })),
        });
    };
    const author = { created_by: SYSTEM_ACTOR.email, created_by_id: SYSTEM_ACTOR.id };
    const bump = async (seeded: SeededPlanIncoming) => {
        await prisma.qCLot.update({ where: { id: seeded.lot_ids[0]! }, data: { version: { increment: 1 } } });
        await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { version: { increment: 1 } } });
    };

    test("a Release after a HOLD from before this change replays its first answer and stores nothing", async () => {
        const seeded = await seedLot();
        await save(seeded, PLAIN_HOLD);
        const hold = await newestOf(seeded);
        const older = await requestOf(seeded, { deviation_reason: "Sudah disortir", ...issues(4) });
        const release = await prisma.qCDecision.create({
            data: {
                slug: `qcd-${crypto.randomUUID()}`, incoming_id: seeded.id, lot_id: seeded.lot_ids[0]!, result: "RELEASED", good_qty: 0, reject_qty: 0, sample_decision_id: hold.id,
                deviation_reason: "Sudah disortir", occurred_on: new Date(jakartaDate()), created_at: new Date(hold.created_at.getTime() + 1), ...author,
                defects: { create: { position: 1, source: "SORTING", defect_qty: 4, reason: "Tutup bocor" } },
            },
        });
        await bump(seeded);
        const answer = await olderAnswer(seeded);
        const [photo] = older.photos!;
        await prisma.qCAuditEvent.create({
            data: {
                slug: `qca-${crypto.randomUUID()}`, event_type: "INCOMING_DECIDED", incoming_id: seeded.id, lot_id: seeded.lot_ids[0]!, source_type: "QC_DECISION", source_id: release.id,
                actor_id: SYSTEM_ACTOR.id, actor_email: SYSTEM_ACTOR.email, idempotency_scope: `QC_INCOMING_DECIDE:${SYSTEM_ACTOR.id}`, idempotency_key: older.idempotency_key,
                // The literal request of the older version.
                request_hash: qcShared.qcRequestHash({
                    slug: seeded.slug, expected_version: older.expected_version,
                    item: {
                        lot_slug: seeded.lot_slugs[0]!, expected_lot_version: older.decision_items[0]!.expected_lot_version, result: "RELEASED", total_reject_qty: 4,
                        deviation_reason: "Sudah disortir", defects: [{ defect_qty: 4, reason: "Tutup bocor", photos: [{ file_position: 1 }] }],
                    },
                    photos: [{ name: photo!.name, mime: "image/jpeg", size: photo!.size, sha256: createHash("sha256").update(Buffer.from(await photo!.arrayBuffer())).digest("hex") }],
                }),
                payload: { good_qty: "0.00", reject_qty: "0.00", result: answer },
            },
        });
        const before = await savedStateOf(seeded);

        expect(await sendAs(seeded, older, SYSTEM_ACTOR)).toEqual({ incoming: ResponseQCIncomingSchema.parse(answer), replayed: true });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("a correction from before this change replays its first answer without a second correction", async () => {
        const seeded = await seedLot();
        await save(seeded, PLAIN_HOLD);
        const hold = await newestOf(seeded);
        const older = await correctionOf(seeded, hold.slug);
        const correction = await prisma.$transaction(async (tx) => {
            const row = await tx.qCIncomingCorrection.create({
                data: { slug: `qcx-${crypto.randomUUID()}`, incoming_id: seeded.id, kind: "DECISION", decision_id: hold.id, reason: older.reason, occurred_on: new Date(jakartaDate()), ...author },
            });
            await tx.qCLot.update({ where: { id: seeded.lot_ids[0]! }, data: { quality_status: null } });
            return row;
        });
        await bump(seeded);
        const answer = await olderAnswer(seeded);
        await prisma.qCAuditEvent.create({
            data: {
                slug: `qca-${crypto.randomUUID()}`, event_type: "INCOMING_CORRECTED", incoming_id: seeded.id, lot_id: seeded.lot_ids[0]!, source_type: "QC_INCOMING_CORRECTION",
                source_id: correction.id, actor_id: SYSTEM_ACTOR.id, actor_email: SYSTEM_ACTOR.email, idempotency_scope: `QC_INCOMING_CORRECT:${SYSTEM_ACTOR.id}`,
                idempotency_key: older.idempotency_key,
                request_hash: qcShared.qcRequestHash({
                    slug: seeded.slug, expected_version: older.expected_version, expected_po_version: undefined, correction_kind: "DECISION", source_event_slug: hold.slug, reason: "Salah input",
                }),
                payload: { kind: "DECISION", source_event_slug: hold.slug, result: answer },
            },
        });
        const before = await savedStateOf(seeded);

        expect(await incomingService.correct(seeded.slug, older, SYSTEM_ACTOR)).toEqual({ incoming: ResponseQCIncomingSchema.parse(answer), replayed: true });
        expect(await savedStateOf(seeded)).toEqual(before);
    });
});
