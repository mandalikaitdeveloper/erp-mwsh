import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import { ResponseItemSchema } from "@erp/shared/item/item.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createItem, listItems } from "../../../modules/application/item/shared/item.shared.js";
import type { SupplierReadAccess } from "../../../modules/application/item/shared/item-supplier.shared.js";
import { TEST_STAFF_ID } from "../../setup.js";

// Item purchase data (docs/modules/item/purchase/): the read path of the supplier rows, the
// readable supplier filter and search, and the "Rencanakan Pembelian" filter (T08).

const PREFIX = "IPR-";
const URL = "/api/app/item";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9941;
const GENERAL_SLUG = "ipr-kaca-jaya";
const FRAGRANCE_SLUG = "ipr-aroma-prima";
const ACTIVITY_EMAIL_PREFIX = "item-ipr-";

const tokens: Record<"fgReader" | "fgReaderNoSupplier" | "rmReader" | "rmReaderFragrance", string> = {
    fgReader: "",
    fgReaderNoSupplier: "",
    rmReader: "",
    rmReaderFragrance: "",
};

const GENERAL_ACCESS: SupplierReadAccess = { general: true, fragrance: false };
const FRAGRANCE_ACCESS: SupplierReadAccess = { general: true, fragrance: true };

type Currency = "IDR" | "USD" | "CNY" | "EUR" | "JPY";

type RowInput = {
    supplier_slug: string;
    unit_price: number;
    currency: Currency;
    min_buy?: number | null;
    lead_time?: number | null;
    is_preferred?: boolean;
};

const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const fgData = (sku: string) => ({
    sku,
    name: `${PREFIX}Parfum Item`,
    category: `${PREFIX}Parfum`,
    unit: UNIT,
    size: SIZE,
    gender: "WOMEN" as const,
});
const rmData = (sku: string) => ({
    sku,
    name: `${PREFIX}Botol`,
    category: `${PREFIX}Botol`,
    unit: UNIT,
});

const seedFg = (sku: string, extra: { plan_purchase?: boolean; suppliers?: RowInput[] } = {}) =>
    createItem({ type: "FG", data: { ...fgData(sku), ...extra } }, "seed@test.local");
const seedRm = (sku: string, extra: { suppliers?: RowInput[] } = {}) =>
    createItem({ type: "RM", data: { ...rmData(sku), ...extra } }, "seed@test.local");

type ListItem = { sku: string; plan_purchase?: boolean; suppliers?: Array<{ supplier_slug: string }> };

const list = async (type: "fg" | "rm", query: string, token: string) => {
    const response = await app.request(`${URL}/${type}?${query}`, { headers: auth(token) });
    const body = (await response.json()) as { data?: { items: unknown[]; total: number } };
    const items: ListItem[] = body.data ? body.data.items.map((item) => ResponseItemSchema.parse(item)) : [];
    return { status: response.status, items, total: body.data?.total ?? 0 };
};
const skus = (items: ListItem[]) => items.map((item) => item.sku).sort();

const detail = async (type: "fg" | "rm", id: string, token: string) => {
    const response = await app.request(`${URL}/${type}/${id}`, { headers: auth(token) });
    const body = (await response.json()) as { data?: unknown };
    return { status: response.status, data: body.data ? ResponseItemSchema.parse(body.data) : null };
};

const report = async (type: "fg" | "rm", query: Record<string, unknown>, token: string) => {
    const response = await app.request(`${URL}/${type}/report/print`, {
        method: "POST",
        headers: { ...auth(token), "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "ALL", query }),
    });
    const body = (await response.json()) as { data?: { total: number; rows: unknown[] } };
    return { status: response.status, total: body.data?.total ?? 0, rows: body.data?.rows ?? [] };
};

async function seedSuppliers(): Promise<void> {
    await prisma.supplier.createMany({
        data: [
            { code: `${PREFIX}SUP-G`, name: `${PREFIX}PT Kaca Jaya`, slug: GENERAL_SLUG, country: "Indonesia", source: "LOCAL", currency: "IDR" },
            { code: `${PREFIX}SUP-F`, name: `${PREFIX}Aroma Prima`, slug: FRAGRANCE_SLUG, country: "Indonesia", source: "LOCAL", currency: "IDR", is_fragrance: true },
        ],
    });
}

async function cleanup(): Promise<void> {
    // Items cascade their supplier rows (BR14); the suppliers go after them (Restrict FK).
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({
        where: { OR: [{ slug: { startsWith: PREFIX.toLowerCase() } }, { name: { startsWith: PREFIX } }] },
    });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: ACTIVITY_EMAIL_PREFIX } } });
}

beforeAll(async () => {
    tokens.fgReader = await mint(["item:fg:read", "supplier:read"], `${ACTIVITY_EMAIL_PREFIX}fg-reader@test.local`);
    tokens.fgReaderNoSupplier = await mint(["item:fg:read"], `${ACTIVITY_EMAIL_PREFIX}fg-plain@test.local`);
    tokens.rmReader = await mint(["item:rm:read", "supplier:read"], `${ACTIVITY_EMAIL_PREFIX}rm-reader@test.local`);
    tokens.rmReaderFragrance = await mint(
        ["item:rm:read", "supplier:read", "supplier:fragrance:read"],
        `${ACTIVITY_EMAIL_PREFIX}rm-fragrance@test.local`,
    );
});

beforeEach(async () => {
    await cleanup();
    await seedSuppliers();
});
afterAll(cleanup);

describe("BR10: the detail row carries the supplier code", () => {
    test("BR10: a detail row of an item carries the code of its supplier", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [{ supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR", is_preferred: true }],
        });

        const shown = await detail("rm", rm.id, tokens.rmReader);

        expect(shown.status).toBe(200);
        expect(shown.data?.suppliers).toEqual([
            expect.objectContaining({ supplier_slug: GENERAL_SLUG, supplier_code: `${PREFIX}SUP-G`, is_preferred: true }),
        ]);
    });
});

describe("AC14: the detail shows the readable supplier rows only (BR8)", () => {
    test("AC14: an actor without supplier:fragrance:read sees only the general row and cannot edit the rows", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [
                { supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR" },
                { supplier_slug: FRAGRANCE_SLUG, unit_price: 900, currency: "IDR", is_preferred: true },
            ],
        });

        const hidden = await detail("rm", rm.id, tokens.rmReader);
        const shown = await detail("rm", rm.id, tokens.rmReaderFragrance);

        expect(hidden.status).toBe(200);
        expect(hidden.data?.suppliers?.map((entry) => entry.supplier_slug)).toEqual([GENERAL_SLUG]);
        expect(hidden.data?.can_edit_suppliers).toBe(false);
        expect(shown.data?.suppliers?.map((entry) => entry.supplier_slug)).toEqual([FRAGRANCE_SLUG, GENERAL_SLUG]);
        expect(shown.data?.can_edit_suppliers).toBe(true);
    });

    test("S10: the list drops the rows the actor cannot read and keeps plan_purchase on every row", async () => {
        await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [
                { supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR" },
                { supplier_slug: FRAGRANCE_SLUG, unit_price: 900, currency: "IDR", is_preferred: true },
            ],
        });
        await seedFg(`${PREFIX}GOR-30`, {
            plan_purchase: true,
            suppliers: [{ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR", is_preferred: true }],
        });

        const rmHidden = await list("rm", `search=${PREFIX}`, tokens.rmReader);
        const rmShown = await list("rm", `search=${PREFIX}`, tokens.rmReaderFragrance);
        const fg = await list("fg", `search=${PREFIX}`, tokens.fgReader);

        expect(rmHidden.items[0]?.suppliers?.map((entry) => entry.supplier_slug)).toEqual([GENERAL_SLUG]);
        expect(rmShown.items[0]?.suppliers?.map((entry) => entry.supplier_slug)).toEqual([FRAGRANCE_SLUG, GENERAL_SLUG]);
        expect(fg.items[0]?.plan_purchase).toBe(true);
        expect(fg.items[0]?.suppliers?.map((entry) => entry.supplier_slug)).toEqual([GENERAL_SLUG]);
    });
});

describe("AC21: the Rencanakan Pembelian filter (BR11)", () => {
    test("AC21: plan_purchase true lists only the FG item with the setting on; false lists the other", async () => {
        await seedFg(`${PREFIX}GOR-30`, { plan_purchase: true });
        await seedFg(`${PREFIX}GOR-31`);

        const on = await list("fg", `search=${PREFIX}&plan_purchase=true`, tokens.fgReader);
        const off = await list("fg", `search=${PREFIX}&plan_purchase=false`, tokens.fgReader);

        expect(skus(on.items)).toEqual([`${PREFIX}GOR-30`]);
        expect(on.items[0]?.plan_purchase).toBe(true);
        expect(skus(off.items)).toEqual([`${PREFIX}GOR-31`]);
        expect(off.items[0]?.plan_purchase).toBe(false);
    });

    test("the RM list refuses plan_purchase with 422", async () => {
        expect((await list("rm", "plan_purchase=true", tokens.rmReader)).status).toBe(422);
    });
});

describe("AC22: the supplier filter and the supplier name search (BR12)", () => {
    test("AC22: an RM item with PT Kaca Jaya shows on its supplier filter and on the 'kaca' search", async () => {
        await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [{ supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR", is_preferred: true }],
        });

        const bySlug = await list("rm", `supplier_slug=${GENERAL_SLUG}`, tokens.rmReader);
        const bySearch = await list("rm", "search=kaca", tokens.rmReader);

        expect(skus(bySlug.items)).toEqual([`${PREFIX}BTL-30`]);
        expect(skus(bySearch.items)).toEqual([`${PREFIX}BTL-30`]);
    });

    test("the FG list filters and searches by the readable supplier too", async () => {
        await seedFg(`${PREFIX}GOR-30`, {
            plan_purchase: true,
            suppliers: [{ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR", is_preferred: true }],
        });

        const bySlug = await list("fg", `supplier_slug=${GENERAL_SLUG}`, tokens.fgReader);
        const bySearch = await list("fg", "search=kaca", tokens.fgReader);

        expect(skus(bySlug.items)).toEqual([`${PREFIX}GOR-30`]);
        expect(skus(bySearch.items)).toEqual([`${PREFIX}GOR-30`]);
    });

    test("an unknown supplier slug gives an empty list, not an error", async () => {
        await seedRm(`${PREFIX}BTL-30`);

        const result = await list("rm", "supplier_slug=ipr-tidak-ada", tokens.rmReader);

        expect(result.status).toBe(200);
        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
    });
});

describe("AC23: a supplier the actor cannot read never matches (BR8, BR12)", () => {
    test("AC23: an item with Aroma Prima only does not match 'aroma' for an actor without supplier:fragrance:read", async () => {
        await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [{ supplier_slug: FRAGRANCE_SLUG, unit_price: 900, currency: "IDR", is_preferred: true }],
        });

        const hiddenSearch = await list("rm", "search=aroma", tokens.rmReader);
        const hiddenSlug = await list("rm", `supplier_slug=${FRAGRANCE_SLUG}`, tokens.rmReader);
        const shownSearch = await list("rm", "search=aroma", tokens.rmReaderFragrance);
        const shownSlug = await list("rm", `supplier_slug=${FRAGRANCE_SLUG}`, tokens.rmReaderFragrance);

        expect(hiddenSearch.items).toEqual([]);
        expect(hiddenSlug.items).toEqual([]);
        expect(skus(shownSearch.items)).toEqual([`${PREFIX}BTL-30`]);
        expect(skus(shownSlug.items)).toEqual([`${PREFIX}BTL-30`]);
    });

    test("an actor without supplier:read matches no supplier name and no supplier slug", async () => {
        await seedFg(`${PREFIX}GOR-30`, {
            plan_purchase: true,
            suppliers: [{ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR", is_preferred: true }],
        });

        const bySearch = await list("fg", "search=kaca", tokens.fgReaderNoSupplier);
        const bySlug = await list("fg", `supplier_slug=${GENERAL_SLUG}`, tokens.fgReaderNoSupplier);
        const plainList = await list("fg", `search=${PREFIX}`, tokens.fgReaderNoSupplier);
        const readable = await list("fg", "search=kaca", tokens.fgReader);

        expect(bySearch.items).toEqual([]);
        expect(bySlug.items).toEqual([]);
        expect(skus(readable.items)).toEqual([`${PREFIX}GOR-30`]);
        expect(plainList.items[0]?.suppliers).toEqual([]);
    });
});

describe("AB4: cross-type ids", () => {
    test("AB4: an RM id on the FG detail and an FG id on the RM detail answer 404", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`);
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const rmOnFg = await detail("fg", rm.id, tokens.fgReader);
        const fgOnRm = await detail("rm", fg.id, tokens.rmReader);

        expect([rmOnFg.status, fgOnRm.status]).toEqual([404, 404]);
    });
});

describe("BR8, BR12: the report obeys the supplier access", () => {
    test("a report filter on an unreadable supplier gives no row; on a readable one it gives the row", async () => {
        await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [
                { supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR" },
                { supplier_slug: FRAGRANCE_SLUG, unit_price: 900, currency: "IDR", is_preferred: true },
            ],
        });

        const general = await report("rm", { supplier_slug: GENERAL_SLUG }, tokens.rmReader);
        const hidden = await report("rm", { supplier_slug: FRAGRANCE_SLUG }, tokens.rmReader);
        const shown = await report("rm", { supplier_slug: FRAGRANCE_SLUG }, tokens.rmReaderFragrance);

        expect([general.total, hidden.total, shown.total]).toEqual([1, 0, 1]);
    });

    test("the report search matches a readable supplier name only", async () => {
        await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [{ supplier_slug: FRAGRANCE_SLUG, unit_price: 900, currency: "IDR", is_preferred: true }],
        });

        const hidden = await report("rm", { search: "aroma" }, tokens.rmReader);
        const shown = await report("rm", { search: "aroma" }, tokens.rmReaderFragrance);

        expect([hidden.total, shown.total]).toEqual([0, 1]);
    });
});

describe("D09, N5: the list stays one query plus the count", () => {
    const countStatements = async (query: Parameters<typeof listItems>[1], access: SupplierReadAccess) => {
        const spy = spyOn(pg.Client.prototype, "query");
        spy.mockClear();
        const result = await listItems("RM", query, access);
        const calls = spy.mock.calls.length;
        spy.mockRestore();
        return { calls, result };
    };

    test("the supplier filter and search send the same number of statements for 1 and 10 items", async () => {
        await seedRm(`${PREFIX}BTL-0`, {
            suppliers: [{ supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR", is_preferred: true }],
        });
        const small = await countStatements({ supplier_slug: GENERAL_SLUG, take: 100 }, GENERAL_ACCESS);
        for (let index = 1; index < 10; index += 1) {
            await seedRm(`${PREFIX}BTL-${index}`, {
                suppliers: [{ supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR", is_preferred: true }],
            });
        }

        const large = await countStatements({ supplier_slug: GENERAL_SLUG, take: 100 }, GENERAL_ACCESS);
        const searched = await countStatements({ search: "kaca", take: 100 }, GENERAL_ACCESS);

        expect(small.result.items).toHaveLength(1);
        expect(large.result.items).toHaveLength(10);
        expect(large.calls).toBe(small.calls);
        expect(searched.calls).toBe(small.calls);
        // One statement for the rows, one for the count, one per relation of the include: fixed.
        expect(small.calls).toBeLessThanOrEqual(10);
    });
});
