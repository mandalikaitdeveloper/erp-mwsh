import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { receiveAll } from "../penyerahan/penyerahan.fixture.js";
import { attachReceiveDocuments } from "../qc.fixture.js";
import { lotState } from "../qc-flow.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { boxEntry, countBody } from "./incoming.count-body.fixture.js";
import { checkItem, decisionBody, defectItem, NEW_SAMPLE, specialTestItem, type CheckRow, type SpecialTestItem } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, finalRequestOf, finish } from "./incoming.decision-lot.fixture.js";
import { seedWarehouse } from "./incoming.direct.fixture.js";
import { createInput, jakartaDate, seedQcContext, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupPlanIncoming, publishNamedVersion } from "./incoming.sampling-plan.fixture.js";

// `inspection_form` of the detail read on rows that the services wrote (form-templates BR13, BR15-BR22, BR24; flow.md → Results of the
// inspection form; plan 2026-12-22 T12). Every branch of the calculation has its case in @erp/shared inspection-form-calculation.test.ts.
// The lot of AC18: 52.000 pcs received, 52 box @ 1.000 on the Packing List. "Umum AQL 4,0" gives n 315, Ac 21 / Re 22.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(cleanupPlanIncoming);
afterEach(async () => {
    setSystemTime();
    await cleanupPlanIncoming();
});

const RECEIVED = 52_000;
const VISUAL_PLAN = { sample_size: 315, ac: 21, re: 22 };
const SPECIAL_PLAN = { sample_size: 13, ac: 0, re: 1 };
/** QC counts 104 box @ 500, so the boxes of the count and of the Packing List differ. */
const COUNTED_BOXES = 104;
const PACKED_BOXES = 52;
/** The number that the box rule asks for 104 and for 105 boxes. */
const OPENED_BOXES = 12;

const seedReceived = async () => {
    await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
    const ctx = await seedQcContext({ ordered: [RECEIVED] });
    const po_item_slug = ctx.po.po_item_slugs[0]!;
    const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug, delivery_note_qty: RECEIVED }] }), SYSTEM_ACTOR);
    await attachReceiveDocuments(incoming.slug);
    await incomingService.receive(incoming.slug, {
        expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: [{ po_item_slug, received_qty: RECEIVED, supplier_batch: "B-1", packing_lines: [{ box_count: PACKED_BOXES, box_content_qty: 1_000 }] }],
    }, SYSTEM_ACTOR);
    // A lot in pcs of the new flow, as in incoming.count-outcome.test.ts.
    await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: incoming.slug } }, data: { uom_snapshot: "PCS" } });
    await prisma.qCIncoming.update({ where: { slug: incoming.slug }, data: { coverage_rule: "DIRECT" } });
    const { id, slug } = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: incoming.slug } } });
    return { slug: incoming.slug, lotId: id, lot_slugs: [slug] };
};
type Lot = Awaited<ReturnType<typeof seedReceived>>;

const read = async (lot: Lot) => {
    const view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
    return { view, row: view.items![0]!.lots[0]! };
};
const formOf = async (lot: Lot) => (await read(lot)).row.inspection_form;

type CountInput = { outcome?: "HOLD" | "RELEASED"; short?: number; boxes?: number; release_reason?: string; over_receipt_reason?: string };
/** `short` is missing in one box, so the automatic note names it. */
const count = async (lot: Lot, { outcome, short = 0, boxes = COUNTED_BOXES, ...reasons }: CountInput = {}) => {
    const { view, row } = await read(lot);
    const { outcome: _released, ...entry } = boxEntry(row, {
        box_lines: [{ box_content_qty: 500, box_count: boxes, has_remainder_box: false }], opened_box_count: OPENED_BOXES,
        ...(short > 0 && { findings: [{ line_position: 1, box_count: 1, content_qty: 500 - short }] }),
    });
    return incomingService.recordCounts(lot.slug, countBody(view, [{ ...entry, ...(outcome && { outcome }), ...reasons }]), SYSTEM_ACTOR);
};
const check = async (lot: Lot, entry: CheckRow = {}, tests?: (key: string) => SpecialTestItem[]) => {
    const { view, row } = await read(lot);
    return decide(lot, decisionBody(view, [checkItem(row, { ...entry, ...(tests && { special_tests: tests(row.special_plan!.plan_key) }) })]));
};
const issues = (qty: number) => ({ defects: [defectItem(qty, "Tutup bocor")] });
const decideFinal = async (lot: Lot, content: Parameters<typeof finalRequestOf>[1] = {}) => finish(lot, await finalRequestOf(lot, content));
const correctReceipt = async (lot: Lot) => {
    const { view } = await read(lot);
    await incomingService.correct(lot.slug, {
        expected_version: view.version, expected_po_version: view.po.version, idempotency_key: crypto.randomUUID(), correction_kind: "RECEIVE",
        source_event_slug: lot.lot_slugs[0]!, reason: "Salah terima",
    }, SYSTEM_ACTOR);
};

describe("the form exists (BR13, BR24)", () => {
    test("AC16: a received lot has no form, and a released count gives one without a quality result", async () => {
        const lot = await seedReceived();
        expect(await formOf(lot)).toBeNull();

        await count(lot);

        expect(await formOf(lot)).toEqual({
            quantity: { result: "MATCH", difference_qty: 0, is_hold: false }, visual_test: null, special_tests: null, status: "INCOMPLETE",
            good_qty: null, issue_qty: null, inspected_on: jakartaDate(), box_count: COUNTED_BOXES, opened_box_count: OPENED_BOXES,
            ba_numbers: [], release_reasons: [], notes: [],
        });
    });

    test("box_count is the Packing List until the lot has a count", async () => {
        const lot = await seedReceived();
        await check(lot);
        expect(await formOf(lot)).toMatchObject({ quantity: null, status: "INCOMPLETE", box_count: PACKED_BOXES, opened_box_count: null });

        await count(lot);

        expect(await formOf(lot)).toMatchObject({ quantity: { result: "MATCH" }, box_count: COUNTED_BOXES, opened_box_count: OPENED_BOXES });
    });

    test("AC26: a corrected quality check is not checked, and the count keeps the form", async () => {
        const lot = await seedReceived();
        await count(lot);
        await check(lot, { ...issues(12), notes: "Salah lot" });
        expect(await formOf(lot)).toMatchObject({ visual_test: { result: "PASSED" }, notes: ["Salah lot"] });

        await correctDecisionOf(lot, (await read(lot)).row.decisions[0]!.slug);

        expect(await formOf(lot)).toMatchObject({ quantity: { result: "MATCH" }, visual_test: null, special_tests: null, status: "INCOMPLETE", notes: [] });
    });

    test("AC29: a quantity Hold whose receipt was corrected has no form", async () => {
        const lot = await seedReceived();
        await count(lot, { outcome: "HOLD", short: 200 });
        expect(await formOf(lot)).toMatchObject({ quantity: { result: "SHORT", difference_qty: 200, is_hold: true }, status: "HOLD" });

        await correctReceipt(lot);

        const { row } = await read(lot);
        expect(row.counts.map((item) => [item.outcome, item.reversed])).toEqual([["HOLD", false]]);
        expect(row.inspection_form).toBeNull();
    });
});

describe("the tests and the status (BR16-BR20)", () => {
    test("AC18: 12 issues in 315 pass, and Keputusan Akhir gives a partial release of 51.988 and 12", async () => {
        const lot = await seedReceived();
        await count(lot);
        await check(lot, issues(12));
        await decideFinal(lot);

        expect(await formOf(lot)).toMatchObject({
            quantity: { result: "MATCH" }, visual_test: { result: "PASSED", defect_qty: 12, ...VISUAL_PLAN }, special_tests: [],
            status: "PARTIAL_RELEASE", good_qty: 51_988, issue_qty: 12,
        });
    });

    test("AC18, AC24: 0 issues wait for Keputusan Akhir, then the lot is a release", async () => {
        const lot = await seedReceived();
        await count(lot);
        await check(lot);
        expect(await formOf(lot)).toMatchObject({ visual_test: { result: "PASSED", defect_qty: 0 }, status: "WAITING_FINAL_DECISION", good_qty: null, issue_qty: null });

        await decideFinal(lot);

        expect(await formOf(lot)).toMatchObject({ status: "RELEASE", good_qty: RECEIVED, issue_qty: 0 });
    });

    test("AC21: 25 issues released with a reason stay above the limit", async () => {
        const lot = await seedReceived();
        await count(lot);
        await check(lot, { ...issues(25), deviation_reason: "Disetujui marketing" });
        await decideFinal(lot);

        expect(await formOf(lot)).toMatchObject({
            visual_test: { result: "ABOVE_LIMIT", defect_qty: 25, ...VISUAL_PLAN }, status: "PARTIAL_RELEASE", good_qty: 51_975, issue_qty: 25,
            release_reasons: ["Disetujui marketing"],
        });
    });

    test("AC22: each special test has its own line in its own order, against its own plan", async () => {
        const lot = await seedReceived();
        const special = await publishNamedVersion(observer, 2, { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" });
        const { version } = await samplingStandardService.detail(special.slug);
        await samplingStandardService.setSpecialDefault(special.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
        await count(lot);
        await check(lot, { deviation_reason: "Disetujui kepala QC" }, (key) => [
            specialTestItem(key, { name: "Uji Bocor" }), specialTestItem(key, { name: "Uji Dimensi", defects: [defectItem(1, "Terlalu lebar")] }),
        ]);

        expect(await formOf(lot)).toMatchObject({
            visual_test: { result: "PASSED", defect_qty: 0, ...VISUAL_PLAN },
            special_tests: [
                { name: "Uji Bocor", result: "PASSED", defect_qty: 0, ...SPECIAL_PLAN },
                { name: "Uji Dimensi", result: "ABOVE_LIMIT", defect_qty: 1, ...SPECIAL_PLAN },
            ],
        });
    });

    test("AC24: \"Tolak seluruh lot\" of a quality Hold is an issue of the whole lot", async () => {
        const lot = await seedReceived();
        await count(lot);
        await check(lot, { ...issues(25), result: "HOLD" });
        expect(await formOf(lot)).toMatchObject({ status: "HOLD", good_qty: null, issue_qty: null });

        await check(lot, { result: "REJECT_LOT" });

        expect(await formOf(lot)).toMatchObject({ visual_test: { result: "ABOVE_LIMIT", defect_qty: 25 }, status: "ISSUE", good_qty: 0, issue_qty: RECEIVED });
    });

    test("BR24: a new check of a held lot replaces its Hold, so the newest sample gives the result", async () => {
        const lot = await seedReceived();
        await count(lot);
        await check(lot, { ...issues(25), result: "HOLD", notes: "Cek pertama" });
        await check(lot, { ...issues(3), ...NEW_SAMPLE, notes: "Cek kedua",sampling_plan_key: (await read(lot)).row.sampling_plan!.plan_key });

        const { row } = await read(lot);

        expect(row.decisions.map((decision) => [decision.result, decision.sample_defect_qty, decision.reversed])).toEqual([["HOLD", 25, false], ["RELEASED", 3, false]]);
        expect(row.inspection_form).toMatchObject({
            visual_test: { result: "PASSED", defect_qty: 3 }, status: "WAITING_FINAL_DECISION", ba_numbers: [], notes: ["Cek kedua"],
        });
    });

    test("BR20: samples of Keputusan Akhir and the receipt of the warehouse lower the stock, not the Good of the form", async () => {
        const lot = await seedReceived();
        const gudang = await seedWarehouse("Gudang RM", ["RAW_MATERIAL"]);
        await count(lot);
        await check(lot, issues(12));
        await decideFinal(lot, {
            destination_warehouse_slug: gudang.slug, samples: [{ purpose: "SAMPLING", recipient_name: "Lab QC", qty: 88, purpose_detail: "Uji stabilitas" }],
        });
        const result = { status: "PARTIAL_RELEASE", good_qty: 51_988, issue_qty: 12 };
        expect((await lotState(lot.lot_slugs[0]!)).good).toBe(51_900);
        expect(await formOf(lot)).toMatchObject(result);

        const handover = await prisma.qCHandover.findFirstOrThrow({ where: { items: { some: { lot_id: lot.lotId } } } });
        await receiveAll(handover.slug);

        expect((await lotState(lot.lot_slugs[0]!)).good).toBe(0);
        expect(await formOf(lot)).toMatchObject(result);
    });
});

describe("the day and Catatan (BR14, BR22)", () => {
    test("inspected_on stays the day of the check after a later Keputusan Akhir", async () => {
        // Two days of one month, so the stock period stays the same on every run date.
        const month = jakartaDate().slice(0, 7);
        setSystemTime(new Date(`${month}-10T03:00:00.000Z`));
        const lot = await seedReceived();
        await count(lot);
        await check(lot);
        setSystemTime(new Date(`${month}-12T03:00:00.000Z`));
        await decideFinal(lot);

        const { row } = await read(lot);

        expect(row.decisions.map((decision) => decision.occurred_on)).toEqual([`${month}-10`, `${month}-12`]);
        expect(row.inspection_form).toMatchObject({ status: "RELEASE", inspected_on: `${month}-10` });
    });

    test("both Holds at once give both BA numbers and both notes, the count first", async () => {
        const lot = await seedReceived();
        // The quality Hold is the older one, so the order does not come from the time.
        await check(lot, { ...issues(25), result: "HOLD", notes: "Segel rusak" });
        await count(lot, { outcome: "HOLD", short: 200 });

        const { row } = await read(lot);

        const [quantity, quality] = [row.counts[0]!, row.decisions[0]!];
        expect(quantity.note).toBeTruthy();
        expect(quantity.ba_number).toBeTruthy();
        expect(quality.ba_number).toBeTruthy();
        expect(row.inspection_form).toMatchObject({
            status: "HOLD", ba_numbers: [quantity.ba_number, quality.ba_number], release_reasons: [], notes: [quantity.note, "Segel rusak"],
        });
    });

    test("the release reasons are the typed ones: no PO surplus reason, and no note of Keputusan Akhir", async () => {
        const lot = await seedReceived();
        const surplus = { boxes: COUNTED_BOXES + 1 };
        await count(lot, { ...surplus, outcome: "HOLD" });
        await count(lot, { ...surplus, outcome: "RELEASED", release_reason: "Sesuai kesepakatan", over_receipt_reason: "Melebihi sisa PO" });
        await check(lot, { ...issues(25), deviation_reason: "Disetujui marketing", notes: "Catatan cek" });
        await decideFinal(lot, { notes: "Catatan akhir" });

        const { row } = await read(lot);

        const released = row.counts.at(-1)!;
        expect(released).toMatchObject({ reason: "Sesuai kesepakatan", over_receipt_reason: "Melebihi sisa PO" });
        expect(row.decisions.at(-1)).toMatchObject({ result: "DECIDED", notes: "Catatan akhir" });
        expect(row.inspection_form).toMatchObject({
            quantity: { result: "OVER", difference_qty: 500, is_hold: false }, ba_numbers: [],
            release_reasons: ["Sesuai kesepakatan", "Disetujui marketing"], notes: [...(released.note ? [released.note] : []), "Catatan cek"],
        });
    });
});

describe("only the detail read has the field (S22, api.md → Response fields)", () => {
    test("the answer and the stored result of a write have no form; the detail has it and matches the contract; the list has none", async () => {
        const lot = await seedReceived();

        const answers = [await count(lot), await check(lot, issues(12))];

        for (const { incoming } of answers) expect(incoming.items![0]!.lots[0]).not.toHaveProperty("inspection_form");
        const events = await prisma.qCAuditEvent.findMany({ where: { incoming: { slug: lot.slug } }, select: { payload: true } });
        expect(JSON.stringify(events)).toContain('"decisions":');
        expect(JSON.stringify(events)).not.toContain("inspection_form");
        const { view } = await read(lot);
        const wire = ResponseQCIncomingSchema.parse(JSON.parse(JSON.stringify(view)));
        expect(wire.items![0]!.lots[0]!.inspection_form).toMatchObject({ status: "WAITING_FINAL_DECISION" });
        const list = await incomingService.list({ page: 1, take: 10, sortBy: "created_at", sortOrder: "desc" }, SYSTEM_ACTOR);
        expect(JSON.stringify(list)).toContain(lot.slug);
        expect(JSON.stringify(list)).not.toContain("inspection_form");
    });
});
