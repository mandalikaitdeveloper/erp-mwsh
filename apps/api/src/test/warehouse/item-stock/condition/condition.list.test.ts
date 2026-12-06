import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { QueryItemStockConditionSchema, ResponseItemStockConditionListSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import { create, list } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import { restoreItem, trashItem } from "../stock.fixture.js";
import prisma from "../../../../config/prisma.js";
import {
    GFG_SLUG,
    REJECT_ACTOR,
    cleanupRejects,
    newRejectFixture,
    rejectBody,
    type RejectFixture,
} from "./condition.fixture.js";

// Service tests of Riwayat Reject, the list (api.md → Response shapes, Behavior rules; README AC56, A28, A29, S7b-8).
// Each assertion reads the list of the service over the document rows that the test created (T07).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: RejectFixture;
let firstNumber = "";
let secondNumber = "";

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
    // Two FG reject documents: the sequence of the month gives 00001 and 00002 (after cleanupRejects reset it).
    firstNumber = (await create(rejectBody(fixture, { qty: 1 }), REJECT_ACTOR)).document.document_number;
    secondNumber = (await create(rejectBody(fixture, { qty: 2 }), REJECT_ACTOR)).document.document_number;
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

describe("Riwayat Reject list: search (AC56, A28)", () => {
    test("AC56: searching 00002 lists the document IRJ-202612-00002 only", async () => {
        const result = await list(QueryItemStockConditionSchema.parse({ search: "00002" }));

        expect(secondNumber).toMatch(/^IRJ-202612-00002$/);
        expect(result.items.map((row) => row.document_number)).toEqual([secondNumber]);
        expect(result.total).toBe(1);
        expect(result.items.every((row) => row.document_number.includes("00002"))).toBe(true);
        expect(firstNumber).not.toBe(secondNumber);
    });

    test("A28: the search matches a part of the number, not only its prefix", async () => {
        const result = await list(QueryItemStockConditionSchema.parse({ search: "0002" }));

        expect(result.items.map((row) => row.document_number)).toEqual([secondNumber]);
    });

    test("A28: the search matches the SKU of the item ignoring case", async () => {
        const result = await list(QueryItemStockConditionSchema.parse({ search: "irj-fg-a" }));

        expect(result.items.map((row) => row.item.id)).toEqual([fixture.fgId, fixture.fgId]);
        expect(result.total).toBe(2);
    });

    test("A28: the search matches the name of the item ignoring case", async () => {
        const result = await list(QueryItemStockConditionSchema.parse({ search: "IRJ FG" }));

        expect(result.total).toBe(2);
        expect(result.items.map((row) => row.document_number).sort()).toEqual([firstNumber, secondNumber].sort());
    });
});

describe("Riwayat Reject list: rows, paging, and sort (A29, AC56)", () => {
    test("AC56: the list shows both documents with the page envelope and the list row fields", async () => {
        const result = await list(QueryItemStockConditionSchema.parse({ search: "IRJ FG" }));

        const parsed = ResponseItemStockConditionListSchema.parse(result);
        expect(parsed).toMatchObject({ total: 2, page: 1, take: 25 });
        expect(parsed.items).toHaveLength(2);
        expect(parsed.items[0]).toMatchObject({
            status: "POSTED",
            operation: "RECLASSIFY",
            version: 1,
            item: { id: fixture.fgId },
            location: { slug: GFG_SLUG, name: "IRJ Gudang FG" },
            qty: expect.any(Number),
            reason: "Kemasan rusak",
            created_by: REJECT_ACTOR.email,
        });
        expect(parsed.items[0]).not.toHaveProperty("balances");
        expect(parsed.items[0]).not.toHaveProperty("posted_at");
    });

    test("A29: the list sorts by document number, descending", async () => {
        const result = await list(QueryItemStockConditionSchema.parse({ search: "IRJ FG", sortBy: "document_number", sortOrder: "desc" }));

        expect(result.items.map((row) => row.document_number)).toEqual([secondNumber, firstNumber]);
    });

    test("D05: the list sorts by document number, ascending, with the second page of one row", async () => {
        const result = await list(QueryItemStockConditionSchema.parse({ search: "IRJ FG", sortBy: "document_number", sortOrder: "asc", page: 2, take: 1 }));

        expect(result.items.map((row) => row.document_number)).toEqual([secondNumber]);
        expect(result.total).toBe(2);
        expect(result.page).toBe(2);
        expect(result.take).toBe(1);
    });

    test("D05: a sort key outside the fixed list is refused by the query schema", () => {
        expect(QueryItemStockConditionSchema.safeParse({ sortBy: "item_id" }).success).toBe(false);
        expect(QueryItemStockConditionSchema.safeParse({ sortBy: "created_at", sortOrder: "asc" }).success).toBe(true);
    });

    test("D05: an unknown filter is ignored, so a status filter does not narrow the list", async () => {
        const params = QueryItemStockConditionSchema.parse({ search: "IRJ FG", status: "REVERSED" });

        const result = await list(params);

        expect(result.total).toBe(2);
    });

    test("the list window: a page above 10,000 rows is refused, and the last page inside it is allowed", () => {
        expect(QueryItemStockConditionSchema.safeParse({ page: 401, take: 25 }).success).toBe(false);
        expect(QueryItemStockConditionSchema.safeParse({ page: 400, take: 25 }).success).toBe(true);
        expect(QueryItemStockConditionSchema.safeParse({ take: 501 }).success).toBe(false);
    });
});

describe("Riwayat Reject list: history stays visible (S7b-8)", () => {
    test("S7b-8: a document of a trashed item still lists", async () => {
        await trashItem(fixture.fgId);
        try {
            const result = await list(QueryItemStockConditionSchema.parse({ search: "IRJ FG" }));

            expect(result.total).toBe(2);
            expect(result.items.map((row) => row.document_number).sort()).toEqual([firstNumber, secondNumber].sort());
        } finally {
            await restoreItem(fixture.fgId);
        }
    });

    test("S7b-8: a document of a trashed Warehouse still lists", async () => {
        await prisma.warehouse.update({ where: { id: fixture.gfgId }, data: { deleted_at: new Date() } });
        try {
            const result = await list(QueryItemStockConditionSchema.parse({ search: "IRJ FG" }));

            expect(result.total).toBe(2);
            expect(result.items.map((row) => row.location.name)).toEqual(["IRJ Gudang FG", "IRJ Gudang FG"]);
        } finally {
            await prisma.warehouse.update({ where: { id: fixture.gfgId }, data: { deleted_at: null } });
        }
    });
});
