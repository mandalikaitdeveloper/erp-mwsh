import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
    QueryQCPenyerahanLotSchema,
    QueryQCPenyerahanSchema,
    ResponseQCPenyerahanListSchema,
    ResponseQCPenyerahanLotListSchema,
    ResponseQCPenyerahanSchema,
} from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { statementsOf } from "../../fixtures/statements.js";
import { seedBaFiles, seedDecisionCorrection, seedHold } from "../incoming/incoming.decision-place.fixture.js";
import { lotState } from "../issue/issue.item.fixture.js";
import { cleanupPenyerahan, issueFrom, seedDocument, seedHeldLot, seedWaitingLot, staffActor, SYSTEM_ACTOR, type WaitingLot } from "./penyerahan.fixture.js";

// The lists and the detail of the Penyerahan on items (back-merge R1, BR13, BR15): the rows carry the item fields, never rm, fg, or paired_fg.
beforeEach(cleanupPenyerahan);
afterEach(cleanupPenyerahan);

const LOCAL_READER = staffActor([PERMISSIONS.qc.penyerahanRead, PERMISSIONS.qc.categoryLocalRead]);
const NO_CATEGORY = staffActor([PERMISSIONS.qc.penyerahanRead]);

const lotsOf = (query: Record<string, string> = {}, actor = SYSTEM_ACTOR) => penyerahanService.listLots(QueryQCPenyerahanLotSchema.parse(query), actor);
const codesOf = async (query: Record<string, string> = {}, actor = SYSTEM_ACTOR) => (await lotsOf(query, actor)).items.map((row) => row.lot_code);
const documentsOf = (query: Record<string, string> = {}, actor = SYSTEM_ACTOR) => penyerahanService.list(QueryQCPenyerahanSchema.parse(query), actor);
const numbersOf = async (query: Record<string, string> = {}, actor = SYSTEM_ACTOR) => (await documentsOf(query, actor)).items.map((row) => row.handover_number);

/** The newest decision of a lot gets this time, so the order does not follow the insert order. */
const decidedAt = (lot: WaitingLot, time: string) => prisma.$executeRaw`
    UPDATE qc_decisions SET created_at = ${new Date(time)} WHERE lot_id = ${lot.lot_id}::uuid`;

describe("Siap Diserahkan", () => {
    test("AC12: a held lot and a RELEASE lot with GOOD left are listed; a REJECT lot and an undecided lot are not", async () => {
        const held = await seedHeldLot({ qty: 50 });
        const released = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
        await seedWaitingLot({ qty: 20, reject: 20 });
        await seedWaitingLot({ qty: 30 });
        // A lot of the direct flow has its stock in the RM warehouse.
        const direct = await seedWaitingLot({ qty: 40, good: 40 });
        await prisma.qCLot.update({ where: { id: direct.lot_id }, data: { stock_place: "DESTINATION" } });

        const all = await lotsOf();
        expect(ResponseQCPenyerahanLotListSchema.parse(all).total).toBe(2);
        expect(all.items.map((row) => row.lot_code).sort()).toEqual([held.code, released.code].sort());
        expect(await codesOf({ status: "WAITING" })).toEqual([held.code]);
        expect(await codesOf({ status: "RELEASE" })).toEqual([released.code]);
    });

    test("BR15: the lots of one hand over come in one read; a lot that left the list and a lot of another category are absent", async () => {
        const first = await seedWaitingLot({ qty: 10, good: 10 });
        const second = await seedHeldLot({ qty: 20 });
        const gone = await seedWaitingLot({ qty: 30, reject: 30 });
        await seedWaitingLot({ qty: 40, good: 40 });
        const slugs = (await prisma.qCLot.findMany({ where: { id: { in: [first.lot_id, second.lot_id, gone.lot_id] } }, select: { slug: true } })).map((lot) => lot.slug).join(",");

        const { items, total } = await lotsOf({ lots: slugs });
        expect({ total, codes: items.map((row) => row.lot_code).sort() }).toEqual({ total: 2, codes: [first.code, second.code].sort() });
        expect(await codesOf({ lots: slugs }, NO_CATEGORY)).toEqual([]);
    });

    test("AB10: GOOD that a draft of the old handover still reserves is not Dapat diserahkan", async () => {
        const partly = await seedWaitingLot({ qty: 10, good: 10 });
        const wholly = await seedWaitingLot({ qty: 20, good: 20 });
        await prisma.qCLot.update({ where: { id: partly.lot_id }, data: { allocated_good_qty: 4 } });
        await prisma.qCLot.update({ where: { id: wholly.lot_id }, data: { allocated_good_qty: 20 } });
        const { items, total } = await lotsOf();
        expect({ total, rows: items.map((row) => [row.lot_code, row.available_qty]) }).toEqual({ total: 1, rows: [[partly.code, 6]] });
    });

    test("AC11: the quantities of a row follow the samples and a loan; a lot without GOOD left is not listed; the row has the item fields (R1)", async () => {
        const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
        await issueFrom(lot, 15);
        await issueFrom(lot, 10, { loan: true });
        const [row] = (await lotsOf()).items;
        expect(row).toMatchObject({
            lot_code: lot.code, status: "RELEASE", accepted_qty: 1000, reject_qty: 3, issued_qty: 25, handed_over_qty: 0, available_qty: 972, holds: [],
            item: { id: lot.item_id }, item_unit_qty: 1000, destination_warehouse: { slug: lot.destination.slug, name: lot.destination.name, kind: "RM" },
        });
        expect(row).not.toHaveProperty("rm");
        expect(row).not.toHaveProperty("fg");
        await issueFrom(lot, 972);
        expect(await lotsOf()).toMatchObject({ items: [], total: 0 });
    });

    test("AC13: a HOLD row names the Berita Acara of the open HOLD and counts its files", async () => {
        const lot = await seedWaitingLot({ qty: 50 });
        const hold = await seedHold(lot.lot_id);
        const corrected = await seedHold(lot.lot_id);
        await seedBaFiles(corrected, 3);
        await seedDecisionCorrection(corrected);
        await seedBaFiles(hold, 2);
        const [deleted] = await prisma.qCAttachment.findMany({ where: { decision_id: hold.id }, take: 1 });
        await prisma.qCAttachment.update({ where: { id: deleted!.id }, data: { deleted_at: new Date(), deleted_by: "qc@test.local", delete_reason: "Salah file" } });

        const { ba_number } = await prisma.qCDecision.findUniqueOrThrow({ where: { id: hold.id } });
        const { version } = await lotState(lot.lot_slug);
        expect((await lotsOf()).items).toMatchObject([{
            status: "WAITING", version, available_qty: 0, holds: [{ owner: "DECISION", slug: hold.slug, ba_number: ba_number!, held_qty: 50, ba_file_count: 1 }],
        }]);
    });

    test("a lot uses the warehouse of its Incoming, or none when the Incoming has none", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        expect((await lotsOf()).items[0]!.destination_warehouse).toMatchObject({ slug: lot.destination.slug, kind: "RM" });
        await prisma.qCIncoming.update({ where: { id: lot.incoming_id }, data: { destination_warehouse_id: null, destination_kind: null } });
        expect((await lotsOf()).items[0]!.destination_warehouse).toBeNull();
    });

    test("the newest decision is first, and the pages do not overlap", async () => {
        const lots = [await seedWaitingLot({ qty: 10, good: 10 }), await seedWaitingLot({ qty: 10, good: 10 }), await seedWaitingLot({ qty: 10, good: 10 })];
        await decidedAt(lots[0]!, "2026-12-03T00:00:00Z");
        await decidedAt(lots[1]!, "2026-12-01T00:00:00Z");
        await decidedAt(lots[2]!, "2026-12-02T00:00:00Z");
        const expected = [lots[0]!.code, lots[2]!.code, lots[1]!.code];
        expect(await codesOf()).toEqual(expected);
        expect(await codesOf({ page: "1", take: "2" })).toEqual(expected.slice(0, 2));
        expect(await lotsOf({ page: "2", take: "2" })).toMatchObject({ items: [{ lot_code: expected[2] }], total: 3, page: 2, take: 2 });
    });

    test("the search reads the lot, the item name and SKU, and the PO number; % is a literal", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const other = await seedWaitingLot({ qty: 10, good: 10 });
        const item = await prisma.item.update({ where: { id: lot.item_id }, data: { name: "Box Parfum 100%" }, select: { sku: true } });
        const { po_number } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: lot.flow.po.po_id } });
        for (const search of [lot.code.toLowerCase(), "box parfum", "100%", item.sku.toLowerCase(), po_number!]) expect(await codesOf({ search })).toEqual([lot.code]);
        expect(await codesOf({ search: other.code })).toEqual([other.code]);
        expect(await codesOf({ search: "%%" })).toEqual([]);
    });

    test("AB4: a lot of a category without its read key is not listed and not counted", async () => {
        const local = await seedWaitingLot({ qty: 10, good: 10 });
        await seedWaitingLot({ qty: 10, good: 10, category: "IMPORT" });
        await seedWaitingLot({ qty: 10, good: 10, category: "FRAGRANCE" });
        expect((await lotsOf()).total).toBe(3);
        expect(await lotsOf({}, LOCAL_READER)).toMatchObject({ items: [{ lot_code: local.code }], total: 1 });
        expect(await lotsOf({}, NO_CATEGORY)).toMatchObject({ items: [], total: 0 });
    });
});

describe("Riwayat and detail", () => {
    test("BR18: the history shows posted and reversed documents, newest first, and filters by status", async () => {
        const lot = await seedWaitingLot({ qty: 100, good: 100 });
        const reversed = await seedDocument([lot], { status: "REVERSED", created_at: new Date("2026-12-02T00:00:00Z") });
        const oldest = await seedDocument([lot], { created_at: new Date("2026-12-01T00:00:00Z") });
        const newest = await seedDocument([lot], { created_at: new Date("2026-12-03T00:00:00Z") });
        // A draft of the old handover posted nothing.
        await seedDocument([lot], { status: "DRAFT" });

        const page = await documentsOf();
        expect(ResponseQCPenyerahanListSchema.parse(page).items.map((row) => row.handover_number)).toEqual([newest.number, reversed.number, oldest.number]);
        expect(page.items[0]).toMatchObject({ status: "RECEIVED", lot_count: 1, handed_over_by: "Sari QC", occurred_on: "2026-12-03", reversed_by: null });
        expect(await numbersOf({ status: "REVERSED" })).toEqual([reversed.number]);
        expect(await numbersOf({ status: "RECEIVED" })).toEqual([newest.number, oldest.number]);
        expect(await documentsOf({ page: "2", take: "2" })).toMatchObject({ items: [{ handover_number: oldest.number }], total: 3 });
    });

    test("the search reads the number, the lot, the item, and the PO number; % is a literal", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const document = await seedDocument([lot]);
        const other = await seedDocument([await seedWaitingLot({ qty: 10, good: 10 })]);
        const item = await prisma.item.update({ where: { id: lot.item_id }, data: { name: "Box Parfum 100%" }, select: { sku: true } });
        const { po_number } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: lot.flow.po.po_id } });
        for (const search of [document.number.toLowerCase(), lot.code, "box parfum", "100%", item.sku.toLowerCase(), po_number!]) expect(await numbersOf({ search })).toEqual([document.number]);
        expect(await numbersOf({ search: other.number })).toEqual([other.number]);
        expect(await numbersOf({ search: "%%" })).toEqual([]);
    });

    test("the detail has the lines with the item fields and the reason of a reversal", async () => {
        const lot = await seedWaitingLot({ qty: 10, good: 10 });
        const { slug, number } = await seedDocument([lot], { status: "REVERSED", qty: 7 });
        const qcWarehouse = await prisma.warehouse.findUniqueOrThrow({ where: { id: lot.qc_warehouse_id }, select: { slug: true } });
        const row = ResponseQCPenyerahanSchema.parse(await penyerahanService.detail(slug, SYSTEM_ACTOR));
        expect(row).toMatchObject({
            handover_number: number, status: "REVERSED", reversed_by: "kepala-qc@test.local", reverse_reason: "Salah lot", lot_count: 1,
            source_warehouse: { slug: qcWarehouse.slug }, destination_warehouse: { slug: lot.destination.slug, kind: "RM" },
            items: [{
                lot: { slug: lot.lot_slug, lot_code: lot.code }, incoming_slug: lot.incoming_slug, po: { slug: lot.flow.po.po_slug },
                item: { id: lot.item_id }, item_unit_qty: 7, qty: 7,
            }],
        });
        expect(row.items![0]).not.toHaveProperty("fg");
    });

    test("AB4: a document with one lot of another category is not listed, and its detail is refused", async () => {
        const local = await seedWaitingLot({ qty: 10, good: 10 });
        const imported = await seedWaitingLot({ qty: 10, good: 10, category: "IMPORT", beside: local });
        const mixed = await seedDocument([local, imported]);
        const own = await seedDocument([local]);
        expect(await numbersOf({}, LOCAL_READER)).toEqual([own.number]);
        expect(await documentsOf({}, NO_CATEGORY)).toMatchObject({ items: [], total: 0 });
        await expect(penyerahanService.detail(mixed.slug, LOCAL_READER)).rejects.toMatchObject({ statusCode: 403 });
        expect((await penyerahanService.detail(mixed.slug, SYSTEM_ACTOR)).items).toHaveLength(2);
    });

    test("an unknown document and a draft of the old handover answer 404", async () => {
        const draft = await seedDocument([await seedWaitingLot({ qty: 10, good: 10 })], { status: "DRAFT" });
        for (const slug of [draft.slug, "qch-unknown"]) await expect(penyerahanService.detail(slug, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });
});

test("D09: each read uses the same number of queries for one row and for three", async () => {
    const first = await seedWaitingLot({ qty: 10, good: 10 });
    const document = await seedDocument([first]);
    const reads = async (slug: string) => ({
        lots: await statementsOf(() => lotsOf()),
        documents: await statementsOf(() => documentsOf()),
        detail: await statementsOf(() => penyerahanService.detail(slug, SYSTEM_ACTOR)),
    });
    const single = await reads(document.slug);
    const more = [await seedWaitingLot({ qty: 10, good: 10, beside: first }), await seedHeldLot({ qty: 10 })];
    await seedDocument([more[0]!]);
    const wide = await seedDocument([first, more[0]!]);
    expect((await lotsOf()).total).toBe(3);
    expect(await reads(wide.slug)).toEqual(single);
});
