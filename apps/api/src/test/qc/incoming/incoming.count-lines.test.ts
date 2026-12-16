import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import prisma from "../../../config/prisma.js";
import type { CountItemInput } from "../../../modules/application/qc/incoming/internal/incoming-count-posting.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { day, seedShipment } from "../../purchase/tracking/tracking.fixture.js";
import { balanceOf, jakartaDate, jakartaPeriod, saveShipmentDocuments, SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    cleanupCoverage,
    coverageOf,
    incomingOf,
    raceBehindPoLock,
    receivePhysical,
    seedCountPo,
    seedCoverageWarehouse,
    type IncomingView,
} from "./incoming.coverage.fixture.js";
import { boxEntry, countBody } from "./incoming.count-body.fixture.js";

// bun run --cwd apps/api test src/test/qc/incoming/incoming.count-lines.test.ts
// The count of a lot from its boxes (docs/modules/qc/lot-inspection). Setup P: PO 9.000 KARTU GARANSI in PCS with the
// shipments Udara 1.800 and Laut 7.200, both with the rule DIRECT: the goods stand as GOOD in the destination warehouse.
beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);

type Entry = Omit<CountItemInput, "lot_slug" | "expected_lot_version">;
type Po = Awaited<ReturnType<typeof seedCountPo>>;

const line = (box_count: number, box_content_qty: number, has_remainder_box = false) => ({ box_count, box_content_qty, has_remainder_box });
const weight = (weight_qty: number, is_remainder_box = false) => ({ line_position: 1, weight_qty, is_remainder_box });
const finding = (content_qty: number, box_count = 1, line_position = 1) => ({ line_position, box_count, content_qty });

/** One shipment with its documents, not received yet. The Incoming keeps the rule DIRECT of every new shipment. */
const arrive = async (po: Po, qty: number, warehouse: string, unit = "PCS"): Promise<string> => {
    const reference = `SJ-${crypto.randomUUID().slice(0, 6)}`;
    const shipment = await seedShipment(po, { reference, shipped_on: day("2026-11-10"), items: [{ index: 0, qty }] });
    const { arrival } = await saveShipmentDocuments(po.po_slug, shipment.slug, { destination_warehouse_slug: warehouse, sj_number: reference, sj_date: jakartaDate() });
    await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: arrival.qc_incoming.slug } }, data: { uom_snapshot: unit } });
    return arrival.qc_incoming.slug;
};

const receivedLotOf = async (input: { ordered?: number; received: number; unit?: string }) => {
    const po = await seedCountPo(input.ordered ?? input.received);
    const warehouse = await seedCoverageWarehouse();
    const slug = await arrive(po, input.received, warehouse, input.unit);
    await receivePhysical(po, slug, input.received);
    return { po, warehouse, slug };
};

const inputOf = (current: IncomingView, entry: Entry) => countBody(current, [boxEntry(current.items![0]!.lots[0]!, entry)]);
const count = async (slug: string, entry: Entry): Promise<IncomingView> =>
    (await incomingService.recordCounts(slug, inputOf(await incomingOf(slug), entry), SYSTEM_ACTOR)).incoming;

/** The stored count of the first lot with its lines, in plain numbers. */
const storedCount = async (slug: string) => {
    const row = await prisma.qCCount.findFirstOrThrow({
        where: { lot: { incoming: { slug } } },
        orderBy: { created_at: "desc" },
        include: { box_lines: { orderBy: { position: "asc" }, include: { findings: { orderBy: { position: "asc" } } } } },
    });
    return {
        actual: row.actual_qty.toNumber(),
        expected: row.expected_qty.toNumber(),
        delta: row.delta_qty.toNumber(),
        reason: row.reason,
        opened: row.opened_box_count,
        minimum: row.minimum_opened_box_count,
        opened_reason: row.opened_box_reason,
        lines: row.box_lines.map((stored) => [stored.box_count, stored.box_content_qty.toNumber(), stored.remainder_qty?.toNumber() ?? null]),
        findings: row.box_lines.flatMap((stored) => stored.findings.map((found) =>
            [stored.position, found.box_count, found.content_qty.toNumber(), found.tolerance_qty?.toNumber() ?? null, found.is_remainder_box])),
    };
};

/** What a refused count must leave as it was. */
const stateOf = async (po: Po, slug: string) => ({
    counts: await prisma.qCCount.count({ where: { lot: { incoming: { slug } } } }),
    lines: await prisma.qCCountBoxLine.count({ where: { count: { lot: { incoming: { slug } } } } }),
    movements: await prisma.stockMovement.count({ where: { entity_id: po.rm_ids[0]! } }),
    received: (await coverageOf(po)).supplier_received_qty.toNumber(),
    lot: await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug } }, select: { accepted_qty: true, counted_at: true, version: true } }),
});

const goodOf = async (po: Po, warehouseSlug: string) => {
    const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: warehouseSlug }, select: { id: true } });
    return balanceOf(po.rm_ids[0]!, warehouse.id, "GOOD", jakartaPeriod());
};

const fieldIssue = (...path: Array<string | number>) => ({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["count_items", 0, ...path] }] });
const REASON_FIELD = fieldIssue("over_receipt_reason");

describe("the server computes the quantity from the boxes (BR1-BR8, S10)", () => {
    test("AC1: 300 box @ 30 with 19 opened gives 9.000 and no difference", async () => {
        const { slug } = await receivedLotOf({ received: 9000 });

        const incoming = await count(slug, { box_lines: [line(300, 30)], opened_box_count: 19 });

        expect(incoming.items![0]!.lots[0]).toMatchObject({ received_qty: 9000, accepted_qty: 9000 });
        expect(await storedCount(slug)).toEqual({
            actual: 9000, expected: 9000, delta: 0, reason: null, opened: 19, minimum: 19, opened_reason: null, lines: [[300, 30, null]], findings: [],
        });
    });

    test("AC2: two contents, 100 box @ 30 and 20 box @ 50 with one box @ 48, give 3.998", async () => {
        const { slug } = await receivedLotOf({ received: 4000 });

        await count(slug, { box_lines: [line(100, 30), line(20, 50)], opened_box_count: 12, findings: [finding(48, 1, 2)] });

        expect(await storedCount(slug)).toMatchObject({
            actual: 3998, delta: -2, lines: [[100, 30, null], [20, 50, null]], findings: [[2, 1, 48, null, false]],
        });
    });

    test("AC4: one box @ 28 and one box @ 31 give 8.999 without a typed reason; the stock and the coverage follow", async () => {
        const { po, warehouse, slug } = await receivedLotOf({ received: 9000 });

        await count(slug, { box_lines: [line(300, 30)], opened_box_count: 19, findings: [finding(28), finding(31)] });

        expect(await storedCount(slug)).toMatchObject({ actual: 8999, delta: -1, reason: null, findings: [[1, 1, 28, null, false], [1, 1, 31, null, false]] });
        expect(await goodOf(po, warehouse)).toBe(8999);
        expect((await coverageOf(po)).open_qty.toNumber()).toBe(1);
    });

    test("AC6: 34 box @ 30 of 1.000 stores the box sisa with the remainder 10", async () => {
        const { slug } = await receivedLotOf({ received: 1000 });

        await count(slug, { box_lines: [line(34, 30, true)], opened_box_count: 7 });

        expect(await storedCount(slug)).toMatchObject({ actual: 1000, delta: 0, lines: [[34, 30, 10]] });
    });

    test("a box sisa without a remainder gives 422 at its field", async () => {
        const { po, slug } = await receivedLotOf({ received: 900 });
        const before = await stateOf(po, slug);

        await expect(count(slug, { box_lines: [line(30, 30, true)], opened_box_count: 7 })).rejects.toMatchObject(fieldIssue("box_lines", 0, "has_remainder_box"));
        expect(await stateOf(po, slug)).toEqual(before);
    });

    test("a quantity above 1.000.000.000 gives 422 at the lines, also with the confirmation and a reason", async () => {
        const { slug } = await receivedLotOf({ received: 900 });

        await expect(count(slug, {
            box_lines: [line(2, 1_000_000_000)], opened_box_count: 2, over_receipt_reason: "Salah ketik", confirm_over_tolerance: true,
        })).rejects.toMatchObject(fieldIssue("box_lines"));
    });
});

describe("the number of opened boxes (BR9, BR10)", () => {
    test("AC11, AB6: 16 of 240 boxes without a reason gives 422; with a reason the count keeps 16 of 17", async () => {
        const { po, slug } = await receivedLotOf({ received: 7200 });
        const before = await stateOf(po, slug);

        await expect(count(slug, { box_lines: [line(240, 30)], opened_box_count: 16 })).rejects.toMatchObject(fieldIssue("opened_box_reason"));
        expect(await stateOf(po, slug)).toEqual(before);

        await count(slug, { box_lines: [line(240, 30)], opened_box_count: 16, opened_box_reason: "Forklift rusak" });
        expect(await storedCount(slug)).toMatchObject({ opened: 16, minimum: 17, opened_reason: "Forklift rusak" });
    });

    test("a reason that the minimum does not need is not stored", async () => {
        const { slug } = await receivedLotOf({ received: 7200 });

        await count(slug, { box_lines: [line(240, 30)], opened_box_count: 17, opened_box_reason: "Forklift rusak" });

        expect(await storedCount(slug)).toMatchObject({ opened: 17, opened_reason: null });
    });
});

describe("a lot in KG is weighed (BR16-BR19)", () => {
    const weighed = (last: number) => ({ box_lines: [line(20, 25)], opened_box_count: 6, weights: [25, 25, 25, 25, 25, last].map((value) => weight(value)) });

    for (const { last, actual } of [{ last: 24.7, actual: 499.7 }, { last: 25.4, actual: 500.4 }, { last: 24.75, actual: 500 }]) {
        test(`AC20: one box of ${last} KG gives ${actual} and stores T 0,25`, async () => {
            const { slug } = await receivedLotOf({ ordered: 600, received: 500, unit: "KG" });

            await count(slug, weighed(last));

            const stored = await storedCount(slug);
            expect(stored.actual).toBe(actual);
            expect(stored.findings).toHaveLength(6);
            expect(stored.findings.at(-1)).toEqual([1, 1, last, 0.25, false]);
        });
    }

    test("AC57: one box sisa of 9,9 KG within T 0,15 counts as 10", async () => {
        const { slug } = await receivedLotOf({ received: 10, unit: "KG" });

        await count(slug, { box_lines: [line(1, 25, true)], opened_box_count: 1, weights: [weight(9.9, true)] });

        expect(await storedCount(slug)).toMatchObject({ actual: 10, delta: 0, lines: [[1, 25, 10]], findings: [[1, 1, 9.9, 0.15, true]] });
    });

    test("BR16: a weight in a PCS lot, a finding in a KG lot, and a missing weight give 422 at their list", async () => {
        const pieces = await receivedLotOf({ received: 500, unit: "pcs" });
        const kilos = await receivedLotOf({ received: 500, unit: "kg" });

        await expect(count(pieces.slug, weighed(25))).rejects.toMatchObject(fieldIssue("weights"));
        await expect(count(kilos.slug, { box_lines: [line(20, 25)], opened_box_count: 0, opened_box_reason: "Timbangan rusak", findings: [finding(24)] }))
            .rejects.toMatchObject(fieldIssue("findings"));
        await expect(count(kilos.slug, { box_lines: [line(20, 25)], opened_box_count: 6 })).rejects.toMatchObject(fieldIssue("weights"));
        expect((await stateOf(kilos.po, kilos.slug)).counts).toBe(0);
    });
});

describe("a surplus (BR22-BR25)", () => {
    const udara62: Entry = { box_lines: [line(62, 30)], opened_box_count: 9 };

    test("AC23, AC24: with Laut on the way, 62 box @ 30 needs a typed reason; with it GOOD rises by 60", async () => {
        const { po, warehouse, slug } = await receivedLotOf({ ordered: 9000, received: 1800 });
        await arrive(po, 7200, warehouse);
        const before = await stateOf(po, slug);

        await expect(count(slug, udara62)).rejects.toMatchObject(REASON_FIELD);
        expect(await stateOf(po, slug)).toEqual(before);

        await count(slug, { ...udara62, over_receipt_reason: "Supplier mengirim lebih" });
        expect(await storedCount(slug)).toMatchObject({ actual: 1860, expected: 1800, delta: 60 });
        expect(await goodOf(po, warehouse)).toBe(1860);
        const correction = await prisma.purchaseReceiptQuantityCorrection.findFirstOrThrow({ where: { po_id: po.po_id } });
        expect([correction.delta_qty.toNumber(), correction.over_receipt_reason]).toEqual([60, "Supplier mengirim lebih"]);
    });

    test("AC25: without Laut the same count needs no reason", async () => {
        const { po, slug } = await receivedLotOf({ ordered: 9000, received: 1800 });

        await count(slug, udara62);

        expect((await coverageOf(po)).open_qty.toNumber()).toBe(7140);
    });

    test("AC27, AB2: 72.000 of 7.200 without the confirmation is refused with both quantities and stores no idempotency record", async () => {
        const { po, warehouse, slug } = await receivedLotOf({ ordered: 9000, received: 7200 });
        const before = await stateOf(po, slug);
        const input = inputOf(await incomingOf(slug), { box_lines: [line(2400, 30)], opened_box_count: 50, over_receipt_reason: "Supplier mengirim lebih" });

        await expect(incomingService.recordCounts(slug, input, SYSTEM_ACTOR)).rejects.toMatchObject({
            statusCode: 422, code: "QC_COUNT_CONFIRMATION_REQUIRED", details: { received_qty: 7200, counted_qty: 72_000 },
        });
        expect(await stateOf(po, slug)).toEqual(before);

        // The same key with the confirmation is a new request, not a conflict (plan N6).
        const confirmed = { ...input, count_items: [{ ...input.count_items[0], confirm_over_tolerance: true }] as typeof input.count_items };
        expect((await incomingService.recordCounts(slug, confirmed, SYSTEM_ACTOR)).replayed).toBe(false);
        expect(await goodOf(po, warehouse)).toBe(72_000);
    });

    test("exactly 110% of Jumlah diterima needs no confirmation", async () => {
        const { slug } = await receivedLotOf({ ordered: 9000, received: 1800 });

        await count(slug, { box_lines: [line(66, 30)], opened_box_count: 10 });

        expect(await storedCount(slug)).toMatchObject({ actual: 1980 });
    });

    test("AB4: two parallel surplus counts of one PO item; the second one reads the committed remainder", async () => {
        // PO 9.060: Udara 1.800 and Laut 7.200 are received, so 60 is left. Each count has a surplus of 60.
        const { po, warehouse, slug: udara } = await receivedLotOf({ ordered: 9060, received: 1800 });
        const laut = await arrive(po, 7200, warehouse);
        await receivePhysical(po, laut, 7200);
        const laut242: Entry = { box_lines: [line(242, 30)], opened_box_count: 17 };
        const [udaraView, lautView] = [await incomingOf(udara), await incomingOf(laut)];

        const [first, second] = await raceBehindPoLock(
            po.po_id,
            () => incomingService.recordCounts(udara, inputOf(udaraView, udara62), SYSTEM_ACTOR),
            () => incomingService.recordCounts(laut, inputOf(lautView, laut242), SYSTEM_ACTOR),
        );

        expect(first.ok).toBe(true);
        expect(second).toMatchObject({ ok: false, error: { statusCode: 409, code: "STALE_VERSION" } });
        await expect(count(laut, laut242)).rejects.toMatchObject(REASON_FIELD);
        await count(laut, { ...laut242, over_receipt_reason: "Supplier mengirim lebih" });
        expect((await coverageOf(po)).supplier_received_qty.toNumber()).toBe(9120);
        expect(await goodOf(po, warehouse)).toBe(9120);
    });
});

describe("Koreksi Hitung with the box entry (BR14, BR22, AB8)", () => {
    const nine: Entry = { box_lines: [line(300, 30)], opened_box_count: 19 };
    const correctionOf = (counted: IncomingView, entry: Entry | null): incomingService.CorrectIncomingInput => {
        const lot = counted.items![0]!.lots[0]!;
        return {
            expected_version: counted.version, expected_po_version: counted.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: lot.counts.at(-1)!.slug, reason: "Salah hitung",
            ...(entry && { count_items: [boxEntry(lot, entry)] }),
        };
    };
    const correct = async (counted: IncomingView, entry: Entry | null): Promise<IncomingView> =>
        (await incomingService.correct(counted.slug, correctionOf(counted, entry), SYSTEM_ACTOR)).incoming;

    test("AC15: the count of AC4 corrected to 300 box @ 30 gives 9.000, and both counts stay with their lines", async () => {
        const { po, warehouse, slug } = await receivedLotOf({ received: 9000 });
        const counted = await count(slug, { ...nine, findings: [finding(28), finding(31)] });

        const incoming = await correct(counted, nine);

        expect(incoming.items![0]!.lots[0]!.counts.map((row) => [row.actual_qty, row.reversed])).toEqual([[8999, true], [9000, false]]);
        expect(incoming.items![0]!.lots[0]).toMatchObject({ received_qty: 9000, accepted_qty: 9000 });
        expect(await storedCount(slug)).toMatchObject({ actual: 9000, delta: 0, findings: [] });
        expect(await prisma.qCCountBoxFinding.count({ where: { line: { count: { lot: { incoming: { slug } } } } } })).toBe(2);
        expect(await goodOf(po, warehouse)).toBe(9000);
        expect((await coverageOf(po)).open_qty.toNumber()).toBe(0);
    });

    test("AB8: a lower count after the goods left the destination is refused, and the stock stays at 0 or above", async () => {
        const { po, warehouse, slug } = await receivedLotOf({ received: 9000 });
        const counted = await count(slug, nine);
        const destination = await prisma.warehouse.findUniqueOrThrow({ where: { slug: warehouse }, select: { id: true } });
        await prisma.rMStock.updateMany({ where: { rm_id: po.rm_ids[0]!, location_id: destination.id, stock_condition: "GOOD" }, data: { qty: 10 } });
        const before = await stateOf(po, slug);

        await expect(correct(counted, { box_lines: [line(299, 30)], opened_box_count: 19 })).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await stateOf(po, slug)).toEqual(before);
        expect(await goodOf(po, warehouse)).toBe(10);
        // A lower count that the stock can still give back passes.
        await correct(counted, { ...nine, findings: [finding(20)] });
        expect(await goodOf(po, warehouse)).toBe(0);
    });

    test("BR22: a low count corrected back after another shipment took the PO remainder", async () => {
        // Udara counted 1.770 frees 30; Laut then arrives with those 30 more, so nothing of the PO is left.
        const { po, warehouse, slug } = await receivedLotOf({ ordered: 9000, received: 1800 });
        const counted = await count(slug, { box_lines: [line(59, 30)], opened_box_count: 9 });
        const laut = await arrive(po, 7230, warehouse);
        await receivePhysical(po, laut, 7230);

        const incoming = await correct(await incomingOf(counted.slug), { box_lines: [line(60, 30)], opened_box_count: 9 });

        expect(incoming.items![0]!.lots[0]).toMatchObject({ accepted_qty: 1800 });
        const coverage = await coverageOf(po);
        expect([coverage.supplier_received_qty.toNumber(), coverage.open_qty.toNumber()]).toEqual([9030, 0]);
    });

    test("a replacement without its confirmation or its reason rolls the reversal back", async () => {
        const { po, slug } = await receivedLotOf({ received: 9000 });
        const counted = await count(slug, { ...nine, findings: [finding(28)] });
        const before = await stateOf(po, slug);

        await expect(correct(counted, { box_lines: [line(301, 30)], opened_box_count: 19 })).rejects.toMatchObject(REASON_FIELD);
        await expect(correct(counted, { box_lines: [line(3000, 30)], opened_box_count: 56, over_receipt_reason: "Supplier mengirim lebih" }))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_COUNT_CONFIRMATION_REQUIRED", details: { received_qty: 9000, counted_qty: 90_000 } });

        expect(await stateOf(po, slug)).toEqual(before);
    });
});

describe("the count in the detail (BR12, BR13, BR24, BR43)", () => {
    const lotOf = async (slug: string) => ResponseQCIncomingSchema.parse(JSON.parse(JSON.stringify(await incomingOf(slug)))).items![0]!.lots[0]!;

    test("AC13, AC14: the note names each finding with its effect, and the lines show the typed boxes", async () => {
        const { slug } = await receivedLotOf({ received: 9000 });
        await count(slug, { box_lines: [line(300, 30)], opened_box_count: 19, findings: [finding(28), finding(31)] });

        expect((await lotOf(slug)).counts[0]).toMatchObject({
            opened_box_count: 19, minimum_opened_box_count: 19, opened_box_reason: null, over_receipt_reason: null, reason: null,
            note: "1 box (@ 28, \u22122); 1 box (@ 31, +1)",
            box_lines: [{
                position: 1, box_content_qty: 30, box_count: 300, remainder_qty: null, normal_box_count: 298, average_weight_qty: null, is_average_below: false,
                findings: [
                    { position: 1, box_count: 1, content_qty: 28, tolerance_qty: null, is_remainder_box: false, effect_qty: -2, is_strong_shortage: false },
                    { position: 2, box_count: 1, content_qty: 31, tolerance_qty: null, is_remainder_box: false, effect_qty: 1, is_strong_shortage: false },
                ],
            }],
        });
    });

    test("AC13: a missing box has a note without a finding; a surplus shows its reason", async () => {
        const short = await receivedLotOf({ received: 9000 });
        const over = await receivedLotOf({ received: 9000 });
        await count(short.slug, { box_lines: [line(299, 30)], opened_box_count: 16, opened_box_reason: "Forklift rusak" });
        await count(over.slug, { box_lines: [line(301, 30)], opened_box_count: 19, over_receipt_reason: "Supplier mengirim lebih" });

        expect((await lotOf(short.slug)).counts[0]).toMatchObject({ note: "1 box kurang (\u221230)", opened_box_count: 16, minimum_opened_box_count: 19, opened_box_reason: "Forklift rusak" });
        expect((await lotOf(over.slug)).counts[0]).toMatchObject({ note: "1 box lebih (+30)", over_receipt_reason: "Supplier mengirim lebih" });
    });

    test("a weighed lot keeps the 4 decimals of T, the average, and the box sisa", async () => {
        // Isi 0,50 KG: T is 3% = 0,015 KG. A net weight of 0,49 is within T, and 0,48 is below it.
        const { slug } = await receivedLotOf({ received: 2, unit: "KG" });
        await count(slug, { box_lines: [line(4, 0.5)], opened_box_count: 3, weights: [weight(0.5), weight(0.49), weight(0.48)] });

        const [counted] = (await lotOf(slug)).counts;
        expect(counted).toMatchObject({ actual_qty: 1.98, box_lines: [{ normal_box_count: 3, average_weight_qty: 0.49, is_average_below: true }] });
        expect(counted!.box_lines![0]!.findings.map((found) => [found.content_qty, found.tolerance_qty, found.effect_qty]))
            .toEqual([[0.5, 0.015, 0], [0.49, 0.015, 0], [0.48, 0.015, -0.02]]);
    });

    test("AC24, AC25: the lot shows the PO remainder that its surplus can use, before and after its count", async () => {
        const { po, warehouse, slug } = await receivedLotOf({ ordered: 9000, received: 1800 });
        expect((await lotOf(slug)).surplus_remainder_qty).toBe(7200);
        await count(slug, { box_lines: [line(62, 30)], opened_box_count: 9 });
        // The own surplus of 60 is not a reason to lower what the correction form shows.
        expect((await lotOf(slug)).surplus_remainder_qty).toBe(7200);

        await arrive(po, 7140, warehouse);
        expect((await lotOf(slug)).surplus_remainder_qty).toBe(60);
    });

    test("AC48, BR43: a count from before the release shows its quantity, no lines, and its typed reason as the note", async () => {
        const { slug } = await receivedLotOf({ received: 100 });
        const stored = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug } }, select: { id: true, incoming_id: true } });
        await prisma.qCCount.create({
            data: {
                slug: `qcc-${crypto.randomUUID()}`, incoming_id: stored.incoming_id, lot_id: stored.id, matches_sj: false,
                expected_qty: 100, previous_qty: 100, actual_qty: 98, delta_qty: -2, reason: "Kurang 2", posting_group_id: crypto.randomUUID(),
                occurred_on: new Date(`${jakartaDate()}T00:00:00.000Z`), created_by: SYSTEM_ACTOR.email, created_by_id: SYSTEM_ACTOR.id,
            },
        });

        expect((await lotOf(slug)).counts[0]).toMatchObject({
            actual_qty: 98, note: "Kurang 2", box_lines: [], opened_box_count: null, minimum_opened_box_count: null, opened_box_reason: null, over_receipt_reason: null,
        });
    });
});
