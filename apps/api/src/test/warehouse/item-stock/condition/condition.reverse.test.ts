import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { RequestItemStockConditionReverseSchema, ResponseItemStockConditionDocumentSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import prisma from "../../../../config/prisma.js";
import { reverse } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import { postStock, trashItem, restoreItem } from "../stock.fixture.js";
import {
    GFG_SLUG,
    REJECT_ACTOR,
    REVERSAL_NOW,
    balanceQty,
    cleanupRejects,
    dbClock,
    documentsOf,
    movementsOf,
    newRejectFixture,
    postNovemberReject,
    reverseBody,
    sequenceNext,
    type RejectFixture,
} from "./condition.fixture.js";

// Service tests of the FG reject reverse (api.md → Behavior rules, Request rules; flow.md → Reject and reverse (S7b), reverse
// checks 1–6; README AC58, AC96). Each assertion reads the document, movement, balance, and sequence rows back (T07).

let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(REVERSAL_NOW);
    fixture = await newRejectFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

// The reversal document of an original: the reversal points back with `reversal_of_id` (unique).
const reversalOf = (originalId: string) =>
    prisma.itemStockConditionDocument.findUnique({ where: { reversal_of_id: originalId } });

describe("reject reverse: posting (AC58, service part)", () => {
    test("AC58: reversing a 2026-11-30 reject on 2026-12-02 gives GOOD 10 and REJECT 0", async () => {
        const original = await postNovemberReject(fixture);

        const result = await reverse(original.slug, reverseBody(), REJECT_ACTOR);

        expect(result.replayed).toBe(false);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });

    test("AC58: the reversal document has the Jakarta date of the posting and the reversal number", async () => {
        const original = await postNovemberReject(fixture);

        await reverse(original.slug, reverseBody({ reason: "Salah input" }), REJECT_ACTOR);

        const documents = await documentsOf(fixture.fgId);
        expect(documents).toHaveLength(2);
        const reversal = documents.find((row) => row.operation === "REVERSAL")!;
        expect(reversal).toMatchObject({
            operation: "REVERSAL",
            status: "POSTED",
            version: 1,
            item_type: "FG",
            from_condition: "REJECT",
            to_condition: "GOOD",
            reason: "Salah input",
            created_by: REJECT_ACTOR.email,
            reversal_of_id: original.id,
            idempotency_scope: `ITEM_STOCK_REVERSE:${REJECT_ACTOR.id}`,
        });
        expect(reversal.occurred_on.toISOString().slice(0, 10)).toBe("2026-12-02");
        expect(Number(reversal.qty)).toBe(4);
        expect(reversal.document_number).toMatch(/^IRR-202612-\d{5}$/);
    });

    test("AC58: the original becomes REVERSED with version 2 and points to its reversal", async () => {
        const original = await postNovemberReject(fixture);

        await reverse(original.slug, reverseBody(), REJECT_ACTOR);

        const reversal = await reversalOf(original.id);
        expect(reversal).not.toBeNull();
        const after = await prisma.itemStockConditionDocument.findUniqueOrThrow({
            where: { id: original.id },
            select: { status: true, version: true, operation: true, reversed_by: { select: { id: true } } },
        });
        expect(after).toMatchObject({ status: "REVERSED", version: 2, operation: "RECLASSIFY" });
        expect(after.reversed_by?.id).toBe(reversal!.id);
    });

    test("AC58: both reversal movements take their posting time after the database clock read before the call (N9)", async () => {
        const original = await postNovemberReject(fixture);
        const before = await dbClock();

        await reverse(original.slug, reverseBody(), REJECT_ACTOR);

        const reversal = await reversalOf(original.id);
        const movements = await movementsOf(reversal!.id);
        expect(movements).toHaveLength(2);
        for (const movement of movements) {
            expect(movement.posting_group_id).toBe(reversal!.id);
            expect(movement.condition_document_id).toBe(reversal!.id);
            expect(movement.created_at.getTime()).toBeGreaterThanOrEqual(before.getTime());
        }
        const reject = movements.find((row) => row.stock_condition === "REJECT")!;
        const good = movements.find((row) => row.stock_condition === "GOOD")!;
        expect(reject.movement_type).toBe("OUT");
        expect([Number(reject.qty_before), Number(reject.qty_after)]).toEqual([4, 0]);
        expect(good.movement_type).toBe("IN");
        expect([Number(good.qty_before), Number(good.qty_after)]).toEqual([6, 10]);
    });

    test("AC58: the response is the reversal document with the reference to the original and both balances", async () => {
        const original = await postNovemberReject(fixture);

        const result = await reverse(original.slug, reverseBody(), REJECT_ACTOR);

        expect(ResponseItemStockConditionDocumentSchema.safeParse(result.document).success).toBe(true);
        const originalRow = await prisma.itemStockConditionDocument.findUniqueOrThrow({
            where: { id: original.id },
            select: { slug: true, document_number: true },
        });
        expect(result.document).toMatchObject({
            operation: "REVERSAL",
            status: "POSTED",
            version: 1,
            occurred_on: "2026-12-02",
            qty: 4,
            reason: "Salah input",
            reversal_of: { slug: originalRow.slug, document_number: originalRow.document_number },
            reversed_by: null,
            balances: [
                { condition: "REJECT", before: 4, after: 0 },
                { condition: "GOOD", before: 6, after: 10 },
            ],
        });
    });

    test("AC58: a reversal of a reversal gives 400 STOCK_DOCUMENT_STATE_INVALID and posts nothing", async () => {
        const original = await postNovemberReject(fixture);
        const first = await reverse(original.slug, reverseBody(), REJECT_ACTOR);
        const numberAfterFirst = await sequenceNext("IRR", "202612");

        await expect(reverse(first.document.slug, reverseBody({ expected_version: 1 }), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_DOCUMENT_STATE_INVALID",
        });

        expect(await documentsOf(fixture.fgId)).toHaveLength(2);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
        expect(await sequenceNext("IRR", "202612")).toBe(numberAfterFirst);
    });

    test("AC58: a second reversal of a reversed document gives 409 STOCK_DOCUMENT_REVERSED and posts nothing", async () => {
        const original = await postNovemberReject(fixture);
        await reverse(original.slug, reverseBody(), REJECT_ACTOR);
        const numberAfterFirst = await sequenceNext("IRR", "202612");

        // Version 2 is the current version after the first reversal, so the state check is the one that fails.
        await expect(reverse(original.slug, reverseBody({ expected_version: 2 }), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 409,
            code: "STOCK_DOCUMENT_REVERSED",
        });

        expect(await documentsOf(fixture.fgId)).toHaveLength(2);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await sequenceNext("IRR", "202612")).toBe(numberAfterFirst);
    });

    test("AC58: a stale expected_version gives 409 STALE_VERSION and posts nothing", async () => {
        const original = await postNovemberReject(fixture);

        await expect(reverse(original.slug, reverseBody({ expected_version: 3 }), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 409,
            code: "STALE_VERSION",
        });

        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
        expect(await sequenceNext("IRR", "202612")).toBeNull();
    });

    test("AC58: a REJECT balance below qty gives 400 STOCK_INSUFFICIENT and posts nothing", async () => {
        const original = await postNovemberReject(fixture);
        // A plain OUT of REJECT 1 (no document) leaves REJECT 3, below the 4 of the reject.
        await postStock(fixture.gfgId, [{ itemId: fixture.fgId, itemType: "FG", condition: "REJECT", delta: -1 }]);

        await expect(reverse(original.slug, reverseBody(), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
        });

        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(3);
        expect(await sequenceNext("IRR", "202612")).toBeNull();
    });

    test("AC96: a trashed Warehouse gives 400 STOCK_LOCATION_INVALID with no reversal and no number, and the restore allows it", async () => {
        const original = await postNovemberReject(fixture);
        await prisma.warehouse.update({ where: { slug: GFG_SLUG }, data: { deleted_at: new Date() } });

        await expect(reverse(original.slug, reverseBody(), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_LOCATION_INVALID",
        });

        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
        expect(await sequenceNext("IRR", "202612")).toBeNull();

        await prisma.warehouse.update({ where: { slug: GFG_SLUG }, data: { deleted_at: null } });
        const result = await reverse(original.slug, reverseBody(), REJECT_ACTOR);

        expect(result.replayed).toBe(false);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });

    test("AC96: a trashed item gives 404 STOCK_ITEM_NOT_FOUND with no reversal and no number, and the restore allows it", async () => {
        const original = await postNovemberReject(fixture);
        await trashItem(fixture.fgId);

        await expect(reverse(original.slug, reverseBody(), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 404,
            code: "STOCK_ITEM_NOT_FOUND",
        });

        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
        expect(await sequenceNext("IRR", "202612")).toBeNull();

        await restoreItem(fixture.fgId);
        const result = await reverse(original.slug, reverseBody(), REJECT_ACTOR);

        expect(result.replayed).toBe(false);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
    });

    test("the reason is required: the shared reverse schema refuses a blank reason", () => {
        const body = { expected_version: 1, reason: "   ", idempotency_key: randomUUID() };

        expect(RequestItemStockConditionReverseSchema.safeParse(body).success).toBe(false);
    });
});
