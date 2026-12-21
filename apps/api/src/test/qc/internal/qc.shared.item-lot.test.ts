import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    destinationMismatch,
    lockItemLots,
    lockItemLotsWithIncomings,
    lotReferenceSelect,
    nextQcNumbers,
    toLotReference,
} from "../../../modules/application/qc/internal/qc.shared.js";
import { cleanupRealQcLots, seedRealQcLot } from "./qc-lot.fixture.js";

// T6a: `qc.shared.ts` on the item model with the #995 additions (N7): item lot locks, the lot reference with the item fields and the
// BR15 names, the numbers of #995 (BAH, BAK, QCH), and `destinationMismatch`. Real rows, no stub.
beforeEach(cleanupRealQcLots);
afterEach(cleanupRealQcLots);
afterAll(cleanupRealQcLots);

describe("qc.shared on items (T6a)", () => {
    test("lockItemLots returns the item lots with the item key, the corrections, and the destination of the incoming and its item", async () => {
        const lot = await seedRealQcLot({ qty: 10 });
        const rows = await prisma.$transaction((tx) => lockItemLots(tx, [lot.lot_id, lot.lot_id]));
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ id: lot.lot_id, item_id: lot.item_id, item_type: "RM", receive_corrections: [], incoming: { coverage_rule: "COUNT" }, incoming_item: { destination_kind: null } });
    });

    test("lockItemLots skips a lot without an item key and an empty list", async () => {
        expect(await prisma.$transaction((tx) => lockItemLots(tx, []))).toEqual([]);
        expect(await prisma.$transaction((tx) => lockItemLots(tx, [crypto.randomUUID()]))).toEqual([]);
    });

    test("lockItemLotsWithIncomings locks the incoming and returns the item lots", async () => {
        const lot = await seedRealQcLot({ qty: 10 });
        const rows = await prisma.$transaction((tx) => lockItemLotsWithIncomings(tx, [lot.lot_id]));
        expect(rows.map((row) => row.id)).toEqual([lot.lot_id]);
    });

    test("toLotReference carries the item fields and the delivery note number, and no rm, fg, or sj_number", async () => {
        const lot = await seedRealQcLot({ qty: 10, ratio: 4 });
        const row = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: lotReferenceSelect });
        const reference = toLotReference(row);
        expect(reference).toMatchObject({ slug: lot.lot_slug, item: { id: lot.item_id, type: "RM" }, item_unit_ratio: { n: "4", d: "1" } });
        expect(reference.item_unit_qty).toBe(40);
        expect(reference.delivery_note_number).toMatch(/^SJ-/);
        expect(reference).not.toHaveProperty("rm");
        expect(reference).not.toHaveProperty("fg");
        expect(reference).not.toHaveProperty("sj_number");
    });

    test("nextQcNumbers makes the numbers of the #995 documents (BAH, BAK, QCH) from their own tables", async () => {
        const month = await prisma.$queryRaw<Array<{ ym: string }>>`SELECT to_char((now() AT TIME ZONE 'Asia/Jakarta'), 'YYYYMM') AS ym`;
        const ym = month[0]!.ym;
        const numbers = await prisma.$transaction(async (tx) => ({
            handover: await nextQcNumbers(tx, "QCH"),
            issue: await nextQcNumbers(tx, "QCG", 2),
        }));
        expect(numbers.handover[0]).toBe(`QCH-${ym}-00001`);
        expect(numbers.issue).toEqual([`QCG-${ym}-00001`, `QCG-${ym}-00002`]);
    });

    test("destinationMismatch is a 400 QC_DESTINATION_MISMATCH", () => {
        expect(destinationMismatch("x")).toMatchObject({ statusCode: 400, code: "QC_DESTINATION_MISMATCH", message: "x" });
    });
});
