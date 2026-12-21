import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseStockOpnameItemSchema } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { PERM, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, type Person } from "./fixtures.js";
import { newItem, newWarehouse } from "../stock/stock.fixture.js";

// S12f BR34, AC54: a converted opname (ITEM header, lines that name an item, no entity identity) is read through the item master only.
// The frozen finish_goods and raw_materials tables are not read: the arch test frozen-legacy-tables proves it for every module file.

const PREFIX = "soconv";
const WH = "soconv-wh-";
const SKU = "soconv-i-";
const LINES = 12;
const base = "/api/app/warehouse/stock-opname";
let pj: Person;
let token: string;
let warehouseId: string;

const call = (method: string, path: string, authorization: string | null) =>
    app.request(path, { method, headers: authorization ? { Authorization: `Bearer ${authorization}` } : {} });

async function clean() {
    await cleanupOpnames(WH);
    const items = { sku: { startsWith: SKU } };
    await prisma.itemStockBalance.deleteMany({ where: { item: items } });
    await prisma.item.deleteMany({ where: items });
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    warehouseId = await newWarehouse({ slug: `${WH}a`, name: "SOCONV A", types: ["FINISH_GOODS"] });
    pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write, PERM.approve]);
    token = await encryptAccess({ sub: pj.id, role: "test", perms: pj.perms, is_system: false, email: pj.email });
});

afterEach(clean);

afterAll(async () => {
    await clean();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    await cleanupRbacFixtures(PREFIX);
});

describe("GET /warehouse/stock-opname/:slug/items of a converted opname (AC54, BR34)", () => {
    test("answers 200 with every line showing the item SKU and name", async () => {
        const lines = [];
        for (let index = 1; index <= LINES; index += 1) {
            const sku = `${SKU}${String(index).padStart(3, "0")}`;
            lines.push({ itemId: await newItem("FG", sku, `Parfum Konversi ${index}`), itemType: "FG" as const, systemQty: 10, countedQty: 10 });
        }
        const row = await createItemOpnameRow({ warehouseId, pjId: pj.id, status: "POSTED", lines });

        const res = await call("GET", `${base}/${row.slug}/items?take=100&sortBy=sku&sortOrder=asc`, token);

        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { items: unknown[]; total: number } };
        expect(body.data.total).toBe(LINES);
        const items = body.data.items.map((item) => ResponseStockOpnameItemSchema.parse(item));
        expect(items.map((item) => item.sku)).toEqual(Array.from({ length: LINES }, (_, index) => `${SKU}${String(index + 1).padStart(3, "0")}`));
        expect(items.map((item) => item.name)).toEqual(Array.from({ length: LINES }, (_, index) => `Parfum Konversi ${index + 1}`));
    });

    test("answers 401 without a token", async () => {
        const row = await createItemOpnameRow({ warehouseId, pjId: pj.id, status: "POSTED" });

        expect((await call("GET", `${base}/${row.slug}/items`, null)).status).toBe(401);
    });
});
