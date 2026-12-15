import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ResponseItemStockLocationsSchema } from "@erp/shared/warehouse/stock/stock/stock.schema";
import prisma from "../../../config/prisma.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { IN_TRANSIT_SLUG, ensureSystemWarehouse } from "../../fixtures/system-warehouse.js";
import { cleanupItemStock, get, newWarehouse, tokenWith } from "./stock.fixture.js";

// GET /api/app/warehouse/stock/{fg,rm}/locations (lookup for the filter, the panels, and the import page).
// api.md: live STANDARD Warehouses only. No QC Warehouse, no "Dalam Perjalanan", no Warehouse in Trash.
// Any item type may stock at any Warehouse (AC27), so both lookups list the same Warehouses.

const P = "isn-";
const FG_READ = "warehouse:item-stock:fg:read";
const RM_READ = "warehouse:item-stock:rm:read";

describe("GET /api/app/warehouse/stock/{fg,rm}/locations", () => {
    beforeAll(async () => {
        await cleanupItemStock(P);
        await ensureSystemWarehouse();
        await newWarehouse({ slug: `${P}b-sby`, name: "ISN Bravo", types: ["FINISH_GOODS"] });
        await newWarehouse({ slug: `${P}a-prd`, name: "ISN Alpha", types: ["RAW_MATERIAL"] });
        await newWarehouse({ slug: `${P}c-cbb`, name: "ISN Charlie", types: ["FINISH_GOODS"] });
        await ensureQcWarehouse();
        const trashed = await newWarehouse({ slug: `${P}trash`, name: "ISN Delta", types: ["FINISH_GOODS"] });
        await prisma.warehouse.update({ where: { id: trashed }, data: { deleted_at: new Date() } });
    });

    afterAll(() => cleanupItemStock(P));

    test.each([["fg", FG_READ], ["rm", RM_READ]])("%s: lists the live STANDARD Warehouses in name order only", async (type, perm) => {
        const token = await tokenWith([perm]);
        const res = await get(`/api/app/warehouse/stock/${type}/locations`, token);
        expect(res.status).toBe(200);
        const body = ResponseItemStockLocationsSchema.parse((await res.json()).data);
        const slugs = body.locations.map((location) => location.slug);

        expect(body.locations.filter((location) => location.slug.startsWith(P))).toEqual([
            { slug: `${P}a-prd`, name: "ISN Alpha" },
            { slug: `${P}b-sby`, name: "ISN Bravo" },
            { slug: `${P}c-cbb`, name: "ISN Charlie" },
        ]);
        expect(slugs).not.toContain(`${P}qc`);
        expect(slugs).not.toContain(`${P}trash`);
        expect(slugs).not.toContain(IN_TRANSIT_SLUG);
    });
});

// S4-2c N3: `purpose=disposal` appends the live QC Warehouse for the disposal form. The default list stays STANDARD only (BR50).
describe("GET /api/app/warehouse/stock/{fg,rm}/locations?purpose=disposal (S4-2c N3)", () => {
    const D = "isq-";
    beforeAll(async () => {
        await cleanupItemStock(D);
        await ensureSystemWarehouse();
        await newWarehouse({ slug: `${D}b-sby`, name: "ISQ Bravo", types: ["FINISH_GOODS"] });
        await newWarehouse({ slug: `${D}a-prd`, name: "ISQ Alpha", types: ["RAW_MATERIAL"] });
        await ensureQcWarehouse();
    });
    afterAll(() => cleanupItemStock(D));

    test.each([["fg", FG_READ], ["rm", RM_READ]])("%s: adds the live QC Warehouse to the STANDARD ones, in name order", async (type, perm) => {
        const qc = await ensureQcWarehouse();
        const qcRow = await prisma.warehouse.findUniqueOrThrow({ where: { id: qc.id }, select: { slug: true, name: true } });

        const res = await get(`/api/app/warehouse/stock/${type}/locations?purpose=disposal`, await tokenWith([perm]));

        expect(res.status).toBe(200);
        const body = ResponseItemStockLocationsSchema.parse((await res.json()).data);
        const mine = body.locations.filter((location) => location.slug.startsWith(D));
        expect(mine).toEqual([{ slug: `${D}a-prd`, name: "ISQ Alpha" }, { slug: `${D}b-sby`, name: "ISQ Bravo" }]);
        expect(body.locations).toContainEqual({ slug: qcRow.slug, name: qcRow.name });
        expect(body.locations.map((location) => location.slug)).not.toContain(IN_TRANSIT_SLUG);
        const names = body.locations.map((location) => location.name);
        expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    });

    test("the default list stays STANDARD only: the QC Warehouse is not in it", async () => {
        const qc = await ensureQcWarehouse();

        const res = await get("/api/app/warehouse/stock/fg/locations", await tokenWith([FG_READ]));

        const slugs = ResponseItemStockLocationsSchema.parse((await res.json()).data).locations.map((location) => location.slug);
        expect(slugs).not.toContain(qc.slug);
    });

    test("a trashed QC Warehouse is not added", async () => {
        const qc = await ensureQcWarehouse();
        await prisma.warehouse.update({ where: { id: qc.id }, data: { deleted_at: new Date() } });
        try {
            const res = await get("/api/app/warehouse/stock/fg/locations?purpose=disposal", await tokenWith([FG_READ]));

            const slugs = ResponseItemStockLocationsSchema.parse((await res.json()).data).locations.map((location) => location.slug);
            expect(slugs).not.toContain(qc.slug);
        } finally {
            await ensureQcWarehouse();
        }
    });

    test("an unknown purpose answers 422 at the route", async () => {
        const res = await get("/api/app/warehouse/stock/fg/locations?purpose=other", await tokenWith([FG_READ]));

        expect(res.status).toBe(422);
    });
});

// S22, D10: the lookup holds at most LOCATIONS_MAX live STANDARD Warehouses. Over the bound it refuses; it never cuts the list.
describe("GET /api/app/warehouse/stock/{fg,rm}/locations: bound (S22, D10)", () => {
    const BULK = "isb-";
    const LOCATIONS_MAX = 500;

    const liveStandard = () => prisma.warehouse.count({ where: { deleted_at: null, stock_role: "STANDARD" } });

    // Removes the Warehouses of an earlier case, then adds Warehouses until the live STANDARD count is `total`.
    const fillTo = async (total: number) => {
        await cleanupItemStock(BULK);
        const missing = total - (await liveStandard());
        if (missing > 0) {
            await prisma.warehouse.createMany({
                data: Array.from({ length: missing }, (_, index) => ({ slug: `${BULK}${index}`, name: `ISB ${index}`, type: ["FINISH_GOODS" as const] })),
            });
        }
    };

    beforeAll(async () => {
        await cleanupItemStock(BULK);
    });

    afterAll(() => cleanupItemStock(BULK));

    test("answers 400 when more live STANDARD Warehouses exist than the bound", async () => {
        await fillTo(LOCATIONS_MAX + 1);

        const res = await get("/api/app/warehouse/stock/fg/locations", await tokenWith([FG_READ]));

        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("STOCK_LOCATIONS_TOO_MANY");
    });

    test("answers 200 with every row when the count equals the bound", async () => {
        await fillTo(LOCATIONS_MAX);

        const res = await get("/api/app/warehouse/stock/rm/locations", await tokenWith([RM_READ]));

        expect(res.status).toBe(200);
        expect(ResponseItemStockLocationsSchema.parse((await res.json()).data).locations).toHaveLength(LOCATIONS_MAX);
    });
});
