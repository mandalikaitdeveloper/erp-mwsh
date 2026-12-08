import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseBulkPlanPurchaseItemSchema } from "@erp/shared/item/item.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { lineOf, seedRecipe } from "../../production/recipe/recipe.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";

// Item purchase data (docs/modules/item/purchase/): bulk "Rencanakan Pembelian" (BR10).
// Route level, real Postgres and Redis (T02, T09).

const PREFIX = "IPP-";
const URL = "/api/app/item";
const BULK_URL = `${URL}/fg/plan-purchase`;
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9941;
const WRITER_EMAIL = "item-ipp-writer@test.local";
const ACTIVITY_EMAIL_PREFIX = "item-ipp-";
const GENERAL_SLUG = "ipp-kaca-jaya";

type RowInput = {
    supplier_slug: string;
    unit_price: number;
    currency: "IDR" | "USD" | "CNY" | "EUR" | "JPY";
    min_buy?: number | null;
    lead_time?: number | null;
    is_preferred?: boolean;
};

const tokens: Record<"fgWriter" | "fgRead" | "rmWriter" | "none", string> = {
    fgWriter: "",
    fgRead: "",
    rmWriter: "",
    none: "",
};

const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "Content-Type": "application/json" });

const fgData = (sku: string) => ({
    sku,
    name: `${PREFIX}GORGEOUS 30ML`,
    category: `${PREFIX}Parfum`,
    unit: UNIT,
    size: SIZE,
    gender: "WOMEN" as const,
});
const rmData = (sku: string) => ({ sku, name: `${PREFIX}Botol Kaca`, category: `${PREFIX}Botol`, unit: UNIT });
// The edit body has no `sku` (BR20).
const editBody = (version: number, overrides: Record<string, unknown> = {}) => {
    const { sku: _sku, ...rest } = fgData("unused");
    return { ...rest, version, ...overrides };
};

const seedFg = (sku: string, extra: { plan_purchase?: boolean; suppliers?: RowInput[] } = {}) =>
    createItem({ type: "FG", data: { ...fgData(sku), ...extra } }, "seed@test.local");
const seedRm = (sku: string) => createItem({ type: "RM", data: rmData(sku) }, "seed@test.local");

const bulk = (token: string, body: unknown) =>
    app.request(BULK_URL, { method: "PATCH", headers: json(token), body: JSON.stringify(body) });
const edit = (token: string, id: string, body: unknown) =>
    app.request(`${URL}/fg/${id}`, { method: "PUT", headers: json(token), body: JSON.stringify(body) });

type Outcome = { status: number; code?: string };
// The status decides the outcome: an HTTP response resolves for 4xx too.
const outcome = async (call: Response | Promise<Response>): Promise<Outcome> => {
    const response = await call;
    if (response.status < 400) return { status: response.status };
    return { status: response.status, code: ((await response.json()) as { code: string }).code };
};

async function seedSuppliers(): Promise<void> {
    await prisma.supplier.create({
        data: {
            code: `${PREFIX}SUP-G`,
            name: `${PREFIX}PT Kaca Jaya`,
            slug: GENERAL_SLUG,
            country: "Indonesia",
            source: "LOCAL",
            currency: "IDR",
        },
    });
}

async function cleanup(): Promise<void> {
    // Recipe lines and headers go before the items they point to (Restrict FKs, L144).
    await prisma.productionRecipeLine.deleteMany({
        where: { OR: [{ recipe: { item: { sku: { startsWith: PREFIX } } } }, { component: { sku: { startsWith: PREFIX } } }] },
    });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // Items cascade their supplier rows (BR14); the suppliers go after them (Restrict FK).
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { slug: GENERAL_SLUG } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: ACTIVITY_EMAIL_PREFIX } } });
}

beforeAll(async () => {
    tokens.fgWriter = await mint(["item:fg:read", "item:fg:write", "supplier:read"], WRITER_EMAIL);
    tokens.fgRead = await mint(["item:fg:read"], `${ACTIVITY_EMAIL_PREFIX}reader@test.local`);
    tokens.rmWriter = await mint(["item:rm:read", "item:rm:write"], `${ACTIVITY_EMAIL_PREFIX}rm@test.local`);
    tokens.none = await mint([], `${ACTIVITY_EMAIL_PREFIX}none@test.local`);
});

beforeEach(async () => {
    await cleanup();
    await seedSuppliers();
});
afterAll(cleanup);

describe("AC17: the bulk route is item:fg:write", () => {
    test("AC17 answers 401 without a token and 403 for item:fg:read only, and stores nothing", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const anonymous = await app.request(BULK_URL, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: [fg.id], plan_purchase: true }),
        });
        const reader = await bulk(tokens.fgRead, { ids: [fg.id], plan_purchase: true });

        expect(anonymous.status).toBe(401);
        expect(reader.status).toBe(403);
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(stored).toMatchObject({ plan_purchase: false, version: 1 });
        expect(await prisma.loggingActivity.count({ where: { email: WRITER_EMAIL } })).toBe(0);
    });
});

describe("AC18, AC20: bulk on", () => {
    test("AC18 turns the setting on for 3 live FG items and writes one UPDATE row with the SKUs", async () => {
        const items = await Promise.all([
            seedFg(`${PREFIX}GOR-1`),
            seedFg(`${PREFIX}GOR-2`),
            seedFg(`${PREFIX}GOR-3`),
        ]);

        const response = await bulk(tokens.fgWriter, { ids: items.map((item) => item.id), plan_purchase: true });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: unknown };
        expect(ResponseBulkPlanPurchaseItemSchema.parse(body.data)).toEqual({ count: 3 });
        const rows = await prisma.item.findMany({
            where: { sku: { startsWith: `${PREFIX}GOR-` } },
            orderBy: { sku: "asc" },
        });
        expect(rows.map((row) => [row.sku, row.plan_purchase, row.version, row.updated_by])).toEqual([
            [`${PREFIX}GOR-1`, true, 2, WRITER_EMAIL],
            [`${PREFIX}GOR-2`, true, 2, WRITER_EMAIL],
            [`${PREFIX}GOR-3`, true, 2, WRITER_EMAIL],
        ]);
        const logs = await prisma.loggingActivity.findMany({ where: { email: WRITER_EMAIL } });
        expect(logs).toHaveLength(1);
        expect(logs[0]).toMatchObject({ activity: "UPDATE" });
        expect(logs[0]!.description).toContain(
            `Set Rencanakan Pembelian on on 3 FG items: "${PREFIX}GOR-1", "${PREFIX}GOR-2", "${PREFIX}GOR-3"`,
        );
    });

    test("AC20 answers 422 for 501 ids and changes no item", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const ids = [fg.id, ...Array.from({ length: 500 }, () => crypto.randomUUID())];

        const response = await bulk(tokens.fgWriter, { ids, plan_purchase: true });

        expect(response.status).toBe(422);
        const body = (await response.json()) as { details: Array<{ path: Array<number | string> }> };
        expect(body.details.some((issue) => issue.path[0] === "ids")).toBe(true);
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(stored).toMatchObject({ plan_purchase: false, version: 1 });
    });
});

describe("AC19: bulk off with supplier rows", () => {
    test("AC19 refuses the batch, lists GOR-30, and keeps the setting on for all 3", async () => {
        const withRow = await seedFg(`${PREFIX}GOR-30`, {
            plan_purchase: true,
            suppliers: [{ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR", is_preferred: true }],
        });
        const others = await Promise.all([
            seedFg(`${PREFIX}GOR-31`, { plan_purchase: true }),
            seedFg(`${PREFIX}GOR-32`, { plan_purchase: true }),
        ]);
        const ids = [withRow.id, ...others.map((item) => item.id)];

        const response = await bulk(tokens.fgWriter, { ids, plan_purchase: false });

        expect(response.status).toBe(409);
        const body = (await response.json()) as { code: string; details: { skus: string[] } };
        expect(body.code).toBe("ITEM_HAS_SUPPLIERS");
        expect(body.details.skus).toEqual([`${PREFIX}GOR-30`]);
        const rows = await prisma.item.findMany({
            where: { sku: { startsWith: `${PREFIX}GOR-` } },
            orderBy: { sku: "asc" },
        });
        expect(rows.map((row) => [row.sku, row.plan_purchase, row.version])).toEqual([
            [`${PREFIX}GOR-30`, true, 1],
            [`${PREFIX}GOR-31`, true, 1],
            [`${PREFIX}GOR-32`, true, 1],
        ]);
        expect(await prisma.loggingActivity.count({ where: { email: WRITER_EMAIL } })).toBe(0);
    });

    test("turns the setting off for 3 FG items without rows", async () => {
        const items = await Promise.all([
            seedFg(`${PREFIX}GOR-1`, { plan_purchase: true }),
            seedFg(`${PREFIX}GOR-2`, { plan_purchase: true }),
        ]);

        const response = await bulk(tokens.fgWriter, { ids: items.map((item) => item.id), plan_purchase: false });

        expect(response.status).toBe(200);
        const rows = await prisma.item.findMany({ where: { sku: { startsWith: `${PREFIX}GOR-` } } });
        expect(rows.map((row) => [row.plan_purchase, row.version])).toEqual([[false, 2], [false, 2]]);
    });
});

describe("AB4: an id of the other type or in Trash", () => {
    test("AB4 refuses an RM id as missing and leaves the RM item unchanged", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const rm = await seedRm(`${PREFIX}BTL-1`);

        const response = await bulk(tokens.fgWriter, { ids: [fg.id, rm.id], plan_purchase: true });

        expect(response.status).toBe(409);
        const body = (await response.json()) as { code: string; details: { skus: string[]; missing_ids: string[] } };
        expect(body.code).toBe("CONFLICT");
        expect(body.details).toEqual({ skus: [], missing_ids: [rm.id] });
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ plan_purchase: false, version: 1 });
        expect(await prisma.item.findUniqueOrThrow({ where: { id: rm.id } })).toMatchObject({ plan_purchase: false, version: 1 });
    });

    test("refuses a Trash item with its SKU and changes nothing", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const trashed = await seedFg(`${PREFIX}GOR-31`);
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        const response = await bulk(tokens.fgWriter, { ids: [fg.id, trashed.id], plan_purchase: true });

        expect(response.status).toBe(409);
        const body = (await response.json()) as { code: string; details: { skus: string[]; missing_ids: string[] } };
        expect(body.details).toEqual({ skus: [`${PREFIX}GOR-31`], missing_ids: [] });
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ plan_purchase: false, version: 1 });
        expect(await prisma.item.findUniqueOrThrow({ where: { id: trashed.id } })).toMatchObject({ plan_purchase: false, version: 1 });
    });
});

describe("AB3, D14: bulk off races an edit that adds a supplier row", () => {
    test("AB3 one of the two is refused, and no FG item ends with the setting off and rows", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`, { plan_purchase: true });
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${fg.id} FOR UPDATE`;
        });

        // Both writers block on the item row lock the held transaction owns.
        const editCall = outcome(edit(tokens.fgWriter, fg.id, editBody(fg.version, {
            suppliers: [{ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR", is_preferred: true }],
        })));
        const bulkCall = outcome(bulk(tokens.fgWriter, { ids: [fg.id], plan_purchase: false }));
        await waitForLockWaiters(2);
        await held.release();
        const [editResult, bulkResult] = await Promise.all([editCall, bulkCall]);

        expect([editResult.status, bulkResult.status].sort()).toEqual([200, 409]);
        if (bulkResult.status === 409) expect(bulkResult.code).toBe("ITEM_HAS_SUPPLIERS");
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        const rowCount = await prisma.itemSupplier.count({ where: { item_id: fg.id } });
        expect(stored.plan_purchase === false && rowCount > 0).toBe(false);
        expect(rowCount).toBe(editResult.status === 200 ? 1 : 0);
    });
});

describe("AC58, AB14: a bulk off refuses the whole batch when one item is a live component (BR30)", () => {
    const BLOCKED_BY = (sku: string, recipes: string[]) => ({
        code: "COMPONENT_USED_IN_RECIPE",
        details: { used_in: [{ sku, recipes, recipes_total: recipes.length }] },
    });

    test("AC58 answers 409 for the 3 items, keeps all 3 on, and names KEM-GIF", async () => {
        const kem = await seedFg(`${PREFIX}KEM-GIF`, { plan_purchase: true });
        const ktb = await seedFg(`${PREFIX}KTB-GOR`, { plan_purchase: true });
        const fgY = await seedFg(`${PREFIX}FG-Y`, { plan_purchase: true });
        const gift = await seedFg(`${PREFIX}GS15-B`);
        await seedRecipe(gift.id, [lineOf(kem.id, 1)]);

        const response = await bulk(tokens.fgWriter, { ids: [kem.id, ktb.id, fgY.id], plan_purchase: false });

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject(BLOCKED_BY(`${PREFIX}KEM-GIF`, [`${PREFIX}GS15-B`]));
        const stored = await prisma.item.findMany({ where: { id: { in: [kem.id, ktb.id, fgY.id] } } });
        expect(stored.map((row) => row.plan_purchase)).toEqual([true, true, true]);
    });

    test("AB14 answers 409 for 500 items with one blocker, and all 500 keep the setting on", async () => {
        const first = await seedFg(`${PREFIX}B-0`, { plan_purchase: true });
        const shape = await prisma.item.findUniqueOrThrow({ where: { id: first.id }, select: { category_id: true, unit_id: true, size_id: true } });
        await prisma.item.createMany({
            data: Array.from({ length: 499 }, (_, index) => ({
                sku: `${PREFIX}B-${index + 1}`,
                type: "FG" as const,
                name: `${PREFIX}Batch ${index + 1}`,
                category_id: shape.category_id,
                unit_id: shape.unit_id,
                size_id: shape.size_id,
                gender: "WOMEN" as const,
                plan_purchase: true,
            })),
        });
        const batch = await prisma.item.findMany({ where: { sku: { startsWith: `${PREFIX}B-` } }, select: { id: true, sku: true }, orderBy: { sku: "asc" } });
        expect(batch).toHaveLength(500);
        const blocker = batch[250]!;
        const gift = await seedFg(`${PREFIX}GS15-C`);
        await seedRecipe(gift.id, [lineOf(blocker.id, 1)]);

        const response = await bulk(tokens.fgWriter, { ids: batch.map((row) => row.id), plan_purchase: false });

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject(BLOCKED_BY(blocker.sku, [`${PREFIX}GS15-C`]));
        expect(await prisma.item.count({ where: { id: { in: batch.map((row) => row.id) }, plan_purchase: true } })).toBe(500);
    });
});
