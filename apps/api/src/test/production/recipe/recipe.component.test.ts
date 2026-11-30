import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseProductionRecipeComponentSchema } from "@erp/shared/production/recipe/recipe.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import {
    PREFIX,
    RECIPE_URL,
    READ_PERMS,
    bearer,
    cleanup,
    mint,
    seedChannels,
    seedFg,
    seedIssuance,
    seedPreferredSupplier,
    seedRecipe,
    seedRm,
    setItem,
} from "./recipe.fixture.js";

// GET /api/app/production/recipe/components/:item_id: the component detail page (T9, BR28, BR8).

const PERIOD = "start_month=11&start_year=2026&horizon=4";
const COMMERCIAL_PERMS = [...READ_PERMS, "item:rm:read", "supplier:read"];
const SUPPLIER_NAME = "PT Kaca Jaya";

const component = (token: string | null, itemId: string) =>
    app.request(`${RECIPE_URL}/components/${itemId}?${PERIOD}`, { headers: token ? bearer(token) : {} });

async function componentBody(token: string, itemId: string) {
    const response = await component(token, itemId);
    expect(response.status).toBe(200);
    return ResponseProductionRecipeComponentSchema.parse(((await response.json()) as { data: unknown }).data);
}

// FO-AAA is used by GOR-30 (active) and by MYS-50 (discontinued). Only the active FG item counts (flow.md → Reads).
async function seedComponentUse() {
    const gor = await seedFg(`${PREFIX}GOR-30`);
    const mys = await seedFg(`${PREFIX}MYS-50`);
    await setItem(mys.id, { status: "DISCONTINUE" });
    const fo = await seedRm(`${PREFIX}FO-AAA`);
    await seedRecipe(gor.id, [{ component_item_id: fo.id, quantity: 0.9, use_size_calc: true }]);
    await seedRecipe(mys.id, [{ component_item_id: fo.id, quantity: 1 }]);
    await seedChannels();
    await seedIssuance(gor.id, "SHOPEE", 2026, 10, 110);
    return { fo };
}

let fullAccess: string;
let readOnly: string;

beforeAll(async () => {
    fullAccess = await mint(COMMERCIAL_PERMS);
    readOnly = await mint(READ_PERMS);
});

beforeEach(async () => {
    await cleanup();
});

describe("AC62: the component detail shows its FG items, their history, and the supplier", () => {
    test("FO-AAA with a preferred row of PT Kaca Jaya at 2500.5 IDR lists GOR-30 with its history and the supplier", async () => {
        const { fo } = await seedComponentUse();
        await seedPreferredSupplier(fo.id, { code: "KACA", name: SUPPLIER_NAME, price: 2500.5 });

        const body = await componentBody(fullAccess, fo.id);

        expect(body.component.sku).toBe(`${PREFIX}FO-AAA`);
        expect(body.allocations.map((row) => row.sku)).toEqual([`${PREFIX}GOR-30`]);
        expect(body.affected_fg_count).toBe(1);
        expect(body.allocations[0]?.history.map((month) => month.amount)).toEqual([
            { available: true, value: 0 },
            { available: true, value: 0 },
            { available: true, value: 0 },
            { available: true, value: 110 },
        ]);
        expect(body.commercial_access).toBe(true);
        expect(body.commercial).toMatchObject({ supplier_name: SUPPLIER_NAME, price: 2500.5, currency: "IDR" });
    });
});

describe("AC69: the history shows without the commercial keys, and the supplier shows with them", () => {
    test("a read-only token sees the history, an unavailable stock, and no supplier row", async () => {
        const { fo } = await seedComponentUse();
        await seedPreferredSupplier(fo.id, { code: "KACA", name: SUPPLIER_NAME, price: 2500.5 });

        const body = await componentBody(readOnly, fo.id);

        expect(body.allocations).toHaveLength(1);
        expect(body.stock).toEqual({ available: false, value: null });
        expect(body.commercial_access).toBe(false);
        expect(body.commercial).toBeUndefined();
        expect(JSON.stringify(body)).not.toContain(SUPPLIER_NAME);
    });

    test("adding item:rm:read and supplier:read shows the supplier row", async () => {
        const { fo } = await seedComponentUse();
        await seedPreferredSupplier(fo.id, { code: "KACA", name: SUPPLIER_NAME, price: 2500.5 });

        const body = await componentBody(fullAccess, fo.id);

        expect(body.commercial?.supplier_name).toBe(SUPPLIER_NAME);
    });
});

describe("AB12, BR8: the commercial block needs the component read key and the supplier key", () => {
    test("AB12: item:rm:read without supplier:read hides the supplier and the price", async () => {
        const { fo } = await seedComponentUse();
        await seedPreferredSupplier(fo.id, { code: "KACA", name: SUPPLIER_NAME, price: 2500.5 });
        const withoutSupplierKey = await mint([...READ_PERMS, "item:rm:read"]);

        const body = await componentBody(withoutSupplierKey, fo.id);

        expect(body.commercial_access).toBe(false);
        expect(JSON.stringify(body)).not.toContain(SUPPLIER_NAME);
    });

    test("AB12: supplier:read without item:rm:read hides the supplier and the price", async () => {
        const { fo } = await seedComponentUse();
        await seedPreferredSupplier(fo.id, { code: "KACA", name: SUPPLIER_NAME, price: 2500.5 });
        const withoutItemKey = await mint([...READ_PERMS, "supplier:read"]);

        const body = await componentBody(withoutItemKey, fo.id);

        expect(body.commercial_access).toBe(false);
        expect(JSON.stringify(body)).not.toContain(SUPPLIER_NAME);
    });

    test("BR8: a fragrance supplier stays hidden without supplier:fragrance:read", async () => {
        const { fo } = await seedComponentUse();
        await seedPreferredSupplier(fo.id, { code: "FRAG", name: "PT Aroma Prima", price: 900, is_fragrance: true });
        const withoutFragranceKey = await mint(COMMERCIAL_PERMS);
        const withFragranceKey = await mint([...COMMERCIAL_PERMS, "supplier:fragrance:read"]);

        const hidden = await componentBody(withoutFragranceKey, fo.id);
        const shown = await componentBody(withFragranceKey, fo.id);

        expect(hidden.commercial_access).toBe(false);
        expect(shown.commercial?.supplier_name).toBe("PT Aroma Prima");
    });
});

describe("the component detail reads the period and the totals", () => {
    test("the period echoes the anchor, and the totals sum the history of the active FG items", async () => {
        const { fo } = await seedComponentUse();

        const body = await componentBody(readOnly, fo.id);

        expect(body.period).toEqual({ start_month: 11, start_year: 2026, horizon: 4 });
        expect(body.totals.history.map((month) => month.amount)).toEqual([
            { available: true, value: 0 },
            { available: true, value: 0 },
            { available: true, value: 0 },
            { available: true, value: 110 },
        ]);
        expect(body.totals.monthly).toEqual({ available: false, value: null });
        expect(body.total_requirement).toEqual({ available: false, value: null });
        expect(body.stock_gap).toEqual({ available: false, value: null });
    });
});

describe("AB8: the component detail needs production:recipe:read", () => {
    test("no token answers 401 and a token without the key answers 403", async () => {
        const { fo } = await seedComponentUse();
        const noKey = await mint([]);

        expect((await component(null, fo.id)).status).toBe(401);
        expect((await component(noKey, fo.id)).status).toBe(403);
    });
});
