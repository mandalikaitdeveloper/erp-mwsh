import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { get, tokenWith } from "../stock.fixture.js";
import {
    GFG_SLUG,
    IOR_PREFIX,
    OUTLET_KEY,
    cleanupOutletReturns,
    newOutletReturnFixture,
    type OutletReturnFixture,
} from "./outlet-return.fixture.js";

// The outlet picker of the receipt form (api.md → Endpoints; ADR 0026 list cap; T14 F3 of the BE security review).
// The picker answers at most 500 outlets, ordered by name. The cap bounds the answer when many outlets supply one Warehouse.

const OPTIONS = "/api/app/warehouse/item-stock/fg/outlet-return/outlet-options";
const OPTION_CAP = 500;
const EXTRA_OUTLETS = OPTION_CAP + 1;

let fixture: OutletReturnFixture;

beforeEach(async () => {
    fixture = await newOutletReturnFixture();
});

afterAll(cleanupOutletReturns);

describe("GET /fg/outlet-return/outlet-options (ADR 0026, T14 F3)", () => {
    test("answers at most 500 outlets ordered by name, and the 501st outlet by name is left out", async () => {
        // 501 live outlets of the same Warehouse, named with a fixed width so the name order is the number order.
        const names = Array.from({ length: EXTRA_OUTLETS }, (_, index) => `IOR Cap ${String(index + 1).padStart(3, "0")}`);
        await prisma.outlet.createMany({
            data: names.map((name, index) => {
                const number = String(index + 1).padStart(3, "0");
                return { slug: `${IOR_PREFIX}cap-${number}`, code: `ior-cap-${number}`, name };
            }),
        });
        const created = await prisma.outlet.findMany({ where: { code: { startsWith: "ior-cap-" } }, select: { id: true } });
        await prisma.outletWarehouse.createMany({
            data: created.map((outlet) => ({ outlet_id: outlet.id, warehouse_id: fixture.gfgId, priority: 1 })),
        });

        const res = await get(`${OPTIONS}?location_slug=${GFG_SLUG}`, await tokenWith([OUTLET_KEY]));
        const rows = (await res.json()).data as { name: string }[];

        expect(res.status).toBe(200);
        expect(rows).toHaveLength(OPTION_CAP);
        expect(rows[0]?.name).toBe("IOR Cap 001");
        expect(rows.at(-1)?.name).toBe("IOR Cap 500");
    });
});
