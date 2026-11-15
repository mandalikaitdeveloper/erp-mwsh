import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import {
    QueryFGSchema,
    ResponseFGSchema,
    ResponseFGExportRowsSchema,
    type QueryFGDTO,
} from "../../../modules/application/inventory/fg/fg.schema.js";
import { FGImportRowSchema } from "../../../modules/application/inventory/fg/import/import.schema.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "./fg-item.fixture.js";

const PREFIX = "FG-FILTER-";
const CATEGORY_A = "fg-filter-category-a";
const CATEGORY_B = "fg-filter-category-b";
const SIZE_A = 98751;
const SIZE_B = 98752;
let categoryAId: number;
let categoryBId: number;
let sizeAId: number;
let sizeBId: number;
let token: string;

async function cleanup() {
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
    await prisma.itemCategory.deleteMany({ where: { slug: { in: [CATEGORY_A, CATEGORY_B] } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: [SIZE_A, SIZE_B] } } });
}

beforeAll(async () => {
    await cleanup();
    const [categoryA, categoryB, sizeA, sizeB] = await Promise.all([
        prisma.itemCategory.create({ data: { slug: CATEGORY_A, name: "FG Filter A" } }),
        prisma.itemCategory.create({ data: { slug: CATEGORY_B, name: "FG Filter B" } }),
        prisma.finishGoodSize.create({ data: { size: SIZE_A } }),
        prisma.finishGoodSize.create({ data: { size: SIZE_B } }),
    ]);
    categoryAId = categoryA.id;
    categoryBId = categoryB.id;
    sizeAId = sizeA.id;
    sizeBId = sizeB.id;
    // Item master (T6): items with the FG role; category on the item, size on the FG role row.
    for (const { suffix, category_id, size_id } of [
        { suffix: "A1", category_id: categoryAId, size_id: sizeAId },
        { suffix: "A2", category_id: categoryAId, size_id: sizeAId },
        { suffix: "AB", category_id: categoryAId, size_id: sizeBId },
        { suffix: "BA", category_id: categoryBId, size_id: sizeAId },
        { suffix: "BB", category_id: categoryBId, size_id: sizeBId },
    ]) {
        const item = await seedItem({ sku: `${PREFIX}${suffix}`, slug: `fg-filter-${suffix.toLowerCase()}`, name: `FG Filter ${suffix}` });
        await prisma.item.update({ where: { id: item.id }, data: { category_id } });
        await prisma.finishGoodDetail.update({ where: { item_id: item.id }, data: { size_id } });
    }
    token = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: ["inventory:fg:read"],
        is_system: false,
        email: "staff@test.local",
    });
});
afterAll(cleanup);

const query = (filters: QueryFGDTO = {}): QueryFGDTO => QueryFGSchema.parse({
    search: PREFIX,
    sortBy: "sku",
    sortOrder: "asc",
    ...filters,
});
const codes = (suffixes: string[]) => suffixes.map((suffix) => `${PREFIX}${suffix}`);

describe("FG category slug / actual size filters", () => {
    const cases: Array<{ name: string; filters: QueryFGDTO; expected: string[] }> = [
        { name: "category alone", filters: { category_slug: CATEGORY_A }, expected: ["A1", "A2", "AB"] },
        { name: "actual size alone", filters: { size: SIZE_A }, expected: ["A1", "A2", "BA"] },
        { name: "combined AND", filters: { category_slug: CATEGORY_A, size: SIZE_A }, expected: ["A1", "A2"] },
        { name: "unknown category", filters: { category_slug: "fg-filter-missing" }, expected: [] },
        { name: "unknown size", filters: { size: 98753 }, expected: [] },
        { name: "SQL metacharacters remain a literal category", filters: { category_slug: "x' OR 1=1 --" }, expected: [] },
        { name: "missing filters retain all fixtures", filters: {}, expected: ["A1", "A2", "AB", "BA", "BB"] },
    ];

    for (const { name, filters, expected } of cases) {
        test(`${name}: list count, CSV and print agree`, async () => {
            const validated = query(filters);
            const listed = await fgService.list(validated);
            expect(listed.items.map((item) => item.sku)).toEqual(codes(expected));
            expect(listed.total).toBe(expected.length);
            expect(listed.query).toEqual(validated);

            const printed = await fgService.exportRows(validated, { includeForecast: true });
            expect(printed.rows.map((row) => row.sku)).toEqual(codes(expected));
            const csv = await fgService.exportCsv(validated, { includeForecast: true });
            const parsed: unknown = parse(csv.toString("utf8"), { columns: true, bom: true });
            const rows = z.array(z.record(z.string(), z.string())).parse(parsed);
            expect(rows.map((row) => row.SKU)).toEqual(codes(expected));
            for (const row of rows) expect(FGImportRowSchema.safeParse(row).success).toBe(true);
        });
    }

    test("pagination uses the same filtered total while exports ignore page bounds", async () => {
        const filtered = query({ category_slug: CATEGORY_A, size: SIZE_A, take: 1 });
        const first = await fgService.list({ ...filtered, page: 1 });
        const second = await fgService.list({ ...filtered, page: 2 });
        const third = await fgService.list({ ...filtered, page: 3 });
        expect(first.items.map((item) => item.sku)).toEqual(codes(["A1"]));
        expect(second.items.map((item) => item.sku)).toEqual(codes(["A2"]));
        expect(third.items).toEqual([]);
        expect([first.total, second.total, third.total]).toEqual([2, 2, 2]);
        const printed = await fgService.exportRows({ ...filtered, page: 3 }, { includeForecast: true });
        expect(printed.rows.map((row) => row.sku)).toEqual(codes(["A1", "A2"]));
    });

    test("legacy IDs remain compatible and combine with value filters using AND", async () => {
        for (const filters of [
            { category_id: categoryAId, size_id: sizeAId },
            { category_id: categoryAId, size_id: sizeAId, category_slug: CATEGORY_A, size: SIZE_A },
        ]) {
            const listed = await fgService.list(query(filters));
            expect(listed.items.map((item) => item.sku)).toEqual(codes(["A1", "A2"]));
            expect(listed.total).toBe(2);
        }
        for (const filters of [
            { category_id: categoryBId, category_slug: CATEGORY_A },
            { size_id: sizeBId, size: SIZE_A },
        ]) {
            const validated = query(filters);
            const listed = await fgService.list(validated);
            expect(listed.items).toEqual([]);
            expect(listed.total).toBe(0);
            expect((await fgService.exportRows(validated, { includeForecast: true })).rows).toEqual([]);
            const csv = await fgService.exportCsv(validated, { includeForecast: true });
            expect(parse(csv.toString("utf8"), { columns: true, bom: true })).toEqual([]);
        }
    });

    test("full HTTP list/CSV/print preserve filters and serialized response contracts", async () => {
        const params = new URLSearchParams({ search: PREFIX, category_slug: ` ${CATEGORY_A} `, size: String(SIZE_A) });
        const base = "/api/app/inventory/fg";
        const headers = { Authorization: `Bearer ${token}` };
        const response = await app.request(`${base}?${params}`, { headers });
        expect(response.status).toBe(200);
        const body: unknown = await response.json();
        const data = z.object({ data: z.object({
            items: z.array(ResponseFGSchema),
            total: z.number(),
            query: QueryFGSchema,
        }) }).parse(body).data;
        // Default order is updated_at DESC; the seed writes the items one by one.
        expect(data.items.map((item) => item.sku).sort()).toEqual(codes(["A1", "A2"]));
        expect(data.total).toBe(2);
        expect(data.query.category_slug).toBe(CATEGORY_A);
        expect(data.query.size).toBe(SIZE_A);
        expect(data.items[0]?.created_at).toBeInstanceOf(Date);
        const printResponse = await app.request(`${base}/export/print?${params}`, { headers });
        expect(printResponse.status).toBe(200);
        const printBody: unknown = await printResponse.json();
        const printed = z.object({ data: ResponseFGExportRowsSchema }).parse(printBody).data;
        expect(printed.rows.map((row) => row.sku).sort()).toEqual(codes(["A1", "A2"]));
        const csvResponse = await app.request(`${base}/export?${params}`, { headers });
        expect(csvResponse.status).toBe(200);
        expect(csvResponse.headers.get("Content-Type")).toContain("text/csv");
        const csvRows: unknown = parse(await csvResponse.text(), { columns: true, bom: true });
        expect(z.array(z.record(z.string(), z.string())).parse(csvRows).map((row) => row.SKU).sort()).toEqual(codes(["A1", "A2"]));
    });

    test("all full HTTP read endpoints reject invalid category and size with 422", async () => {
        for (const path of ["", "/export", "/export/print"]) {
            for (const invalid of ["category_slug=%20", `category_slug=${"a".repeat(101)}`, "size=0", "size=-1", "size=1.5", "size=nope"]) {
                const response = await app.request(`/api/app/inventory/fg${path}?${invalid}`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                expect(response.status).toBe(422);
            }
        }
    });
});
