import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ResponseItemStockTabSchema } from "@erp/shared/warehouse/item-stock/tab/tab.schema";
import prisma from "../../../config/prisma.js";
import { cleanupItemStock, findRow, get, newItem, newWarehouse, postStock, tokenWith, query, trashItem, type StockLine } from "./stock.fixture.js";

// GET /api/app/warehouse/:slug/item-stock (Detail Gudang tab, api.md → Endpoints). Covers AC25 (cross-scope read
// answers 404; the Warehouse list of the scoped user omits grm-prd), AC36 API part (both item types in one Warehouse,
// no 422 for an RM item), BR40 (Trash and system Warehouse answer 404), AB4, include_zero, 401 and 403.
// The key is warehouse:stock:read, the same key as the old Warehouse stock route (BR30). Its rows are from the new tables only.

const STOCK = "warehouse:stock:read";
const P = "istr-";
const SBY = `${P}gfg-sby`;
const PRD = `${P}grm-prd`;
const TRS = `${P}gfg-trs`;
const tabPath = (slug: string, params: Record<string, string> = {}) =>
    `/api/app/warehouse/${slug}/item-stock?${query(params)}`;

describe("GET /api/app/warehouse/:slug/item-stock (Detail Gudang tab)", () => {
    let sbyId = "";
    let prdId = "";
    let scoped = "";
    let all = "";

    beforeAll(async () => {
        await cleanupItemStock(P);
        sbyId = await newWarehouse({ slug: SBY, name: "ISTR Sidoarjo", types: ["FINISH_GOODS"] });
        prdId = await newWarehouse({ slug: PRD, name: "ISTR Produksi", types: ["RAW_MATERIAL"] });
        await newWarehouse({ slug: TRS, name: "ISTR Sampah", types: ["FINISH_GOODS"] });

        const ktb = await newItem("FG", `${P}KTB-OTB`, `${P}Ktb Otb`);
        const fo = await newItem("RM", `${P}FO-AAA`, `${P}Fo Aaa`);
        const del = await newItem("FG", `${P}DEL-01`, `${P}Del 01`);
        const live = await newItem("RM", `${P}FO-LIVE`, `${P}Fo Live`);
        const sbyLines: StockLine[] = [
            { itemId: ktb, itemType: "FG", delta: 12 },
            { itemId: fo, itemType: "RM", delta: 2.5 },
            { itemId: del, itemType: "FG", delta: 3 },
        ];
        await postStock(sbyId, sbyLines);
        await postStock(prdId, [
            { itemId: ktb, itemType: "FG", delta: 12 },
            { itemId: live, itemType: "RM", delta: 15 },
        ]);
        await trashItem(del);

        scoped = await tokenWith([STOCK, `warehouse:read:${SBY}`]);
        all = await tokenWith([STOCK, "warehouse:read"]);
    });

    afterAll(async () => {
        await cleanupItemStock(P);
    });

    describe("authentication and permission", () => {
        test("401 without a token", async () => {
            expect((await get(tabPath(SBY))).status).toBe(401);
        });

        test("403 without the stock key", async () => {
            expect((await get(tabPath(SBY), await tokenWith([`warehouse:read:${SBY}`]))).status).toBe(403);
        });
    });

    describe("scope and Warehouse state", () => {
        test("AB4 and AC25: a user with warehouse:read:gfg-sby only gets 404 for grm-prd", async () => {
            const res = await get(tabPath(PRD), scoped);

            expect(res.status).toBe(404);
        });

        test("AC25: the Warehouse list of the scoped user does not name grm-prd", async () => {
            const res = await get(`/api/app/warehouse?take=100`, scoped);
            expect(res.status).toBe(200);
            const slugs = ((await res.json()).data.items as Array<{ slug: string }>).map((row) => row.slug);

            expect(slugs).toContain(SBY);
            expect(slugs).not.toContain(PRD);
        });

        test("200 for the scoped user on its own Warehouse", async () => {
            expect((await get(tabPath(SBY), scoped)).status).toBe(200);
        });

        test("BR40: a Warehouse in Trash answers 404", async () => {
            await prisma.warehouse.update({ where: { id: sbyId }, data: { deleted_at: new Date() } });
            try {
                expect((await get(tabPath(SBY), all)).status).toBe(404);
            } finally {
                await prisma.warehouse.update({ where: { id: sbyId }, data: { deleted_at: null } });
            }
        });

        test("BR40: the system Warehouse answers 404", async () => {
            const inTransit = await prisma.warehouse.findFirstOrThrow({ where: { stock_role: "IN_TRANSIT" }, select: { slug: true } });

            expect((await get(tabPath(inTransit.slug), all)).status).toBe(404);
        });

        test("404 for a Warehouse slug that does not exist", async () => {
            expect((await get(tabPath(`${P}tidak-ada`), all)).status).toBe(404);
        });
    });

    describe("the tab body", () => {
        test("AC7: the tab Stok of grm-prd shows 15 for FO-LIVE, with no month field in the body and none in its rows", async () => {
            const res = await get(tabPath(PRD, { search: `${P}FO-LIVE` }), all);
            expect(res.status).toBe(200);
            const data = (await res.json()).data;
            const parsed = ResponseItemStockTabSchema.parse(data);

            expect(findRow(parsed.items, `${P}FO-LIVE`)).toMatchObject({ item_type: "RM", good_qty: 15, total_qty: 15 });
            expect(data).not.toHaveProperty("period_month");
            expect(data.items[0]).toHaveProperty("item_id");
        });

        test("AC7: an old link with period_month answers 200 and shows the live balance", async () => {
            const res = await get(tabPath(PRD, { search: `${P}FO-LIVE`, period_month: "2026-01" }), all);
            expect(res.status).toBe(200);

            expect(findRow(ResponseItemStockTabSchema.parse((await res.json()).data).items, `${P}FO-LIVE`)).toMatchObject({ total_qty: 15 });
        });

        test("AC36: both item types in one Warehouse with no 422 for an RM item", async () => {
            const res = await get(tabPath(SBY), all);
            expect(res.status).toBe(200);
            const parsed = ResponseItemStockTabSchema.parse((await res.json()).data);

            expect(findRow(parsed.items, `${P}KTB-OTB`)).toMatchObject({ item_type: "FG", good_qty: 12 });
            expect(findRow(parsed.items, `${P}FO-AAA`)).toMatchObject({ item_type: "RM", good_qty: 2.5, total_qty: 2.5 });
        });

        test("BR40: a trashed item is not in the body", async () => {
            const res = await get(tabPath(SBY, { include_zero: "true" }), all);
            const parsed = ResponseItemStockTabSchema.parse((await res.json()).data);

            expect(parsed.items.some((row) => row.sku === `${P}DEL-01`)).toBe(false);
        });

        test("item_type narrows the body to one type; an unknown type answers 422", async () => {
            const rm = await get(tabPath(SBY, { item_type: "RM" }), all);
            const parsed = ResponseItemStockTabSchema.parse((await rm.json()).data);
            expect(parsed.items.map((row) => row.item_type)).toEqual(["RM"]);

            expect((await get(tabPath(SBY, { item_type: "XX" }), all)).status).toBe(422);
        });

        test("ADR 0026: take=500 answers 200 with take 500, take=501 answers 422 VALIDATION_ERROR, and no take answers 25", async () => {
            const max = await get(tabPath(SBY, { take: "500" }), all);
            expect(max.status).toBe(200);
            expect(ResponseItemStockTabSchema.parse((await max.json()).data).take).toBe(500);

            const over = await get(tabPath(SBY, { take: "501" }), all);
            expect(over.status).toBe(422);
            expect((await over.json()).code).toBe("VALIDATION_ERROR");

            expect(ResponseItemStockTabSchema.parse((await (await get(tabPath(SBY), all)).json()).data).take).toBe(25);
        });

        test("include_zero lists an item with no stock in this Warehouse", async () => {
            // The item exists before the first read, so the default read hides a row that could be shown.
            const newItemId = await newItem("FG", `${P}NEW-01`, `${P}New 01`);
            const hidden = ResponseItemStockTabSchema.parse((await (await get(tabPath(SBY), all)).json()).data);
            expect(hidden.items.some((row) => row.sku === `${P}NEW-01`)).toBe(false);

            const shown = ResponseItemStockTabSchema.parse((await (await get(tabPath(SBY, { include_zero: "true", search: `${P}NEW-01` }), all)).json()).data);
            expect(findRow(shown.items, `${P}NEW-01`)).toMatchObject({ item_id: newItemId, total_qty: 0 });
        });
    });
});
