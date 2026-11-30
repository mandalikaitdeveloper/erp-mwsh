import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ResponseItemStockLocationsSchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import prisma from "../../../config/prisma.js";
import { IN_TRANSIT_SLUG, ensureSystemWarehouse } from "../../fixtures/system-warehouse.js";
import { cleanupItemStock, get, newWarehouse, tokenWith } from "./stock.fixture.js";

// GET /api/app/warehouse/item-stock/{fg,rm}/locations (lookup for the filter, the panels, and the import page).
// api.md: live STANDARD Warehouses only. No QC Warehouse, no "Dalam Perjalanan", no Warehouse in Trash.
// Any item type may stock at any Warehouse (AC27), so both lookups list the same Warehouses.

const P = "isn-";
const FG_READ = "warehouse:item-stock:fg:read";
const RM_READ = "warehouse:item-stock:rm:read";

describe("GET /api/app/warehouse/item-stock/{fg,rm}/locations", () => {
    beforeAll(async () => {
        await cleanupItemStock(P);
        await ensureSystemWarehouse();
        await newWarehouse({ slug: `${P}b-sby`, name: "ISN Bravo", types: ["FINISH_GOODS"] });
        await newWarehouse({ slug: `${P}a-prd`, name: "ISN Alpha", types: ["RAW_MATERIAL"] });
        await newWarehouse({ slug: `${P}c-cbb`, name: "ISN Charlie", types: ["FINISH_GOODS"] });
        await newWarehouse({ slug: `${P}qc`, name: "ISN Aaa QC", types: ["RAW_MATERIAL"], stockRole: "QC_INCOMING" });
        const trashed = await newWarehouse({ slug: `${P}trash`, name: "ISN Delta", types: ["FINISH_GOODS"] });
        await prisma.warehouse.update({ where: { id: trashed }, data: { deleted_at: new Date() } });
    });

    afterAll(() => cleanupItemStock(P));

    test.each([["fg", FG_READ], ["rm", RM_READ]])("%s: lists the live STANDARD Warehouses in name order only", async (type, perm) => {
        const token = await tokenWith([perm]);
        const res = await get(`/api/app/warehouse/item-stock/${type}/locations`, token);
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
