import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ResponseItemStockOutletListSchema, ResponseItemStockOutletOptionSchema } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import prisma from "../../../../config/prisma.js";
import { list, options } from "../../../../modules/application/warehouse/item-stock/outlet/outlet.service.js";
import { newItem } from "../stock.fixture.js";
import { assignIntegrationClient, cleanupOutletStock, newOutlet, postOutletStock, setOutletReserved, type OutletFixture } from "./outlet.fixture.js";

// The outlet item stock list and the outlet options (api.md → S7f delta: GET /outlet, GET /outlet/options; README BR76, BR84; AC144, AC159).
// Real Postgres. The service answers the DTO that the shared schema holds.

const P = "iol-";
const page = (over: { search?: string; outlet?: string; page?: number; take?: number } = {}) => ({ page: 1, take: 25, ...over });

let tp: OutletFixture;
let other: OutletFixture;
let managed: OutletFixture;
let trashed: OutletFixture;
let gor30: string;
let gor50: string;
let ghost: string;

beforeAll(async () => {
    await cleanupOutletStock(P);
    tp = await newOutlet(P, "tp");
    other = await newOutlet(P, "other");
    managed = await newOutlet(P, "managed");
    trashed = await newOutlet(P, "trashed", { trashed: true });
    gor30 = await newItem("FG", `${P}gor-30`, "IOL GOR 30");
    gor50 = await newItem("FG", `${P}gor-50`, "IOL GOR 50");
    ghost = await newItem("FG", `${P}ghost`, "IOL Ghost");
    // An RM item never holds outlet stock (BR76): it must add no row to any list below.
    await newItem("RM", `${P}rm-alc`, "IOL RM Alc");
});

afterAll(async () => {
    await cleanupOutletStock(P);
});

describe("list", () => {
    test("AC144: an outlet with no item stock shows no FG row", async () => {
        const result = await list(page({ outlet: tp.slug }));

        expect(result.total).toBe(0);
        expect(result.items).toEqual([]);
    });

    test("AC159: a row shows GOOD, RETURN, and Dipesan of RETURN, and Tersedia is RETURN minus Dipesan", async () => {
        await postOutletStock(tp.id, [
            { itemId: gor30, delta: 3 },
            { itemId: gor30, condition: "RETURN", delta: 2 },
        ]);
        await setOutletReserved(gor30, tp.id, 1);

        const result = await list(page({ outlet: tp.slug }));

        expect(ResponseItemStockOutletListSchema.safeParse(result).success).toBe(true);
        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({
            outlet: { slug: tp.slug, name: tp.name },
            item: { id: gor30, sku: `${P}gor-30`, name: "IOL GOR 30" },
            good_qty: 3,
            return_qty: 2,
            return_reserved_qty: 1,
            return_available_qty: 1,
            total_qty: 5,
        });
    });

    test("one row per outlet and item, over several outlets, in outlet then item order", async () => {
        await postOutletStock(other.id, [{ itemId: gor50, delta: 4 }, { itemId: gor30, delta: 1 }]);

        const result = await list(page({ search: P }));

        expect(result.items.map((row) => `${row.outlet.slug}:${row.item.sku}`)).toEqual([
            `${other.slug}:${P}gor-30`,
            `${other.slug}:${P}gor-50`,
            `${tp.slug}:${P}gor-30`,
        ]);
        expect(result.total).toBe(3);
    });

    test("the outlet filter and the search narrow the rows", async () => {
        const byOutlet = await list(page({ outlet: other.slug }));
        const bySearch = await list(page({ search: "gor-50" }));

        expect(byOutlet.items.map((row) => row.item.sku)).toEqual([`${P}gor-30`, `${P}gor-50`]);
        expect(bySearch.items.map((row) => row.item.sku)).toEqual([`${P}gor-50`]);
    });

    test("a balance at 0 and an RM or trashed item add no row", async () => {
        await postOutletStock(tp.id, [{ itemId: ghost, delta: 2 }]);
        await postOutletStock(tp.id, [{ itemId: ghost, delta: -2 }]);
        await postOutletStock(tp.id, [{ itemId: gor50, delta: 1 }]);
        await prisma.item.update({ where: { id: gor50 }, data: { deleted_at: new Date() } });

        const result = await list(page({ outlet: tp.slug }));
        await prisma.item.update({ where: { id: gor50 }, data: { deleted_at: null } });
        // The next tests count the rows of the prefix: the one row of this test leaves.
        await prisma.itemStockMovement.deleteMany({ where: { item_id: gor50, outlet_id: tp.id } });
        await prisma.itemStockBalance.deleteMany({ where: { item_id: gor50, outlet_id: tp.id } });

        expect(result.items.map((row) => row.item.sku)).toEqual([`${P}gor-30`]);
    });

    test("pages cut the rows and total counts all of them", async () => {
        const first = await list(page({ search: P, take: 2 }));
        const second = await list(page({ search: P, take: 2, page: 2 }));

        expect(first.items).toHaveLength(2);
        expect(second.items).toHaveLength(1);
        expect(first.total).toBe(3);
        expect(second.total).toBe(3);
    });

    test("AC159: an outlet that an integration client manages is still listed", async () => {
        await postOutletStock(managed.id, [{ itemId: gor30, delta: 6 }]);
        await assignIntegrationClient(P, managed.id);

        const result = await list(page({ outlet: managed.slug }));

        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({ good_qty: 6 });
    });

    test("an outlet in Trash is not listed", async () => {
        await prisma.itemStockBalance.create({
            data: { item_id: gor30, item_type: "FG", outlet_id: trashed.id, stock_condition: "GOOD", qty: 5 },
        });

        const result = await list(page({ outlet: trashed.slug }));

        expect(result.items).toEqual([]);
    });
});

describe("options", () => {
    test("lists the live outlets with slug, code, and name, and skips an outlet in Trash", async () => {
        const result = await options({ search: P, take: 100 });

        expect(result.map((row) => row.slug)).toEqual([managed.slug, other.slug, tp.slug]);
        for (const row of result) expect(ResponseItemStockOutletOptionSchema.safeParse(row).success).toBe(true);
    });

    test("the search matches the name or the code, and take cuts the answer", async () => {
        const bySearch = await options({ search: "iol-tp", take: 100 });
        const cut = await options({ search: P, take: 1 });

        expect(bySearch.map((row) => row.slug)).toEqual([tp.slug]);
        expect(cut).toHaveLength(1);
    });
});
