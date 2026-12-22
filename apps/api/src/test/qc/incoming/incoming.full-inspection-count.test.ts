import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { summarizeCountBoxes } from "@erp/shared/qc/incoming/count-calculation";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import type { CountIncomingInput } from "../../../modules/application/qc/incoming/incoming.count.service.js";
import { moveToFullInspection } from "../../../modules/application/qc/incoming/incoming.full-inspection.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { qcRequestHash, type QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { statementsOf } from "../../fixtures/statements.js";
import { boxEntry, countBody, fortyBoxes, weighedBoxes } from "./incoming.count-body.fixture.js";
import { correctDecisionOf, decide, requestOf, THREE } from "./incoming.decision-lot.fixture.js";
import { receiveInDirectFlow, seedDirectScenario } from "./incoming.direct.fixture.js";
import { balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { FORBIDDEN, inOrder, refusalOf, seedReceivedLots, STALE, STATE_INVALID, type ReceivedLots } from "./incoming.full-inspection.fixture.js";
import { BASE, send, token } from "./incoming.routes.fixture.js";

// T10 and T11 of docs/plans/2026-12-22-qc-full-inspection-main.md: the choice "Hitung 100%" of Cek Kuantitas, the full count, and its
// correction (docs/modules/qc/full-inspection/README.md BR1, BR2, BR4, BR8–BR10, A3, A6; api.md → Cases while a HOLD is open; notes N7,
// N11, N13, N17, N18 of the first plan). The lot has 1.000 pcs in 40 boxes of 25: a check opens 8 of them, and a full count opens all 40.
// The correction of a HOLD whose full count waits needs the release key (BR18, AC35, AB11, N20).

const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(() => {
    put.mockRestore();
    del.mockRestore();
});
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const STAFF_KEYS = [PERMISSIONS.qc.incomingCount, ...LOCAL_PURCHASE_KEYS];
/** QC staff: the keys of a count, without the release key. */
const STAFF = staffActor(STAFF_KEYS);
const KEPALA_QC = staffActor([...STAFF_KEYS, PERMISSIONS.qc.incomingRelease]);
const ROLES = [STAFF, KEPALA_QC];
const CONFLICT = { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" };
const invalidAt = (field: string, code = "VALIDATION_ERROR") => ({ statusCode: 422, code, paths: [["count_items", 0, field]] });

type CountItem = CountIncomingInput["count_items"][0];
type Entry = Omit<CountItem, "lot_slug" | "expected_lot_version">;
type Seeded = ReceivedLots;

const seedLot = seedReceivedLots;
const read = async (seeded: Seeded, lot = 0) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return { view, row: view.items!.flatMap((item) => item.lots).find((row) => row.slug === seeded.lot_slugs[lot])! };
};
const requestFor = async (seeded: Seeded, entry: Entry, lot = 0): Promise<CountIncomingInput> => {
    const { view, row } = await read(seeded, lot);
    return countBody(view, [boxEntry(row, entry)]);
};
const sendAs = (seeded: Seeded, request: CountIncomingInput, actor: QCActor) => incomingService.recordCounts(seeded.slug, request, actor);
const count = async (seeded: Seeded, entry: Entry, actor: QCActor = STAFF, lot = 0) => sendAs(seeded, await requestFor(seeded, entry, lot), actor);

const HOLD: Entry = { ...fortyBoxes(998), outcome: "HOLD" };
const ORDER: Entry = { ...HOLD, full_inspection: true };
const fullCount = (counted: number, over: Partial<Entry> = {}): Entry => ({ ...fortyBoxes(counted, 40), full_count: true, ...over });
/** The present Release of the held quantity, without a full count. */
const RELEASE_HELD: Entry = { ...fortyBoxes(998), release_reason: "Diterima apa adanya" };

/** The lot of AC2: 998 counted with "Hitung 100%". */
const seedOrder = async (): Promise<Seeded> => {
    const seeded = await seedLot();
    await count(seeded, ORDER);
    return seeded;
};
const holdQuality = async (seeded: Seeded) => decide(seeded, await requestOf(seeded, { result: "HOLD", total_reject_qty: 3, defects: THREE, deviation_reason: "Perlu sortir" }));

/** The correction request of the newest active count, with a new count when `entry` is given. */
const correctionFor = async (seeded: Seeded, entry?: Entry) => {
    const { view, row } = await read(seeded);
    return {
        expected_version: view.version, expected_po_version: view.po.version, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT" as const,
        source_event_slug: row.counts.filter((item) => !item.reversed).at(-1)!.slug, reason: "Salah hitung",
        ...(entry && { count_items: [boxEntry(row, entry)] as [CountItem] }),
    };
};
const correct = async (seeded: Seeded, entry?: Entry, actor: QCActor = STAFF) => incomingService.correct(seeded.slug, await correctionFor(seeded, entry), actor);

const countsOf = (seeded: Seeded, lot = 0) => prisma.qCCount.findMany({
    where: { lot_id: seeded.lot_ids[lot]! }, orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { full_inspection: true, box_lines: true },
});
/** Accepted quantity, HOLD of the ledger, the finished count, and PO Open. */
const quantityOf = async (seeded: Seeded) => {
    const [coverage] = await loadSupplierCoverage(prisma, [seeded.po_id]);
    const row = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! } });
    return { accepted: Number(row.accepted_qty), hold: await balanceOf(seeded.rm_ids[0]!, seeded.qc_warehouse_id, "HOLD", jakartaPeriod()), counted: row.counted_at !== null, open: Number(coverage!.open_qty) };
};
const WAITING = { accepted: 1000, hold: 1000, counted: false, open: 0 };
/** Everything that a refused request must leave as it was. */
const savedStateOf = async (seeded: Seeded) => ({
    ...(await quantityOf(seeded)),
    counts: await prisma.qCCount.count({ where: { incoming_id: seeded.id } }),
    orders: await prisma.qCFullInspection.count(),
    corrections: await prisma.qCIncomingCorrection.count({ where: { incoming_id: seeded.id } }),
    coverage: await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: seeded.po_id } }),
    movements: await prisma.stockMovement.count({ where: { entity_type: "RM", entity_id: { in: seeded.rm_ids } } }),
    events: await prisma.qCAuditEvent.count({ where: { incoming_id: seeded.id } }),
    incoming: await prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.id }, select: { version: true, status: true } }),
    po: await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: seeded.po_id }, select: { version: true, status: true } }),
    lots: await prisma.qCLot.findMany({ where: { incoming_id: seeded.id }, orderBy: { slug: "asc" }, select: { version: true, quality_status: true } }),
});
/** Each call is refused with its answer, and no row changes. */
const expectRefused = async (seeded: Seeded, calls: ReadonlyArray<() => Promise<unknown>>, answer: object) => {
    const before = await savedStateOf(seeded);
    for (const call of calls) expect(await refusalOf(call())).toMatchObject(answer);
    expect(await savedStateOf(seeded)).toEqual(before);
};

describe("the choice Hitung 100% (BR1, BR2, BR4)", () => {
    test("AC2: staff save it for a count of 998: a KTS number, one order, 1.000 stays HOLD, and no stock moves", async () => {
        const seeded = await seedLot();
        const before = await savedStateOf(seeded);

        const { incoming } = await count(seeded, ORDER);

        const [held] = await countsOf(seeded);
        expect(held).toMatchObject({ outcome: "HOLD", full_count: false, posting_group_id: null, full_inspection: { at_check: true, reason: null, created_by: STAFF.email, created_by_id: STAFF.id } });
        expect(held!.ba_number).toMatch(/^BA-QC-KTS-\d{2}-\d{2}-\d{2}-\d{3,}$/);
        const after = await savedStateOf(seeded);
        expect(after).toMatchObject({ ...WAITING, orders: 1, movements: before.movements, coverage: before.coverage });
        const order = { at_check: true, reason: null, created_by: STAFF.email };
        for (const lot of [incoming.items![0]!.lots[0]!, (await read(seeded)).row]) expect(lot.counts).toMatchObject([{ outcome: "HOLD", full_count: false, full_inspection: order }]);
        const event = await prisma.qCAuditEvent.findFirstOrThrow({ where: { source_id: held!.id } });
        expect(event.payload).toMatchObject({ outcome: "HOLD", full_inspection: true });
    });

    test("an ordinary Hold has no order", async () => {
        const seeded = await seedLot();
        await count(seeded, HOLD);
        expect((await read(seeded)).row.counts).toMatchObject([{ outcome: "HOLD", full_count: false, full_inspection: null }]);
    });

    test("AC5: a lot of 3 boxes opened every box, so the choice is refused and an ordinary Hold is saved", async () => {
        const seeded = await seedLot([75]);
        const held: Entry = { box_lines: [{ box_content_qty: 25, box_count: 3, has_remainder_box: false }], opened_box_count: 3, findings: [{ line_position: 1, box_count: 1, content_qty: 23 }], outcome: "HOLD" };
        await expectRefused(seeded, ROLES.map((actor) => () => count(seeded, { ...held, full_inspection: true }, actor)), invalidAt("full_inspection", "QC_FULL_INSPECTION_NOT_OFFERED"));
        await count(seeded, held);
    });

    test("A3: a KG lot of 501 boxes is refused; one of 500 boxes is saved, and its full count has 500 weights", async () => {
        const above = await seedLot([501], "KG");
        await expectRefused(above, [() => count(above, { ...weighedBoxes(501, 24), outcome: "HOLD", full_inspection: true })], invalidAt("full_inspection", "QC_FULL_INSPECTION_NOT_OFFERED"));

        const limit = await seedLot([500], "KG");
        const { weights: _weights, ...unweighed } = weighedBoxes(500, 24);
        const typed: Entry = { ...unweighed, findings: [{ line_position: 1, box_count: 1, content_qty: 0.9 }], outcome: "HOLD" };
        await expectRefused(limit, [() => count(limit, typed)], { statusCode: 422, code: "VALIDATION_ERROR", paths: [["count_items", 0, "findings"], ["count_items", 0, "weights"]] });
        await count(limit, { ...weighedBoxes(500, 24), outcome: "HOLD", full_inspection: true });
        // All 500 boxes are open, so only the missing weight refuses the count.
        const all = weighedBoxes(500, 500);
        await expectRefused(limit, [() => count(limit, { ...all, weights: all.weights!.slice(0, 499), full_count: true })], invalidAt("weights"));
        await count(limit, { ...all, full_count: true });
        expect(await quantityOf(limit)).toMatchObject({ accepted: 499.9, hold: 499.9, counted: true });
    });
});

describe("the full count (BR8, BR9)", () => {
    test("AC10: staff open 40 boxes and find 995: the shortage is 5, and the held count stays in the history", async () => {
        const seeded = await seedOrder();

        await count(seeded, fullCount(995));

        expect(await quantityOf(seeded)).toEqual({ accepted: 995, hold: 995, counted: true, open: 5 });
        const [held, result] = await countsOf(seeded);
        expect(held).toMatchObject({ outcome: "HOLD", full_inspection: { at_check: true } });
        expect(result).toMatchObject({ outcome: "RELEASED", full_count: true, opened_box_count: 40, minimum_opened_box_count: 8, ba_number: null, reason: null, full_inspection: null });
        expect((await read(seeded)).row.counts.map((row) => [row.actual_qty, row.full_count, row.reversed])).toEqual([[998, false, false], [995, true, false]]);
        const event = await prisma.qCAuditEvent.findFirstOrThrow({ where: { source_id: result!.id } });
        expect(event.payload).toMatchObject({ outcome: "RELEASED", full_count: true, delta_qty: "-5.00" });
    });

    test("AC11: 8 or 39 opened boxes are refused at the opened boxes", async () => {
        const seeded = await seedOrder();
        const calls = [8, 39].flatMap((opened) => ROLES.map((actor) => () => count(seeded, { ...fortyBoxes(998, opened), full_count: true }, actor)));
        await expectRefused(seeded, calls, invalidAt("opened_box_count"));
    });

    test("AC12: a full count of the held 998 needs no release key and no reason, and stores none", async () => {
        const seeded = await seedOrder();
        await count(seeded, fullCount(998));
        expect(await quantityOf(seeded)).toEqual({ accepted: 998, hold: 998, counted: true, open: 2 });
        expect((await countsOf(seeded)).at(-1)).toMatchObject({ full_count: true, reason: null });
    });

    test("a full count needs no outcome, with and without a difference", async () => {
        for (const counted of [995, 1000]) {
            const seeded = await seedOrder();
            const request = await requestFor(seeded, fullCount(counted));
            const { outcome: _released, ...item } = request.count_items[0];
            await sendAs(seeded, { ...request, count_items: [item] }, STAFF);
            expect((await countsOf(seeded)).at(-1)).toMatchObject({ outcome: "RELEASED", full_count: true });
        }
    });

    test("a surplus above the PO remainder keeps its reason, and one above 110% keeps its confirmation", async () => {
        const seeded = await seedOrder();
        await expectRefused(seeded, [() => count(seeded, fullCount(1010))], invalidAt("over_receipt_reason"));
        const surplus = fullCount(1120, { over_receipt_reason: "Bonus supplier" });
        const before = await savedStateOf(seeded);
        await expect(count(seeded, surplus)).rejects.toMatchObject({ statusCode: 422, code: "QC_COUNT_CONFIRMATION_REQUIRED", details: { received_qty: 1000, counted_qty: 1120 } });
        expect(await savedStateOf(seeded)).toEqual(before);

        await count(seeded, { ...surplus, confirm_over_tolerance: true });

        expect(await quantityOf(seeded)).toMatchObject({ accepted: 1120, hold: 1120, counted: true });
        expect((await read(seeded)).row.counts.at(-1)).toMatchObject({ full_count: true, over_receipt_reason: "Bonus supplier" });
    });

    test("the route saves the choice and the full count for staff with 201", async () => {
        const seeded = await seedLot();
        const staff = await token(STAFF_KEYS);
        const path = `${BASE}/${seeded.slug}/counts`;
        for (const entry of [ORDER, fullCount(995)]) {
            const res = await send(staff, "POST", path, await requestFor(seeded, entry));
            expect(res.status).toBe(201);
            const answer = ResponseQCIncomingSchema.parse(((await res.json()) as { data: unknown }).data);
            expect(answer.items![0]!.lots[0]!.counts.at(-1)).toMatchObject({ full_count: entry.full_count ?? false });
        }
    });
});

describe("who can save what while a HOLD is open (BR10, N7, N18)", () => {
    test("AC13, AC25: with an order every other count is refused with 400 for both roles, with and without an outcome", async () => {
        const seeded = await seedOrder();
        const entries: Entry[] = [
            ORDER, HOLD, { ...fortyBoxes(998), outcome: "RECHECK" }, { ...fortyBoxes(995), outcome: "HOLD" },
            fortyBoxes(1000), { ...fortyBoxes(1000), outcome: undefined }, { ...fortyBoxes(997), release_reason: "Diterima apa adanya" },
        ];
        await expectRefused(seeded, entries.flatMap((entry) => ROLES.map((actor) => () => count(seeded, entry, actor))), STATE_INVALID);
    });

    test("AC25: a Release of the held 998 is 403 for staff; Kepala QC needs a reason, and then it is saved as no full count", async () => {
        const seeded = await seedOrder();
        await expectRefused(seeded, [() => count(seeded, RELEASE_HELD)], FORBIDDEN);
        await expectRefused(seeded, [() => count(seeded, fortyBoxes(998), KEPALA_QC)], invalidAt("release_reason"));

        await count(seeded, RELEASE_HELD, KEPALA_QC);

        expect((await countsOf(seeded)).at(-1)).toMatchObject({ outcome: "RELEASED", full_count: false, reason: "Diterima apa adanya", opened_box_count: 8 });
        expect(await quantityOf(seeded)).toMatchObject({ accepted: 998, counted: true });
    });

    test("the release key goes before the surplus reason and the box rules: a Release of the held 1.010 is 403 for staff, with and without an order", async () => {
        for (const held of [HOLD, ORDER]) {
            const seeded = await seedLot();
            await count(seeded, { ...held, ...fortyBoxes(1010) });
            const releases: Entry[] = [fortyBoxes(1010), { ...fortyBoxes(1010, 9), over_receipt_reason: "Bonus supplier" }];
            await expectRefused(seeded, releases.map((entry) => () => count(seeded, entry)), FORBIDDEN);
            // Kepala QC has the key, so the field rules answer.
            await expectRefused(seeded, [() => count(seeded, releases[0]!, KEPALA_QC)], invalidAt("over_receipt_reason"));
            await expectRefused(seeded, [() => count(seeded, releases[1]!, KEPALA_QC)], invalidAt("opened_box_count"));
        }
    });

    test("a full count on a plain Hold is 403 for staff and 400 for Kepala QC, before the box rules", async () => {
        const seeded = await seedLot();
        await count(seeded, HOLD);
        const calls = (actor: QCActor) => [fullCount(998), fullCount(995), { ...fortyBoxes(998), full_count: true as const }].map((entry) => () => count(seeded, entry, actor));
        await expectRefused(seeded, calls(STAFF), FORBIDDEN);
        await expectRefused(seeded, calls(KEPALA_QC), STATE_INVALID);
    });

    test("a full count without an open HOLD is 400 for both roles: a new lot, and a lot whose newest count is a Cek ulang", async () => {
        const seeded = await seedLot();
        const calls = ROLES.map((actor) => () => count(seeded, fullCount(998), actor));
        await expectRefused(seeded, calls, STATE_INVALID);
        await count(seeded, HOLD);
        await count(seeded, { ...fortyBoxes(998), outcome: "RECHECK" });
        await expectRefused(seeded, calls, STATE_INVALID);
    });

    test("a plain Hold still takes a new count, and that count can choose Hitung 100%", async () => {
        const seeded = await seedLot();
        await count(seeded, HOLD);
        await count(seeded, ORDER);
        await count(seeded, fullCount(996));
        expect(await quantityOf(seeded)).toMatchObject({ accepted: 996, counted: true });
    });

    test("AB10: the route refuses a full count with Hold or Cek ulang, and the choice without Hold, with 422", async () => {
        const seeded = await seedOrder();
        const kepala = await token([...STAFF_KEYS, PERMISSIONS.qc.incomingRelease]);
        const before = await savedStateOf(seeded);
        const cases: Array<[Entry, string]> = [
            [fullCount(998, { outcome: "HOLD" }), "full_count"], [fullCount(998, { outcome: "RECHECK" }), "full_count"], [{ ...ORDER, outcome: "RELEASED" }, "full_inspection"],
        ];
        for (const [entry, field] of cases) {
            const res = await send(kepala, "POST", `${BASE}/${seeded.slug}/counts`, await requestFor(seeded, entry));
            expect([res.status, await res.json()]).toMatchObject([422, { code: "VALIDATION_ERROR", details: [{ path: ["count_items", 0, field] }] }]);
        }
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AB4: without the PO category key the choice, the full count, and the correction are 403; a lot of another Incoming is 404", async () => {
        const seeded = await seedOrder();
        const other = await seedLot();
        const outsider = staffActor([PERMISSIONS.qc.incomingCount, PERMISSIONS.qc.incomingRelease]);
        const reader = staffActor([PERMISSIONS.qc.incomingCount, PERMISSIONS.purchase.localRead]);
        for (const actor of [outsider, reader]) {
            await expectRefused(other, [() => count(other, ORDER, actor)], FORBIDDEN);
            await expectRefused(seeded, [() => count(seeded, fullCount(998), actor), () => correct(seeded, undefined, actor), () => correct(seeded, ORDER, actor)], FORBIDDEN);
        }
        const request = await requestFor(seeded, fullCount(998));
        const foreign: CountIncomingInput = { ...request, count_items: [{ ...request.count_items[0], lot_slug: other.lot_slugs[0]! }] };
        const { source_event_slug } = await correctionFor(seeded);
        const foreignCorrection = async () => incomingService.correct(other.slug, { ...(await requestFor(other, HOLD)), count_items: undefined, correction_kind: "COUNT", source_event_slug, reason: "Salah hitung" }, STAFF);
        await expectRefused(seeded, [() => sendAs(seeded, foreign, STAFF), foreignCorrection], { statusCode: 404, code: "QC_DOCUMENT_NOT_FOUND" });
    });
});

describe("the correction of a full count (BR8, S13)", () => {
    test("AC26: a new full count of 996 keeps the check finished with a shortage of 4", async () => {
        const seeded = await seedOrder();
        await count(seeded, fullCount(995));

        await correct(seeded, fullCount(996));

        expect(await quantityOf(seeded)).toEqual({ accepted: 996, hold: 996, counted: true, open: 4 });
        expect((await read(seeded)).row.counts.map((row) => [row.actual_qty, row.full_count, row.reversed])).toEqual([[998, false, false], [995, true, true], [996, true, false]]);
        expect(await prisma.qCFullInspection.count()).toBe(1);
    });

    test("AC26: a replacement that is not a full count is refused with 422 for both roles, and the reversal rolls back", async () => {
        const seeded = await seedOrder();
        await count(seeded, fullCount(995));
        const plain: Entry[] = [RELEASE_HELD, { ...fortyBoxes(996), release_reason: "Diterima apa adanya" }, fortyBoxes(1000), HOLD, ORDER];
        await expectRefused(seeded, plain.flatMap((entry) => ROLES.map((actor) => () => correct(seeded, entry, actor))), invalidAt("full_count"));
        await expectRefused(seeded, ROLES.map((actor) => () => correct(seeded, { ...fortyBoxes(996), full_count: true }, actor)), invalidAt("opened_box_count"));
    });

    test("the reversal alone opens the order again: the lot waits, and only a result ends it", async () => {
        const seeded = await seedOrder();
        const [held] = await countsOf(seeded);
        await count(seeded, fullCount(995));

        await correct(seeded);

        expect(await quantityOf(seeded)).toEqual(WAITING);
        expect((await read(seeded)).row.counts.filter((row) => !row.reversed)).toMatchObject([{ ba_number: held!.ba_number, full_inspection: { at_check: true } }]);
        await expectRefused(seeded, ROLES.map((actor) => () => count(seeded, fortyBoxes(1000), actor)), STATE_INVALID);
        await count(seeded, fullCount(997));
        expect(await quantityOf(seeded)).toMatchObject({ accepted: 997, counted: true });
    });

    test("the replacement of a Release without a result meets the open order: 1.000 is refused, and a full count is saved", async () => {
        const seeded = await seedOrder();
        await count(seeded, RELEASE_HELD, KEPALA_QC);
        await expectRefused(seeded, ROLES.map((actor) => () => correct(seeded, fortyBoxes(1000), actor)), STATE_INVALID);
        await expectRefused(seeded, [() => correct(seeded, RELEASE_HELD)], FORBIDDEN);
        await correct(seeded, fullCount(1000));
        expect(await quantityOf(seeded)).toEqual({ ...WAITING, counted: true });
    });

    test("for Kepala QC the replacement of the HOLD with the order is an ordinary count; a full count there is refused", async () => {
        const seeded = await seedOrder();
        await expectRefused(seeded, [() => correct(seeded, fullCount(998), KEPALA_QC)], STATE_INVALID);
        await correct(seeded, fortyBoxes(998), KEPALA_QC);
        expect((await countsOf(seeded)).at(-1)).toMatchObject({ outcome: "RELEASED", full_count: false });
        expect(await quantityOf(seeded)).toMatchObject({ accepted: 998, counted: true });
    });
});

describe("the correction of a HOLD whose full count waits needs the release key (BR18, S14, N20)", () => {
    const moveRequest = async (seeded: Seeded) => {
        const { view, row } = await read(seeded);
        return { expected_version: view.version, idempotency_key: crypto.randomUUID(), lot_slug: row.slug, expected_lot_version: row.version, check: "COUNT" as const };
    };
    const seedHold = async (): Promise<Seeded> => {
        const seeded = await seedLot();
        await count(seeded, HOLD);
        return seeded;
    };
    /** A plain HOLD of staff that Kepala QC moved to "Hitung 100%". */
    const seedMoved = async (): Promise<Seeded> => {
        const seeded = await seedHold();
        await moveToFullInspection(seeded.slug, await moveRequest(seeded), KEPALA_QC);
        return seeded;
    };
    const activeCounts = async (seeded: Seeded) => (await read(seeded)).row.counts.filter((row) => !row.reversed);

    for (const { origin, seed, at_check } of [{ origin: "a choice of staff", seed: seedOrder, at_check: true }, { origin: "a move by Kepala QC", seed: seedMoved, at_check: false }]) {
        test(`AC35, AB11: ${origin}: staff get 403 without and with each replacement, and nothing is stored`, async () => {
            const seeded = await seed();
            const replacements = [undefined, fortyBoxes(998), RELEASE_HELD, fortyBoxes(1000), fortyBoxes(995), HOLD, { ...HOLD, outcome: "RECHECK" as const }, ORDER, fullCount(998)];

            await expectRefused(seeded, replacements.map((entry) => () => correct(seeded, entry)), FORBIDDEN);

            await expect(correct(seeded)).rejects.toThrow(PERMISSIONS.qc.incomingRelease);
            expect(await activeCounts(seeded)).toMatchObject([{ outcome: "HOLD", full_inspection: { at_check } }]);
        });

        test(`AC35: ${origin}: Kepala QC with the category receive key corrects it without a replacement, and the lot is not counted`, async () => {
            const seeded = await seed();
            await correct(seeded, undefined, KEPALA_QC);
            expect(await activeCounts(seeded)).toEqual([]);
            expect(await quantityOf(seeded)).toEqual(WAITING);
            await count(seeded, fortyBoxes(1000));
        });

        test(`AC35: ${origin}: Kepala QC with the category receive key replaces it with a Release of 998`, async () => {
            const seeded = await seed();
            await correct(seeded, fortyBoxes(998), KEPALA_QC);
            expect(await activeCounts(seeded)).toMatchObject([{ outcome: "RELEASED", actual_qty: 998, full_count: false }]);
            expect(await quantityOf(seeded)).toEqual({ accepted: 998, hold: 998, counted: true, open: 2 });
        });
    }

    test("AC35, AB11: the route answers 403 to staff who also hold qc:incoming:correct, and 201 to Kepala QC", async () => {
        const seeded = await seedOrder();
        const path = `${BASE}/${seeded.slug}/corrections`;
        const staff = await token([...STAFF_KEYS, PERMISSIONS.qc.incomingCorrect]);
        const before = await savedStateOf(seeded);
        for (const entry of [undefined, fortyBoxes(998)]) {
            const res = await send(staff, "POST", path, await correctionFor(seeded, entry));
            expect([res.status, await res.json()]).toMatchObject([403, { code: "FORBIDDEN" }]);
        }
        expect(await savedStateOf(seeded)).toEqual(before);

        const res = await send(await token([...STAFF_KEYS, PERMISSIONS.qc.incomingRelease]), "POST", path, await correctionFor(seeded, fortyBoxes(998)));

        expect(res.status).toBe(201);
        const answer = ResponseQCIncomingSchema.parse(((await res.json()) as { data: unknown }).data);
        expect(answer.items![0]!.lots[0]!.counts.at(-1)).toMatchObject({ outcome: "RELEASED", actual_qty: 998 });
    });

    test("staff still correct a plain HOLD, with and without a new count, also after a corrected HOLD with an order", async () => {
        const seeded = await seedHold();
        await correct(seeded, HOLD);
        await correct(seeded);
        await count(seeded, ORDER);
        await correct(seeded, HOLD, KEPALA_QC);
        await correct(seeded, fortyBoxes(998));
        expect(await activeCounts(seeded)).toMatchObject([{ outcome: "RELEASED", actual_qty: 998 }]);
    });

    test("staff still correct a full count and a Release without a result; the order that opens again needs the key", async () => {
        const seeded = await seedMoved();
        await count(seeded, fullCount(995));
        await correct(seeded, fullCount(996));
        await correct(seeded);
        await count(seeded, RELEASE_HELD, KEPALA_QC);
        await correct(seeded);
        expect(await activeCounts(seeded)).toMatchObject([{ outcome: "HOLD", full_inspection: { at_check: false } }]);
        await expectRefused(seeded, [() => correct(seeded), () => correct(seeded, fortyBoxes(998))], FORBIDDEN);
    });

    test("the state checks go first: an old lot version, a corrected HOLD, and a HOLD that is not the newest count", async () => {
        const seeded = await seedOrder();
        const request = await correctionFor(seeded, fortyBoxes(998));
        const old = { ...request, count_items: [{ ...request.count_items![0], expected_lot_version: request.count_items![0].expected_lot_version - 1 }] as [CountItem] };
        await expectRefused(seeded, [() => incomingService.correct(seeded.slug, old, STAFF)], STALE);
        const held = request.source_event_slug;
        const correctHeld = async () => incomingService.correct(seeded.slug, { ...(await correctionFor(seeded)), source_event_slug: held }, STAFF);
        await count(seeded, fullCount(995));
        await expectRefused(seeded, [correctHeld], STATE_INVALID);
        await correct(seeded);
        await correct(seeded, fortyBoxes(998), KEPALA_QC);
        await expectRefused(seeded, [correctHeld], STATE_INVALID);
    });

    test("S11: a resend returns the first result: of Kepala QC after the key is gone, and of staff after a move of the new HOLD", async () => {
        const ordered = await seedOrder();
        const release = await correctionFor(ordered, fortyBoxes(998));
        const plain = await seedHold();
        const newHold = await correctionFor(plain, HOLD);
        const first = [await incomingService.correct(ordered.slug, release, KEPALA_QC), await incomingService.correct(plain.slug, newHold, STAFF)];
        await moveToFullInspection(plain.slug, await moveRequest(plain), KEPALA_QC);
        const before = [await savedStateOf(ordered), await savedStateOf(plain)];

        const again = [await incomingService.correct(ordered.slug, release, STAFF), await incomingService.correct(plain.slug, newHold, STAFF)];

        expect(first.map((answer) => answer.replayed)).toEqual([false, false]);
        expect(again).toEqual(first.map(({ incoming }) => ({ incoming, replayed: true })));
        expect([await savedStateOf(ordered), await savedStateOf(plain)]).toEqual(before);
    });

    test("T07: ten parallel sends of one correction by Kepala QC have one effect", async () => {
        const seeded = await seedMoved();
        const request = await correctionFor(seeded, fortyBoxes(998));
        const answers = await Promise.all(Array.from({ length: 10 }, () => incomingService.correct(seeded.slug, request, KEPALA_QC)));
        expect(answers.filter((answer) => !answer.replayed)).toHaveLength(1);
        expect(await savedStateOf(seeded)).toMatchObject({ accepted: 998, hold: 998, open: 2, counts: 2, orders: 1, corrections: 1 });
    });

    test("T07, D14: the move first: the correction of staff gets STALE_VERSION, and 403 with the new versions", async () => {
        for (const entry of [undefined, fortyBoxes(998)]) {
            const seeded = await seedHold();
            const [order, correction] = [await moveRequest(seeded), await correctionFor(seeded, entry)];

            const answers = await inOrder(
                { id: seeded.id }, () => moveToFullInspection(seeded.slug, order, KEPALA_QC), () => incomingService.correct(seeded.slug, correction, STAFF),
            );

            expect(answers).toEqual(["saved", "STALE_VERSION"]);
            expect(await activeCounts(seeded)).toMatchObject([{ outcome: "HOLD", full_inspection: { at_check: false } }]);
            await expectRefused(seeded, [() => correct(seeded, entry)], FORBIDDEN);
        }
    });

    test("T07, D14: the correction of staff first: the move gets STALE_VERSION, and no order is stored", async () => {
        for (const entry of [undefined, fortyBoxes(998)]) {
            const seeded = await seedHold();
            const [order, correction] = [await moveRequest(seeded), await correctionFor(seeded, entry)];

            const answers = await inOrder(
                { id: seeded.id }, () => incomingService.correct(seeded.slug, correction, STAFF), () => moveToFullInspection(seeded.slug, order, KEPALA_QC),
            );

            expect(answers).toEqual(["saved", "STALE_VERSION"]);
            expect(await prisma.qCFullInspection.count({ where: { count: { lot_id: seeded.lot_ids[0]! } } })).toBe(0);
        }
    });
});

describe("a count of 0 while a quality HOLD is open (A6, AC32, N11)", () => {
    test("an ordinary count, a Hold, a Cek ulang, and the choice are refused with 400 that names the Hold", async () => {
        const seeded = await seedLot();
        await holdQuality(seeded);
        const { ba_number } = await prisma.qCDecision.findFirstOrThrow({ where: { lot_id: seeded.lot_ids[0]! } });
        const zero = fortyBoxes(0);
        const entries: Entry[] = [zero, { ...zero, outcome: "HOLD" }, { ...zero, outcome: "RECHECK" }, { ...zero, outcome: "HOLD", full_inspection: true }];
        await expectRefused(seeded, entries.flatMap((entry) => ROLES.map((actor) => () => count(seeded, entry, actor))), STATE_INVALID);
        await expect(count(seeded, zero)).rejects.toThrow(ba_number!);
        await count(seeded, fortyBoxes(998));
    });

    test("a full count of 0 is refused, and so is a new count of 0 in a correction", async () => {
        const seeded = await seedOrder();
        await holdQuality(seeded);
        await expectRefused(seeded, [() => count(seeded, fullCount(0))], STATE_INVALID);
        await count(seeded, fullCount(995));
        await expectRefused(seeded, [() => correct(seeded, fullCount(0))], STATE_INVALID);
    });

    test("a Release of a held 0 by Kepala QC and an ordinary replacement of 0 are refused", async () => {
        const held = await seedLot();
        await count(held, { ...fortyBoxes(0), outcome: "HOLD" });
        await holdQuality(held);
        await expectRefused(held, [() => count(held, { ...fortyBoxes(0), release_reason: "Barang tidak ada" }, KEPALA_QC)], STATE_INVALID);

        const released = await seedLot();
        await count(released, fortyBoxes(998));
        await holdQuality(released);
        await expectRefused(released, [() => correct(released, fortyBoxes(0))], STATE_INVALID);
    });

    test("without that Hold a count of 0 is saved: a new lot, a corrected Hold, and a full count", async () => {
        const fresh = await seedLot();
        await count(fresh, fortyBoxes(0));
        expect(await quantityOf(fresh)).toMatchObject({ accepted: 0, hold: 0, counted: true });

        const corrected = await seedLot();
        await holdQuality(corrected);
        const { slug } = await prisma.qCDecision.findFirstOrThrow({ where: { lot_id: corrected.lot_ids[0]! } });
        await correctDecisionOf(corrected, slug);
        await count(corrected, fortyBoxes(0));
        expect(await quantityOf(corrected)).toMatchObject({ accepted: 0, counted: true });

        const full = await seedOrder();
        await count(full, fullCount(0));
        expect(await quantityOf(full)).toMatchObject({ accepted: 0, counted: true });
    });
});

test("M1: for a lot at an FG warehouse the audit event of a full count and of its correction keeps the paired FG beside full_count", async () => {
    const s = await seedDirectScenario();
    await receiveInDirectFlow(s, [{ index: 1, qty: 50 }]);
    await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: s.incoming.slug } }, data: { uom_snapshot: "PCS" } });
    const { id: lotId } = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: s.incoming.slug } } });
    const lotOf = async () => {
        const view = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
        return { view, row: view.items!.flatMap((item) => item.lots)[0]! };
    };
    /** 50 in 10 boxes of 5; the first box holds the difference. */
    const tenBoxes = (counted: number, opened: number): Entry => ({
        box_lines: [{ box_content_qty: 5, box_count: 10, has_remainder_box: false }], opened_box_count: opened, findings: [{ line_position: 1, box_count: 1, content_qty: counted - 45 }],
    });
    const minimum = summarizeCountBoxes([{ position: 1, box_content_qty: 5, box_count: 10, remainder_qty: null, findings: [] }], 50).minimum_opened_box_count;
    const entries: Entry[] = [{ ...tenBoxes(48, minimum), outcome: "HOLD", full_inspection: true }, { ...tenBoxes(47, 10), full_count: true }];
    for (const entry of entries) {
        const { view, row } = await lotOf();
        await incomingService.recordCounts(s.incoming.slug, countBody(view, [boxEntry(row, entry)]), STAFF);
    }
    const { view, row } = await lotOf();
    await incomingService.correct(s.incoming.slug, {
        expected_version: view.version, expected_po_version: view.po.version, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT",
        source_event_slug: row.counts.at(-1)!.slug, reason: "Salah hitung", count_items: [boxEntry(row, { ...tenBoxes(46, 10), full_count: true })],
    }, STAFF);

    const events = await prisma.qCAuditEvent.findMany({
        where: { lot_id: lotId, event_type: { in: ["INCOMING_COUNTED", "INCOMING_CORRECTED"] }, posting_group_id: { not: null } }, select: { event_type: true, payload: true },
    });
    const paired_fgs = { [lotId]: s.ktFgId };
    expect(events).toHaveLength(3);
    expect(events.filter((event) => event.event_type === "INCOMING_CORRECTED")).toMatchObject([{ payload: { kind: "COUNT", delta_qty: "3.00", paired_fgs } }]);
    const counted = events.filter((event) => event.event_type === "INCOMING_COUNTED");
    for (const delta_qty of ["-3.00", "-4.00"]) {
        expect(counted.filter((event) => (event.payload as { delta_qty?: string }).delta_qty === delta_qty)).toMatchObject([{ payload: { outcome: "RELEASED", full_count: true, paired_fgs } }]);
    }
});

describe("replay, request hash, and races (S11, D14, N17)", () => {
    test("AB3: a resend replays the first answer; another account with the old versions gets 409 STALE_VERSION", async () => {
        const seeded = await seedOrder();
        const request = await requestFor(seeded, fullCount(995));
        const first = await sendAs(seeded, request, STAFF);
        const before = await savedStateOf(seeded);
        expect(await sendAs(seeded, request, STAFF)).toEqual({ incoming: first.incoming, replayed: true });
        expect(await refusalOf(sendAs(seeded, request, SYSTEM_ACTOR))).toMatchObject(STALE);
        expect(await savedStateOf(seeded)).toEqual(before);
    });

    test("AB3: two users save a full count at the same time: one is stored, the other gets STALE_VERSION", async () => {
        const seeded = await seedOrder();
        const requests = [await requestFor(seeded, fullCount(995)), await requestFor(seeded, fullCount(996))];
        const holder = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${seeded.slug} FOR UPDATE`; });
        const settled = Promise.allSettled([sendAs(seeded, requests[0]!, STAFF), sendAs(seeded, requests[1]!, SYSTEM_ACTOR)]);
        await waitForLockWaiters(2);
        await holder.release();

        const results = await settled;

        expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
        expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: STALE });
        expect((await countsOf(seeded)).filter((row) => row.full_count)).toHaveLength(1);
    });

    test("ten parallel sends of the choice, of the full count, and of its correction each have one effect", async () => {
        const seeded = await seedLot();
        const once = async (call: () => ReturnType<typeof incomingService.recordCounts>) => {
            const answers = await Promise.all(Array.from({ length: 10 }, call));
            const first = answers.filter((answer) => !answer.replayed);
            expect(first).toHaveLength(1);
            for (const answer of answers) expect(answer.incoming).toEqual(first[0]!.incoming);
        };
        const choice = await requestFor(seeded, ORDER);
        await once(() => sendAs(seeded, choice, STAFF));
        const result = await requestFor(seeded, fullCount(995));
        await once(() => sendAs(seeded, result, STAFF));
        const correction = await correctionFor(seeded, fullCount(996));
        await once(() => incomingService.correct(seeded.slug, correction, STAFF));
        expect(await savedStateOf(seeded)).toMatchObject({ accepted: 996, hold: 996, open: 4, counts: 3, orders: 1, corrections: 1 });
    });

    test("AB9: the same key with or without full_inspection or full_count is 409, also in the replacement of a correction", async () => {
        const seeded = await seedLot();
        const without = (item: CountItem): CountItem => {
            const { full_inspection: _order, full_count: _full, ...rest } = item;
            return rest;
        };
        const plain = await requestFor(seeded, HOLD);
        await sendAs(seeded, plain, STAFF);
        expect(await refusalOf(sendAs(seeded, { ...plain, count_items: [{ ...plain.count_items[0], full_inspection: true }] }, STAFF))).toMatchObject(CONFLICT);
        for (const entry of [ORDER, fullCount(995)]) {
            const request = await requestFor(seeded, entry);
            await sendAs(seeded, request, STAFF);
            expect(await refusalOf(sendAs(seeded, { ...request, count_items: [without(request.count_items[0])] }, STAFF))).toMatchObject(CONFLICT);
        }
        const correction = await correctionFor(seeded, fullCount(996));
        await incomingService.correct(seeded.slug, correction, STAFF);
        const changed = { ...correction, count_items: [without(correction.count_items![0])] as [CountItem] };
        expect(await refusalOf(incomingService.correct(seeded.slug, changed, STAFF))).toMatchObject(CONFLICT);
    });

    test("AB9: a correction with a new Hold: the same key with only full_inspection added is 409; the same key of another account is a new request", async () => {
        const seeded = await seedLot();
        await count(seeded, fortyBoxes(998));
        const correction = await correctionFor(seeded, HOLD);
        await incomingService.correct(seeded.slug, correction, STAFF);
        const ordered = { ...correction, count_items: [{ ...correction.count_items![0], full_inspection: true }] as [CountItem] };

        await expectRefused(seeded, [() => incomingService.correct(seeded.slug, ordered, STAFF)], CONFLICT);
        await expectRefused(seeded, [() => incomingService.correct(seeded.slug, correction, SYSTEM_ACTOR)], STALE);
    });

    /** Gives the stored answer of one key the shape from before this change, and returns the stored hash. */
    const makeOlder = async (key: string): Promise<string> => {
        const event = await prisma.qCAuditEvent.findFirstOrThrow({ where: { idempotency_key: key } });
        const text = JSON.stringify(event.payload, (name, value: unknown) => (["full_count", "full_inspection", "checked_qty", "recheck_reason"].includes(name) ? undefined : value));
        expect(text).not.toMatch(/full_count|"full_inspection"/);
        await prisma.qCAuditEvent.update({ where: { id: event.id }, data: { payload: JSON.parse(text) as Prisma.InputJsonValue } });
        return event.request_hash!;
    };
    /** The literal item of a request from before this change. */
    const olderItem = (seeded: Seeded, version: number, content: string) => ({
        lot_slug: seeded.lot_slugs[0]!, expected_lot_version: version, box_lines: [{ box_content_qty: "25.00", box_count: 40, has_remainder_box: false }], opened_box_count: 8,
        findings: [{ line_position: 1, box_count: 1, content_qty: content }], weights: [], over_receipt_reason: null, confirm_over_tolerance: false, outcome: "RELEASED",
    });

    test("a count and a correction from before this change replay their first answer without a second posting", async () => {
        const seeded = await seedLot();
        const older = await requestFor(seeded, fortyBoxes(998));
        await sendAs(seeded, older, STAFF);
        const versions = ({ expected_version, expected_po_version }: { expected_version: number; expected_po_version: number }) => ({ expected_version, expected_po_version });
        expect(await makeOlder(older.idempotency_key)).toBe(qcRequestHash({ slug: seeded.slug, ...versions(older), items: [olderItem(seeded, older.count_items[0].expected_lot_version, "23.00")] }));
        const correction = await correctionFor(seeded, fortyBoxes(997));
        await incomingService.correct(seeded.slug, correction, STAFF);
        expect(await makeOlder(correction.idempotency_key)).toBe(qcRequestHash({
            slug: seeded.slug, ...versions(correction), correction_kind: "COUNT", source_event_slug: correction.source_event_slug, reason: "Salah hitung",
            count_items: [olderItem(seeded, correction.count_items![0].expected_lot_version, "22.00")],
        }));
        const before = await savedStateOf(seeded);

        const answers = [await sendAs(seeded, older, STAFF), await incomingService.correct(seeded.slug, correction, STAFF)];

        expect(answers.map(({ replayed, incoming }) => [replayed, incoming.items![0]!.lots[0]!.accepted_qty])).toEqual([[true, 998], [true, 997]]);
        expect(await savedStateOf(seeded)).toEqual(before);
    });
});

test("N13: counts at one frozen clock time are 1 ms apart, also after a corrected one", async () => {
    const seeded = await seedLot();
    setSystemTime(new Date(`${jakartaDate()}T05:00:00.000Z`));
    try {
        await count(seeded, HOLD);
        await count(seeded, ORDER);
        await count(seeded, fullCount(995));
        await correct(seeded, fullCount(996));
    } finally {
        setSystemTime();
    }

    const rows = await countsOf(seeded);
    const start = rows[0]!.created_at.getTime();
    expect(rows.map((row) => [Number(row.actual_qty), row.full_count, row.created_at.getTime() - start])).toEqual([[998, false, 0], [998, false, 1], [995, true, 2], [996, true, 3]]);
});

test("D09: the detail of one lot and of three lots with an order reads with the same number of statements", async () => {
    const one = await seedOrder();
    const three = await seedLot([1000, 1000, 1000]);
    for (const lot of [0, 1, 2]) await count(three, ORDER, STAFF, lot);
    const statements = (seeded: Seeded) => statementsOf(() => incomingService.detail(seeded.slug, SYSTEM_ACTOR));

    expect(await statements(three)).toBe(await statements(one));
    const view = await incomingService.detail(three.slug, SYSTEM_ACTOR);
    expect(view.items![0]!.lots.map((lot) => lot.counts.at(-1)!.full_inspection?.at_check)).toEqual([true, true, true]);
});
