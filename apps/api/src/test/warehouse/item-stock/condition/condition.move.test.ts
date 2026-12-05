import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { create, reverse } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import { RequestItemStockConditionSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cleanupOpnames, createItemOpnameRow } from "../../stock-opname/fixtures.js";
import { postStock } from "../stock.fixture.js";
import {
    GFG_SLUG,
    QC_SLUG,
    REJECT_ACTOR,
    REJECT_PREFIX,
    balanceQty,
    cleanupRejects,
    documentsOf,
    newRejectFixture,
    rejectBody,
    reverseBody,
    type RejectFixture,
} from "./condition.fixture.js";

// Service tests of the condition moves (README AC124, AC127–AC131, AC140; api.md → S7e delta, Endpoints and Error cases;
// flow.md → S7e, Condition move and Reversal). Real Postgres. Each assertion reads the balances and the documents back (T07).
// The move GOOD to RETURN and RETURN to REJECT are new in S7e; GOOD to REJECT keeps the S7b behavior.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: RejectFixture;

const GOOD_TO_RETURN = { from_condition: "GOOD", to_condition: "RETURN" } as const;
const RETURN_TO_REJECT = { from_condition: "RETURN", to_condition: "REJECT" } as const;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    await cleanupOpnames(REJECT_PREFIX);
    fixture = await newRejectFixture();
});

afterEach(async () => {
    setSystemTime();
    await cleanupOpnames(REJECT_PREFIX);
});

afterAll(async () => {
    await cleanupOpnames(REJECT_PREFIX);
    await cleanupRejects();
});

// The balances of a document in move order (api.md → Response shapes): `balances` is an array of two rows.
const balanceOf = (balances: Array<{ condition: string; before: number; after: number }>, condition: string) =>
    balances.find((row) => row.condition === condition)!;

describe("condition move GOOD to RETURN (AC124, BR67)", () => {
    test("moves 3 from GOOD to RETURN: GOOD 7, RETURN 3, REJECT 0, and the document reads the two balances in move order", async () => {
        const result = await create(rejectBody(fixture, { qty: 3, ...GOOD_TO_RETURN }), REJECT_ACTOR);

        expect(result.replayed).toBe(false);
        expect(result.document.from_condition).toBe("GOOD");
        expect(result.document.to_condition).toBe("RETURN");
        expect(result.document.balances.map((row) => row.condition)).toEqual(["GOOD", "RETURN"]);
        expect(balanceOf(result.document.balances, "GOOD")).toMatchObject({ before: 10, after: 7 });
        expect(balanceOf(result.document.balances, "RETURN")).toMatchObject({ before: 0, after: 3 });
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(7);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(3);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });

    test("writes one posting group: both movements carry the document id as condition_document_id", async () => {
        const result = await create(rejectBody(fixture, { qty: 3, ...GOOD_TO_RETURN }), REJECT_ACTOR);
        const row = await prisma.itemStockConditionDocument.findUniqueOrThrow({ where: { slug: result.document.slug }, select: { id: true } });
        const movements = await prisma.itemStockMovement.findMany({
            where: { condition_document_id: row.id },
            select: { stock_condition: true, condition_document_id: true },
        });

        expect(movements.map((movement) => movement.stock_condition).sort()).toEqual(["GOOD", "RETURN"]);
        expect(movements.every((movement) => movement.condition_document_id === row.id)).toBe(true);
    });

    test("numbers the document with the IRT prefix and the Jakarta month of the posting", async () => {
        // 2026-11-30T20:00Z is 2026-12-01 03:00 in Asia/Jakarta: the month key is 202612, not 202611.
        setSystemTime(new Date("2026-11-30T20:00:00Z"));
        const result = await create(rejectBody(fixture, { qty: 3, occurred_on: "2026-12-01", ...GOOD_TO_RETURN }), REJECT_ACTOR);

        expect(result.document.document_number).toMatch(/^IRT-202612-\d{5}$/);
    });

    test("keeps the IRJ prefix for GOOD to REJECT", async () => {
        const result = await create(rejectBody(fixture, { qty: 2 }), REJECT_ACTOR);

        expect(result.document.document_number).toMatch(/^IRJ-\d{6}-\d{5}$/);
    });
});

describe("condition move RETURN to REJECT (AC127, BR67)", () => {
    test("moves 2 from RETURN to REJECT: RETURN 1, REJECT 4", async () => {
        await postStock(fixture.gfgId, [{ itemId: fixture.fgId, itemType: "FG", delta: 3, condition: "RETURN" }]);
        await postStock(fixture.gfgId, [{ itemId: fixture.fgId, itemType: "FG", delta: 2, condition: "REJECT" }]);

        const result = await create(rejectBody(fixture, { qty: 2, ...RETURN_TO_REJECT }), REJECT_ACTOR);

        expect(balanceOf(result.document.balances, "RETURN")).toMatchObject({ before: 3, after: 1 });
        expect(balanceOf(result.document.balances, "REJECT")).toMatchObject({ before: 2, after: 4 });
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
    });
});

describe("condition move quantity limit (AC128, BR72)", () => {
    test("RETURN 1, move 2 from RETURN to REJECT: 400 STOCK_INSUFFICIENT, RETURN stays 1, and no document", async () => {
        await postStock(fixture.gfgId, [{ itemId: fixture.fgId, itemType: "FG", delta: 1, condition: "RETURN" }]);

        await expect(create(rejectBody(fixture, { qty: 2, ...RETURN_TO_REJECT }), REJECT_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });
});

describe("condition move refused pairs and Warehouses (AC129, AC128)", () => {
    test("RETURN to GOOD is not a move: the shared schema refuses it (AC129, 422 at the route)", () => {
        const parsed = RequestItemStockConditionSchema.safeParse({
            ...rejectBody(fixture),
            from_condition: "RETURN",
            to_condition: "GOOD",
        });

        expect(parsed.success).toBe(false);
    });

    test("a move at the QC Warehouse is refused with 400 STOCK_LOCATION_INVALID and posts nothing", async () => {
        await expect(create(rejectBody(fixture, { location_slug: QC_SLUG, ...GOOD_TO_RETURN }), REJECT_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });
});

describe("condition move reversal (AC130, AC131, BR68)", () => {
    test("reversing a GOOD to RETURN move gives GOOD 10 and RETURN 0; a second reversal is 409 STOCK_DOCUMENT_REVERSED", async () => {
        setSystemTime(new Date("2026-11-30T03:00:00Z"));
        const original = await create(rejectBody(fixture, { qty: 3, occurred_on: "2026-11-30", ...GOOD_TO_RETURN }), REJECT_ACTOR);
        setSystemTime(SYSTEM_NOW);
        const originalRow = await prisma.itemStockConditionDocument.findUniqueOrThrow({ where: { slug: original.document.slug }, select: { id: true } });

        const reversed = await reverse(original.document.slug, reverseBody({ expected_version: 1, reason: "Salah kondisi" }), REJECT_ACTOR);

        expect(reversed.replayed).toBe(false);
        expect(reversed.document.from_condition).toBe("RETURN");
        expect(reversed.document.to_condition).toBe("GOOD");
        expect(reversed.document.reversal_of).toEqual({ document_number: original.document.document_number, slug: original.document.slug });
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
        const stored = await prisma.itemStockConditionDocument.findUniqueOrThrow({ where: { id: originalRow.id }, select: { status: true, version: true } });
        expect(stored).toEqual({ status: "REVERSED", version: 2 });

        await expect(reverse(original.document.slug, reverseBody({ expected_version: 2, reason: "Lagi" }), REJECT_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_DOCUMENT_REVERSED" });
    });

    test("reversal is refused when RETURN fell below the quantity: STOCK_INSUFFICIENT and no balance changes", async () => {
        setSystemTime(new Date("2026-11-30T03:00:00Z"));
        const original = await create(rejectBody(fixture, { qty: 3, occurred_on: "2026-11-30", ...GOOD_TO_RETURN }), REJECT_ACTOR);
        setSystemTime(SYSTEM_NOW);
        await create(rejectBody(fixture, { qty: 2, ...RETURN_TO_REJECT }), REJECT_ACTOR);

        await expect(reverse(original.document.slug, reverseBody({ expected_version: 1 }), REJECT_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(7);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(2);
    });
});

describe("condition move freeze (AC140, BR73)", () => {
    test("an active opname at the Warehouse refuses GOOD to RETURN with 409 STOCK_WAREHOUSE_FROZEN and posts nothing", async () => {
        await createItemOpnameRow({ warehouseId: fixture.gfgId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await expect(create(rejectBody(fixture, { qty: 3, ...GOOD_TO_RETURN }), REJECT_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
    });
});
