import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { createHash } from "node:crypto";
import { startDecisionQuantities } from "@erp/shared/qc/incoming/decision-calculation";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { loadDecisionHistory, toDecisionLot } from "../../../modules/application/qc/incoming/internal/incoming-decision-rules.shared.js";
import * as qcShared from "../../../modules/application/qc/internal/qc.shared.js";
import { statementsOf } from "../../fixtures/statements.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { defectItem, sendDecision, type CheckRow } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, decisionsOf, requestOf } from "./incoming.decision-lot.fixture.js";
import { jakartaDate, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    DESTRUCTIVE_AT_RE, FORBIDDEN, invalidAt, issues, KEPALA_QC, lotRowOf, newestOf, newSample, ordersOf, PLAIN_HOLD, refusalOf, REJECT_LOT, save, savedStateOf,
    seedDirectLot, seedDirectSpecialLot, seedOlderLots, sendAs, SORT, STAFF, STAFF_KEYS, STATE_INVALID, withTest,
} from "./incoming.full-inspection.fixture.js";
import { BASE, token } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, countedLot, decisionStateOf, pcsItem, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// T9 of docs/plans/2026-12-22-qc-full-inspection-main.md: the choice "Sortir 100%" of Cek Kualitas and the reasons of a new sample
// (docs/modules/qc/full-inspection/README.md BR1–BR4, BR10, BR14–BR17; api.md → Cases while a HOLD is open; plan N2, N5, N13, N17, N18).
// The lot has 1.000 pcs: the visual sample is 80, Ac 7 / Re 8. The Default Uji Khusus is 13, Ac 0 / Re 1.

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
const seedSpecialLot = (lots = 1): Promise<SeededPlanIncoming> => seedDirectSpecialLot(observer, lots);
const NOT_OFFERED = { statusCode: 422, code: "QC_FULL_INSPECTION_NOT_OFFERED", paths: [["decision_items", 0, "full_inspection"]] };

describe("the choice Sortir 100% (BR1, BR2, BR3)", () => {
    test("AC1: 9 issues by staff store the HOLD with its BA number and its order; 1.000 stays HOLD and no stock moves", async () => {
        const seeded = await seedLot();
        const before = await decisionStateOf(seeded);

        const { incoming } = await save(seeded, SORT, STAFF);

        const hold = await newestOf(seeded);
        expect(hold).toMatchObject({ result: "HOLD", recommendation: "HOLD", deviation_reason: null, posting_group_id: null, checked_qty: null, recheck_reason: null });
        expect(hold.ba_number).toMatch(/^BA-QC-KUA-\d{2}-\d{2}-\d{2}-\d{3,}$/);
        expect(Number(hold.held_qty)).toBe(1000);
        const orders = await ordersOf(seeded.lot_ids[0]!);
        expect(orders).toMatchObject([{ decision_id: hold.id, count_id: null, at_check: true, reason: null, created_by: STAFF.email, created_by_id: STAFF.id }]);
        const after = await decisionStateOf(seeded);
        expect([after.movements, after.balances]).toEqual([before.movements, before.balances]);
        // The write answer and the detail show the order.
        const shown = { at_check: true, reason: null, created_by: STAFF.email, created_at: orders[0]!.created_at };
        const answered = incoming.items!.flatMap((item) => item.lots).find((lot) => lot.slug === seeded.lot_slugs[0])!;
        const row = await lotRowOf(seeded);
        expect(row).toMatchObject({ quality_status: "HOLD", hold_qty: 1000, good_qty: 0, reject_qty: 0 });
        for (const decision of [answered.decisions.at(-1)!, row.decisions.at(-1)!]) {
            expect([decision.full_inspection, decision.checked_qty, decision.recheck_reason]).toEqual([shown, null, null]);
        }
    });

    test("a plain Hold has no order", async () => {
        const seeded = await seedLot();
        await save(seeded, PLAIN_HOLD, STAFF);
        expect(await ordersOf(seeded.lot_ids[0]!)).toEqual([]);
        expect((await lotRowOf(seeded)).decisions.at(-1)!.full_inspection).toBeNull();
    });

    test("AC3: an issue line without a photo is refused at that line; nothing is stored", async () => {
        const seeded = await seedLot();
        const before = await savedStateOf(seeded);
        expect(await refusalOf(save(seeded, { ...SORT, defects: [defectItem(5, "Tutup bocor", [1]), defectItem(4, "Penyok", [])] }, STAFF)))
            .toEqual({ statusCode: 422, code: "QC_HOLD_PHOTO_REQUIRED", paths: [["decision_items", 0, "defects", 1, "photos"]] });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AC4: 3 issues need a reason, as a Hold below Re does", async () => {
        const seeded = await seedLot();
        const before = await savedStateOf(seeded);
        expect(await refusalOf(save(seeded, { ...SORT, ...issues(3) }, STAFF))).toEqual(invalidAt("deviation_reason"));
        expect(await savedStateOf(seeded)).toEqual(before);

        await save(seeded, { ...SORT, ...issues(3), deviation_reason: "Pelanggan utama" }, STAFF);
        expect(await newestOf(seeded)).toMatchObject({ result: "HOLD", recommendation: "ACCEPT", deviation_reason: "Pelanggan utama" });
        expect(await ordersOf(seeded.lot_ids[0]!)).toHaveLength(1);
    });
});

describe("Sortir 100% with a destructive test (BR14)", () => {
    test("AC17: a destructive test at its Re needs a reason, also when the visual test recommends HOLD; a plain Hold needs none", async () => {
        const seeded = await seedSpecialLot(2);
        const before = await savedStateOf(seeded);
        expect(await refusalOf(save(seeded, await withTest(seeded, SORT, DESTRUCTIVE_AT_RE), STAFF))).toEqual(invalidAt("deviation_reason"));
        expect(await savedStateOf(seeded)).toEqual(before);

        await save(seeded, await withTest(seeded, PLAIN_HOLD, DESTRUCTIVE_AT_RE, 1), STAFF, 1);
        expect(await newestOf(seeded, 1)).toMatchObject({ result: "HOLD", deviation_reason: null });
        // A test that destroys nothing asks for no reason: the sort can check its characteristic.
        await save(seeded, await withTest(seeded, SORT, { ...DESTRUCTIVE_AT_RE, destructive: false }), STAFF);
        expect(await newestOf(seeded)).toMatchObject({ result: "HOLD", deviation_reason: null });
    });

    test("AC24: 3 visual issues and 1 in a destructive test of 13 with a reason post one Goods Issue of 13, hold 987, and leave 984 to sort", async () => {
        const seeded = await seedSpecialLot();

        await save(seeded, { ...(await withTest(seeded, { ...SORT, ...issues(3) }, DESTRUCTIVE_AT_RE)), deviation_reason: "Uji bakar gagal" }, STAFF);

        const hold = await newestOf(seeded);
        expect([hold.result, Number(hold.held_qty), hold.deviation_reason]).toEqual(["HOLD", 987, "Uji bakar gagal"]);
        const goodsIssues = await prisma.qCIssue.findMany({ include: { items: true } });
        expect(goodsIssues.map((issue) => [issue.decision_id, issue.items.map((item) => [item.source_condition, Number(item.issued_qty)])])).toEqual([[hold.id, [["HOLD", 13]]]]);
        expect(await ordersOf(seeded.lot_ids[0]!)).toHaveLength(1);
        const rest = await prisma.$transaction(async (tx) => {
            const [lot] = await qcShared.lockLots(tx, seeded.lot_ids);
            return startDecisionQuantities(toDecisionLot(lot!, await loadDecisionHistory(tx, lot!.id), null));
        });
        expect(rest).toEqual({ good_qty: 984, reject_qty: 3 });
    });
});

describe("Sortir 100% is refused when the sample covered the lot (BR4)", () => {
    test("a KG lot without a plan, and a lot of 3 with a sample of 3, are refused with their own code; a plain Hold still saves", async () => {
        const kg = await seedPlanIncoming([{ rm_unit: "KG", lots: [countedLot("100")] }]);
        await seedLot();
        const small = await seedPlanIncoming([pcsItem(countedLot("3"))], { coverage_rule: "COUNT", hold_balance: true });
        expect((await lotRowOf(kg)).sampling_plan?.state).not.toBe("APPLICABLE");
        expect((await lotRowOf(small)).sampling_plan).toMatchObject({ state: "APPLICABLE", sample_size: 3 });

        for (const seeded of [kg, small]) {
            const before = await savedStateOf(seeded);
            expect(await refusalOf(save(seeded, { ...SORT, ...issues(3), deviation_reason: "Sortir semua" }))).toEqual(NOT_OFFERED);
            // The refusal of the choice comes before the reason of the check.
            expect(await refusalOf(save(seeded, { ...SORT, ...issues(1) }))).toEqual(NOT_OFFERED);
            expect(await savedStateOf(seeded)).toEqual(before);
            await save(seeded, { result: "HOLD", ...issues(3), deviation_reason: "Tunggu supplier" });
        }
    });

    test("the destroyed units are out of the undecided quantity: 26 − 13 leaves the 13 of the sample and is refused; 27 is saved", async () => {
        await seedSpecialLot();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("26"), countedLot("27"))], { coverage_rule: "COUNT", hold_balance: true });
        const entry = async (lot: number) => ({ ...(await withTest(seeded, { ...SORT, ...issues(2) }, DESTRUCTIVE_AT_RE, lot)), deviation_reason: "Uji bakar gagal" });
        expect((await lotRowOf(seeded)).sampling_plan).toMatchObject({ sample_size: 13 });
        const before = await savedStateOf(seeded);

        expect(await refusalOf(save(seeded, await entry(0)))).toEqual(NOT_OFFERED);
        expect(await savedStateOf(seeded)).toEqual(before);

        await save(seeded, await entry(1), SYSTEM_ACTOR, 1);
        expect(Number((await newestOf(seeded, 1)).held_qty)).toBe(14);
    });
});

describe("the reason of a Cek ulang (BR15)", () => {
    test("AC18, AC19: 8 issues are refused at the choice, also with a reason; 7 and 3 need a reason, which is stored", async () => {
        const seeded = await seedLot();
        const before = await savedStateOf(seeded);
        expect(await refusalOf(save(seeded, { result: "RECHECK", ...issues(8), deviation_reason: "Sampel salah ambil" }))).toEqual(invalidAt("result"));
        for (const qty of [7, 3]) expect(await refusalOf(save(seeded, { result: "RECHECK", ...issues(qty) }))).toEqual(invalidAt("deviation_reason"));
        expect(await savedStateOf(seeded)).toEqual(before);

        await save(seeded, { result: "RECHECK", ...issues(7), deviation_reason: "Sampel salah ambil" }, STAFF);

        expect(await newestOf(seeded)).toMatchObject({ result: "RECHECK", recommendation: "ACCEPT", deviation_reason: "Sampel salah ambil", recheck_reason: null });
        expect((await lotRowOf(seeded)).decisions.at(-1)).toMatchObject({ result: "RECHECK", deviation_reason: "Sampel salah ambil", recheck_reason: null });
    });

    test("BR15: a special test at its Re refuses a Cek ulang with a reason, destructive or not", async () => {
        const seeded = await seedSpecialLot();
        const before = await savedStateOf(seeded);
        for (const destructive of [true, false]) {
            const entry = await withTest(seeded, { result: "RECHECK", ...issues(1), deviation_reason: "Alat uji rusak" }, { ...DESTRUCTIVE_AT_RE, destructive });
            expect(await refusalOf(save(seeded, entry))).toEqual(invalidAt("result"));
        }
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AB1: a direct request with a Cek ulang and 20 issues answers 422 and stores nothing", async () => {
        const seeded = await seedLot();
        const before = await savedStateOf(seeded);
        const request = await requestOf(seeded, { result: "RECHECK", ...issues(20), deviation_reason: "Coba lagi" });

        const res = await sendDecision(await token(STAFF_KEYS), `${BASE}/${seeded.slug}/decisions`, request);

        expect(res.status).toBe(422);
        const body = (await res.json()) as { code: string; details: Array<{ path: unknown }> };
        expect([body.code, body.details.map((issue) => issue.path)]).toEqual(["VALIDATION_ERROR", [["decision_items", 0, "result"]]]);
        expect(await savedStateOf(seeded)).toEqual(before);
    });
});

describe("the reason of a new sample after a HOLD (BR16)", () => {
    test.each([
        ["Release", issues(2)],
        ["Hold", PLAIN_HOLD],
        ["Cek ulang", { result: "RECHECK", ...issues(2), deviation_reason: "Sampel salah ambil" }],
    ] as Array<[string, CheckRow]>)("AC20: a new check that ends in %s needs its reason; 'Diganti supplier' is stored and shown", async (_label, entry) => {
        const seeded = await seedLot();
        await save(seeded, PLAIN_HOLD);
        const before = await savedStateOf(seeded);
        const check = await newSample(seeded, entry);
        expect(await refusalOf(save(seeded, check, STAFF))).toEqual(invalidAt("recheck_reason"));
        expect(await savedStateOf(seeded)).toEqual(before);

        await save(seeded, { ...check, recheck_reason: "Diganti supplier" }, STAFF);

        expect(await newestOf(seeded)).toMatchObject({ result: entry.result ?? "RELEASED", recheck_reason: "Diganti supplier", sample_decision_id: null });
        expect((await lotRowOf(seeded)).decisions.map((decision) => decision.recheck_reason)).toEqual([null, "Diganti supplier"]);
    });

    test("AC31: a new check that ends in Cek ulang names both missing reasons at once, and stores each in its own field", async () => {
        const seeded = await seedLot();
        await save(seeded, PLAIN_HOLD);
        const check = await newSample(seeded, { result: "RECHECK", ...issues(2) });
        const refused = await refusalOf(save(seeded, check, STAFF));
        expect({ ...refused, paths: refused.paths.map(String).sort() })
            .toEqual({ statusCode: 422, code: "VALIDATION_ERROR", paths: ["decision_items,0,deviation_reason", "decision_items,0,recheck_reason"] });
        expect(await refusalOf(save(seeded, { ...check, recheck_reason: "Diganti supplier" }, STAFF))).toEqual(invalidAt("deviation_reason"));
        expect(await refusalOf(save(seeded, { ...check, deviation_reason: "Sampel salah ambil" }, STAFF))).toEqual(invalidAt("recheck_reason"));

        await save(seeded, { ...check, recheck_reason: "Diganti supplier", deviation_reason: "Sampel salah ambil" }, STAFF);

        expect((await lotRowOf(seeded)).decisions.at(-1)).toMatchObject({ result: "RECHECK", recheck_reason: "Diganti supplier", deviation_reason: "Sampel salah ambil" });
    });

    test("a check that replaces no open HOLD stores no recheck_reason", async () => {
        const seeded = await seedLot();
        await save(seeded, await newSample(seeded, { ...issues(2), recheck_reason: "Diganti supplier" }));
        expect(await newestOf(seeded)).toMatchObject({ result: "RELEASED", recheck_reason: null });
    });

    test("a new check of a plain Hold can end in Sortir 100%; its correction opens the plain Hold again without an order", async () => {
        const seeded = await seedLot();
        await save(seeded, PLAIN_HOLD);
        await save(seeded, { ...(await newSample(seeded, SORT)), recheck_reason: "Diganti supplier" }, STAFF);
        const second = await newestOf(seeded);
        await correctDecisionOf(seeded, second.slug);

        const row = await lotRowOf(seeded);
        expect(row.quality_status).toBe("HOLD");
        expect(row.decisions.map((decision) => [decision.reversed, decision.full_inspection !== null])).toEqual([[false, false], [true, true]]);
        // The plain Hold is the newest check again, so a new sample is open.
        await save(seeded, { ...(await newSample(seeded, issues(2))), recheck_reason: "Diganti supplier" }, STAFF);
    });
});

describe("the rows of api.md → Cases while a HOLD is open, without a result (BR10, N18)", () => {
    test("with an order a new sample is refused with 400 for both roles, for each end", async () => {
        const seeded = await seedLot();
        await save(seeded, SORT, STAFF);
        const before = await savedStateOf(seeded);
        for (const entry of [issues(2), PLAIN_HOLD, SORT, { result: "RECHECK", ...issues(2), deviation_reason: "x" }] satisfies CheckRow[]) {
            const check = { ...(await newSample(seeded, entry)), recheck_reason: "Diganti supplier" };
            for (const actor of [STAFF, KEPALA_QC]) expect(await refusalOf(save(seeded, check, actor))).toMatchObject(STATE_INVALID);
        }
        // A second Hold or Cek ulang without a new sample stays refused as today.
        for (const result of ["HOLD", "RECHECK"] as const) {
            expect(await refusalOf(save(seeded, { result, ...issues(2), deviation_reason: "x" }, KEPALA_QC))).toMatchObject(STATE_INVALID);
        }
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("the open HOLD answers before the photo rules: a check that the step refuses is 400, also when its issue has no photo", async () => {
        const ordered = await seedLot();
        await save(ordered, SORT, STAFF);
        const plain = await seedOlderLots();
        await save(plain, PLAIN_HOLD, STAFF);
        const noPhoto = { result: "HOLD", defects: [defectItem(1, "Penyok", [])], deviation_reason: "x" } satisfies CheckRow;
        const before = [await savedStateOf(ordered), await savedStateOf(plain)];
        for (const actor of [STAFF, KEPALA_QC]) {
            expect(await refusalOf(save(ordered, { ...(await newSample(ordered, noPhoto)), recheck_reason: "Diganti supplier" }, actor))).toMatchObject(STATE_INVALID);
            expect(await refusalOf(save(plain, noPhoto, actor))).toMatchObject(STATE_INVALID);
        }
        // A check that the step takes still gets the photo rule.
        expect(await refusalOf(save(plain, { ...(await newSample(plain, noPhoto)), recheck_reason: "Diganti supplier" }, STAFF))).toMatchObject({ statusCode: 422, code: "QC_HOLD_PHOTO_REQUIRED" });
        expect([await savedStateOf(ordered), await savedStateOf(plain)]).toEqual(before);
    });

    test("with an order a Release without a result is 403 for staff; Kepala QC needs a reason and then saves it", async () => {
        const seeded = await seedLot();
        await save(seeded, SORT, STAFF);
        const before = await savedStateOf(seeded);
        const release: CheckRow = { deviation_reason: "Diterima apa adanya" };
        expect(await refusalOf(save(seeded, release, STAFF))).toMatchObject(FORBIDDEN);
        expect(await refusalOf(save(seeded, {}, KEPALA_QC))).toEqual(invalidAt("deviation_reason"));
        expect(await savedStateOf(seeded)).toEqual(before);

        await save(seeded, release, KEPALA_QC);
        expect(await newestOf(seeded)).toMatchObject({ result: "RELEASED", deviation_reason: "Diterima apa adanya", checked_qty: null });
    });

    test("with an order Tolak seluruh lot is 403 for staff and saved for Kepala QC", async () => {
        const seeded = await seedLot();
        await save(seeded, SORT, STAFF);
        const before = await savedStateOf(seeded);
        expect(await refusalOf(save(seeded, REJECT_LOT, STAFF))).toMatchObject(FORBIDDEN);
        expect(await savedStateOf(seeded)).toEqual(before);

        await save(seeded, REJECT_LOT, KEPALA_QC);
        expect(await lotRowOf(seeded)).toMatchObject({ quality_status: "REJECT", reject_qty: 1000, hold_qty: 0 });
    });

    test("a sort result on a plain Hold is 403 for staff and 400 for Kepala QC; without a Hold it is 400 for both", async () => {
        const seeded = await seedLot(2);
        await save(seeded, PLAIN_HOLD, STAFF);
        const before = await savedStateOf(seeded);
        const result: CheckRow = { checked_qty: 991 };
        expect(await refusalOf(save(seeded, result, STAFF))).toMatchObject(FORBIDDEN);
        expect(await refusalOf(save(seeded, result, KEPALA_QC))).toMatchObject(STATE_INVALID);
        for (const actor of [STAFF, KEPALA_QC]) expect(await refusalOf(save(seeded, { checked_qty: 1000 }, actor, 1))).toMatchObject(STATE_INVALID);
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AB4: a user without the PO category key is refused with 403, and a lot of another Incoming with 404; no row changes", async () => {
        const seeded = await seedLot();
        const other = await seedPlanIncoming([pcsItem(countedLot("1000"))], { coverage_rule: "COUNT", hold_balance: true });
        const before = [await savedStateOf(seeded), await savedStateOf(other)];
        put.mockClear();
        expect(await refusalOf(save(seeded, SORT, staffActor([PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.incomingRelease])))).toMatchObject(FORBIDDEN);
        expect(put.mock.calls).toEqual([]);

        const request = await requestOf(seeded, SORT);
        const foreign = { ...request, decision_items: [{ ...request.decision_items[0]!, lot_slug: other.lot_slugs[0]! }] } satisfies DecideIncomingInput;
        expect(await refusalOf(sendAs(seeded, foreign, STAFF))).toMatchObject({ statusCode: 404, code: "QC_DOCUMENT_NOT_FOUND" });
        expect([await savedStateOf(seeded), await savedStateOf(other)]).toEqual(before);
    });
});

describe("the parse of the new fields (N5, AB10)", () => {
    test("Sortir 100% on another result, a result on a Hold, and a result with a new sample answer 422 at the field; 401 without a token; the choice answers 201", async () => {
        const seeded = await seedLot();
        const path = `${BASE}/${seeded.slug}/decisions`;
        const staff = await token(STAFF_KEYS);
        const before = await savedStateOf(seeded);
        const answerOf = async (entry: CheckRow) => {
            const res = await sendDecision(staff, path, await requestOf(seeded, entry));
            const body = (await res.json()) as { code: string; details: Array<{ path: unknown }> };
            return { statusCode: res.status, code: body.code, paths: body.details.map((issue) => issue.path) };
        };
        expect(await answerOf({ ...issues(3), full_inspection: true })).toEqual(invalidAt("full_inspection"));
        expect(await answerOf({ ...PLAIN_HOLD, checked_qty: 991 })).toEqual(invalidAt("checked_qty"));
        expect(await answerOf(await newSample(seeded, { checked_qty: 991 }))).toEqual(invalidAt("checked_qty"));
        expect(await answerOf({ ...PLAIN_HOLD, recheck_reason: "   " })).toEqual(invalidAt("recheck_reason"));
        expect((await sendDecision("", path, await requestOf(seeded, SORT))).status).toBe(401);
        expect(await savedStateOf(seeded)).toEqual(before);

        const saved = await sendDecision(staff, path, await requestOf(seeded, SORT));
        expect(saved.status).toBe(201);
        const answer = ResponseQCIncomingSchema.parse(((await saved.json()) as { data: unknown }).data);
        expect(answer.items![0]!.lots[0]!.decisions.at(-1)!.full_inspection).toMatchObject({ at_check: true, reason: null, created_by: "staff@test.local" });
    });
});

describe("replay and request hash (S11, N17)", () => {
    const CONFLICT = { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" };
    /** The same key and versions with another item. */
    const withItem = (request: DecideIncomingInput, over: Partial<DecideIncomingInput["decision_items"][number]>): DecideIncomingInput =>
        ({ ...request, decision_items: [{ ...request.decision_items[0]!, ...over }] });

    test("ten parallel sends of one choice store one HOLD and one order; the others replay the first result", async () => {
        const seeded = await seedLot();
        const request = await requestOf(seeded, SORT);

        const answers = await Promise.all(Array.from({ length: 10 }, () => sendAs(seeded, request, STAFF)));

        expect(answers.filter((answer) => !answer.replayed)).toHaveLength(1);
        const first = answers.find((answer) => !answer.replayed)!;
        for (const answer of answers) expect(answer.incoming).toEqual(first.incoming);
        expect(await decisionsOf(seeded.lot_ids[0]!)).toHaveLength(1);
        expect(await ordersOf(seeded.lot_ids[0]!)).toHaveLength(1);
    });

    test("the same key of another account is a new request, so its old versions are refused", async () => {
        const seeded = await seedLot();
        const request = await requestOf(seeded, SORT);
        await sendAs(seeded, request, STAFF);
        expect(await refusalOf(sendAs(seeded, request, SYSTEM_ACTOR))).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await ordersOf(seeded.lot_ids[0]!)).toHaveLength(1);
    });

    test("AB9: an ordinary Hold, then the same key with one new field, is a conflict for each field; the true resend replays", async () => {
        const seeded = await seedLot();
        const request = await requestOf(seeded, PLAIN_HOLD);
        const first = await sendAs(seeded, request, STAFF);
        const before = await savedStateOf(seeded);
        for (const over of [{ full_inspection: true }, { checked_qty: 991 }, { recheck_reason: "Diganti supplier" }] as const) {
            expect(await refusalOf(sendAs(seeded, withItem(request, over), STAFF))).toMatchObject(CONFLICT);
        }
        expect(await sendAs(seeded, request, STAFF)).toEqual({ incoming: first.incoming, replayed: true });
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("a failed Cek ulang of 20 issues without a reason from before this change replays with its old versions; a new request is refused", async () => {
        const seeded = await seedLot();
        const older = await requestOf(seeded, { result: "RECHECK", ...issues(20) });
        const recheck = await seedOlderRecheck(seeded);
        await prisma.qCLot.update({ where: { id: seeded.lot_ids[0]! }, data: { version: { increment: 1 } } });
        await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { version: { increment: 1 } } });
        // The first answer of that version has none of the new fields.
        const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
        const answer = {
            ...view,
            items: view.items!.map((item) => ({
                ...item,
                lots: item.lots.map((lot) => ({ ...lot, decisions: lot.decisions.map(({ full_inspection: _order, checked_qty: _checked, recheck_reason: _reason, ...decision }) => decision) })),
            })),
        };
        const [photo] = older.photos!;
        const content = Buffer.from(await photo!.arrayBuffer());
        await prisma.qCAuditEvent.create({
            data: {
                slug: `qca-${crypto.randomUUID()}`, event_type: "INCOMING_DECIDED", incoming_id: seeded.id, lot_id: seeded.lot_ids[0]!,
                source_type: "QC_DECISION", source_id: recheck.id, actor_id: STAFF.id, actor_email: STAFF.email,
                idempotency_scope: `QC_INCOMING_DECIDE:${STAFF.id}`, idempotency_key: older.idempotency_key,
                request_hash: qcShared.qcRequestHash({
                    slug: seeded.slug, expected_version: older.expected_version,
                    // The literal item of the older request: none of the new fields joins the hash.
                    item: {
                        lot_slug: seeded.lot_slugs[0]!, expected_lot_version: older.decision_items[0]!.expected_lot_version, result: "RECHECK", total_reject_qty: 20,
                        defects: [{ defect_qty: 20, reason: "Tutup bocor", photos: [{ file_position: 1 }] }],
                    },
                    photos: [{ name: photo!.name, mime: "image/jpeg", size: photo!.size, sha256: createHash("sha256").update(content).digest("hex") }],
                }),
                // `storeQcResult` puts the first answer in the field `result` of the payload.
                payload: { good_qty: "0.00", reject_qty: "0.00", defect_qty: "20.00", result: qcShared.toQcResultJson(answer) },
            },
        });
        const before = await savedStateOf(seeded);

        const replay = await sendAs(seeded, older, STAFF);

        expect(replay.replayed).toBe(true);
        expect(replay.incoming).toEqual(ResponseQCIncomingSchema.parse(qcShared.toQcResultJson(answer)));
        expect(await savedStateOf(seeded)).toEqual(before);
        // The same content as a new request breaks BR15.
        expect(await refusalOf(save(seeded, { result: "RECHECK", ...issues(20) }, STAFF))).toEqual(invalidAt("result"));
    });
});

/** A Cek ulang of 20 issues without a reason, as the version before this change stored it (BR17). */
async function seedOlderRecheck(seeded: SeededPlanIncoming): Promise<{ id: string; slug: string }> {
    return prisma.qCDecision.create({
        data: {
            slug: `qcd-${crypto.randomUUID()}`, incoming_id: seeded.id, lot_id: seeded.lot_ids[0]!, result: "RECHECK", good_qty: 0, reject_qty: 0,
            defect_qty: 20, recommendation: "HOLD", occurred_on: new Date(jakartaDate()), created_by: STAFF.email, created_by_id: STAFF.id,
            defects: { create: { position: 1, source: "SAMPLE", defect_qty: 20, reason: "Tutup bocor" } },
        },
        select: { id: true, slug: true },
    });
}

describe("checks from before this change (BR17)", () => {
    test("AC21: a Cek ulang of 20 without a reason and a HOLD with its BA keep their result, reason, and BA in the detail", async () => {
        const seeded = await seedLot();
        const recheck = await seedOlderRecheck(seeded);
        await decide(seeded, await requestOf(seeded, PLAIN_HOLD));
        const hold = await newestOf(seeded);

        const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);

        expect(ResponseQCIncomingSchema.safeParse(view).success).toBe(true);
        const row = view.items![0]!.lots[0]!;
        expect(row.counts.map((count) => [count.outcome, count.actual_qty])).toEqual([["RELEASED", 1000]]);
        expect(row.decisions).toMatchObject([
            { slug: recheck.slug, result: "RECHECK", sample_defect_qty: 20, deviation_reason: null, recheck_reason: null, full_inspection: null, ba_number: null },
            { slug: hold.slug, result: "HOLD", sample_defect_qty: 9, deviation_reason: null, recheck_reason: null, full_inspection: null, ba_number: hold.ba_number },
        ]);
    });
});

describe("the time of a new check (N13)", () => {
    test("checks at one frozen clock time are 1 ms apart, also after a corrected one, so the newest is always the last saved", async () => {
        const seeded = await seedLot();
        setSystemTime(new Date(`${jakartaDate()}T05:00:00.000Z`));
        try {
            const recheck: CheckRow = { result: "RECHECK", ...issues(2), deviation_reason: "Sampel salah ambil" };
            await save(seeded, recheck);
            await save(seeded, SORT);
            await correctDecisionOf(seeded, (await newestOf(seeded)).slug);
            await save(seeded, SORT);
        } finally {
            setSystemTime();
        }

        const rows = await decisionsOf(seeded.lot_ids[0]!);
        const start = rows[0]!.created_at.getTime();
        expect(rows.map((row) => [row.result, row.created_at.getTime() - start])).toEqual([["RECHECK", 0], ["HOLD", 1], ["HOLD", 2]]);
        expect((await lotRowOf(seeded)).quality_status).toBe("HOLD");
    });
});

describe("the detail read (D09)", () => {
    test("one lot and three lots with an order read with the same number of statements", async () => {
        const one = await seedLot();
        const three = await seedPlanIncoming([pcsItem(countedLot("1000"), countedLot("1000"), countedLot("1000"))], { coverage_rule: "COUNT", hold_balance: true });
        await save(one, SORT);
        for (const lot of [0, 1, 2]) await save(three, SORT, SYSTEM_ACTOR, lot);
        const statements = (seeded: SeededPlanIncoming) => statementsOf(() => incomingService.detail(seeded.slug, SYSTEM_ACTOR));

        expect(await statements(three)).toBe(await statements(one));
        const view = await incomingService.detail(three.slug, SYSTEM_ACTOR);
        expect(view.items![0]!.lots.map((lot) => lot.decisions.at(-1)!.full_inspection?.at_check)).toEqual([true, true, true]);
    });
});
