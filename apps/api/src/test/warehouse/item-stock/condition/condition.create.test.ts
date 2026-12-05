import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { ResponseItemStockConditionDocumentSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import prisma from "../../../../config/prisma.js";
import { create } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import {
    GFG_SLUG,
    QC_SLUG,
    REJECT_ACTOR,
    TRASH_SLUG,
    balanceQty,
    cleanupRejects,
    dbClock,
    documentsOf,
    movementsOf,
    newRejectFixture,
    rejectBody,
    sequenceNext,
    type RejectFixture,
} from "./condition.fixture.js";

// Service tests of the FG reject create (api.md → Behavior rules; flow.md → Reject and reverse (S7b), reject checks 1–7;
// README AC17, A26, S7b-1). Each assertion reads the document, movement, and balance rows back from the tables (T07).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

describe("reject create: posting (AC17, service part)", () => {
    test("an unknown Warehouse returns STOCK_LOCATION_NOT_FOUND and uses no number", async () => {
        const before = await sequenceNext("IRJ", "202612");
        await expect(create(rejectBody(fixture, { location_slug: "irj-unknown" }), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 404, code: "STOCK_LOCATION_NOT_FOUND",
        });
        expect(await sequenceNext("IRJ", "202612")).toBe(before);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });

    test.each(["trashed", "unknown"] as const)("a %s FG item returns STOCK_ITEM_NOT_FOUND and uses no number", async (kind) => {
        if (kind === "trashed") await prisma.item.update({ where: { id: fixture.fgId }, data: { deleted_at: new Date() } });
        const before = await sequenceNext("IRJ", "202612");
        const item_id = kind === "trashed" ? fixture.fgId : "00000000-0000-4000-8000-000000000000";
        await expect(create(rejectBody(fixture, { item_id }), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 404, code: "STOCK_ITEM_NOT_FOUND",
        });
        expect(await sequenceNext("IRJ", "202612")).toBe(before);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });
    test("AC17: rejecting 4 of GOOD 10 leaves GOOD 6 and REJECT 4 with one document", async () => {
        const result = await create(rejectBody(fixture), REJECT_ACTOR);

        expect(result.replayed).toBe(false);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
        const documents = await documentsOf(fixture.fgId);
        expect(documents).toHaveLength(1);
        expect(documents[0]).toMatchObject({
            operation: "RECLASSIFY",
            status: "POSTED",
            version: 1,
            item_type: "FG",
            from_condition: "GOOD",
            to_condition: "REJECT",
            reversal_of_id: null,
            created_by: REJECT_ACTOR.email,
            idempotency_scope: `ITEM_STOCK_REJECT:${REJECT_ACTOR.id}`,
        });
        expect(Number(documents[0]!.qty)).toBe(4);
        expect(documents[0]!.document_number).toMatch(/^IRJ-202612-\d{5}$/);
    });

    test("AC17: both movements carry the document id as posting group and as condition document", async () => {
        const result = await create(rejectBody(fixture), REJECT_ACTOR);
        const documentId = (await documentsOf(fixture.fgId))[0]!.id;

        const movements = await movementsOf(documentId);
        expect(movements).toHaveLength(2);
        for (const movement of movements) {
            expect(movement.posting_group_id).toBe(documentId);
            expect(movement.condition_document_id).toBe(documentId);
            expect(movement.idempotency_scope).toBeNull();
        }
        const good = movements.find((row) => row.stock_condition === "GOOD")!;
        const reject = movements.find((row) => row.stock_condition === "REJECT")!;
        expect(good.movement_type).toBe("OUT");
        expect([Number(good.qty_before), Number(good.qty_after)]).toEqual([10, 6]);
        expect(reject.movement_type).toBe("IN");
        expect([Number(reject.qty_before), Number(reject.qty_after)]).toEqual([0, 4]);
        expect(result.document.document_number).toBe((await documentsOf(fixture.fgId))[0]!.document_number);
    });

    test("AC17: each movement takes its posting time after the database clock read before the call (N9)", async () => {
        const before = await dbClock();

        await create(rejectBody(fixture), REJECT_ACTOR);

        const documentId = (await documentsOf(fixture.fgId))[0]!.id;
        const movements = await movementsOf(documentId);
        expect(movements).toHaveLength(2);
        for (const movement of movements) {
            expect(movement.created_at.getTime()).toBeGreaterThanOrEqual(before.getTime());
        }
    });

    test("AC17: the response is the document of the list and the detail, with both balances and the posting time", async () => {
        const result = await create(rejectBody(fixture), REJECT_ACTOR);
        const documentId = (await documentsOf(fixture.fgId))[0]!.id;
        const movements = await movementsOf(documentId);
        const firstPosting = Math.min(...movements.map((row) => row.created_at.getTime()));

        expect(ResponseItemStockConditionDocumentSchema.safeParse(result.document).success).toBe(true);
        expect(result.document).toMatchObject({
            slug: (await documentsOf(fixture.fgId))[0]!.slug,
            status: "POSTED",
            operation: "RECLASSIFY",
            version: 1,
            occurred_on: "2026-12-01",
            qty: 4,
            reason: "Kemasan rusak",
            notes: null,
            created_by: REJECT_ACTOR.email,
            item: { id: fixture.fgId, sku: "irj-fg-a", name: "IRJ FG A" },
            location: { slug: GFG_SLUG, name: "IRJ Gudang FG" },
            balances: [
                { condition: "GOOD", before: 10, after: 6 },
                { condition: "REJECT", before: 0, after: 4 },
            ],
            reversal_of: null,
            reversed_by: null,
            attachments: [],
        });
        expect(result.document.posted_at.getTime()).toBe(firstPosting);
    });

    test("AC17: a qty of 11 gives 400 STOCK_INSUFFICIENT and leaves the balances and the documents unchanged", async () => {
        await expect(create(rejectBody(fixture, { qty: 11 }), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 10. Jumlah 11 melebihi saldo itu.",
        });

        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });

    test("AC17 and A26: a QC Warehouse, Dalam Perjalanan, and a Warehouse in Trash give 400 STOCK_LOCATION_INVALID", async () => {
        for (const slug of [QC_SLUG, "dalam-perjalanan", TRASH_SLUG]) {
            await expect(create(rejectBody(fixture, { location_slug: slug }), REJECT_ACTOR)).rejects.toMatchObject({
                statusCode: 400,
                code: "STOCK_LOCATION_INVALID",
            });
        }

        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });

    test("AC17: a live RM item gives 400 STOCK_CONDITION_INVALID, uses no number, and posts nothing", async () => {
        const before = await sequenceNext("IRJ", "202612");
        await expect(create(rejectBody(fixture, { item_id: fixture.rmId }), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_CONDITION_INVALID",
            message: "Kondisi ini hanya untuk item FG",
        });

        expect(await sequenceNext("IRJ", "202612")).toBe(before);
        expect(await documentsOf(fixture.rmId)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
    });

    test("a trashed RM item keeps 404 STOCK_ITEM_NOT_FOUND and uses no number", async () => {
        await prisma.item.update({ where: { id: fixture.rmId }, data: { deleted_at: new Date() } });
        const before = await sequenceNext("IRJ", "202612");
        await expect(create(rejectBody(fixture, { item_id: fixture.rmId }), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 404,
            code: "STOCK_ITEM_NOT_FOUND",
        });

        expect(await sequenceNext("IRJ", "202612")).toBe(before);
        expect(await documentsOf(fixture.rmId)).toHaveLength(0);
    });
});
