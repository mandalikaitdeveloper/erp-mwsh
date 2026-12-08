import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import { ITEM_CSV_COLUMNS, ItemImportPreviewResponseSchema } from "@erp/shared/item/import/import.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { readItemImportStatus } from "../../../modules/application/item/import/import-status.shared.js";
import { itemImportQueue } from "../../../modules/application/item/import/queue/item-import.queue.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { lineOf, seedRecipe } from "../../production/recipe/recipe.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";

// S2B purchase columns of the item import preview (README BR3, BR5–BR8; api.md → Import cell rules).
// Route level, real Postgres and Redis. The preview writes nothing; the worker is tested elsewhere.

const PREFIX = "IPP-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9941;
const ACTOR = "item-import-purchase@test.local";
const SEED_EMAIL = "seed@test.local";

// Supplier codes of the fixture: general (IDR), fragrance (USD), and a supplier in Trash.
const KJ = `${PREFIX}KJ-01`;
const AP = `${PREFIX}AP-01`;
const OLD = `${PREFIX}OLD-01`;
const FIVE_CODES = [1, 2, 3, 4, 5, 6].map((n) => `${PREFIX}S${n}`);

const UNKNOWN_MESSAGE = 'Supplier code "ZZ-99" tidak ditemukan';
const TRASHED_MESSAGE = "Supplier sudah dihapus, restore dulu via halaman Supplier";
const FRAGRANCE_MESSAGE = "Tidak memiliki akses supplier fragrance";
const DECIMAL_MESSAGE = "Gunakan titik untuk desimal, tanpa pemisah ribuan";
const PLAN_ON_MESSAGE = "Rencanakan Pembelian harus Ya untuk menyimpan supplier";
const PLAN_OFF_MESSAGE = "Rencanakan Pembelian tidak bisa dimatikan selama produk punya supplier";
const MAX_SUPPLIERS_MESSAGE = "Maksimal 5 supplier per item";

type Type = "FG" | "RM";
const LOWER = { FG: "fg", RM: "rm" } as const;
type Cells = Record<string, string>;
type Link = { slug: string; unit_price: number; currency?: "IDR" | "USD"; is_preferred: boolean };

const RM_READ = ["item:rm:read"];
const RM_WRITE_NO_FRAGRANCE = ["item:rm:read", "item:rm:write", "supplier:read"];
const RM_WRITE_FRAGRANCE = ["item:rm:read", "item:rm:write", "supplier:read", "supplier:fragrance:read"];
const RM_WRITE_NO_SUPPLIER_READ = ["item:rm:read", "item:rm:write"];
const FG_WRITE = ["item:fg:read", "item:fg:write", "supplier:read"];

const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
const auth = (value: string) => ({ Authorization: `Bearer ${value}` });

const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
// Every header column of the type, in header order; a column that the test does not set is a blank cell.
const rowOf = (type: Type, values: Cells): string[] => ITEM_CSV_COLUMNS[type].map((column) => values[column] ?? "");
const fileOf = (type: Type, rows: Cells[]): string =>
    [ITEM_CSV_COLUMNS[type].join(","), ...rows.map((values) => rowOf(type, values).map(cell).join(","))].join("\n");
// A row with SKU, NAME, CATEGORY, UNIT, STATUS, OTHERS, and the type column (SIZE and GENDER, or MIN STOCK).
const base = (type: Type, sku: string): Cells => ({
    SKU: sku,
    NAME: `${PREFIX}Item`,
    CATEGORY: `${PREFIX}Cat`,
    UNIT,
    STATUS: "ACTIVE",
    OTHERS: "FALSE",
    ...(type === "FG" ? { SIZE: String(SIZE), GENDER: "WOMEN" } : { "MIN STOCK": "5" }),
});

const upload = async (type: Type, content: string, perms: string[]) => {
    const form = new FormData();
    form.append("file", new File([content], "items.csv", { type: "text/csv" }));
    return app.request(`/api/app/item/${LOWER[type]}/import/preview`, { method: "POST", headers: auth(await token(perms)), body: form });
};
const dataOf = async (response: Response) => ((await response.json()) as { data: unknown }).data;
const previewOf = async (type: Type, content: string, perms: string[]) => {
    const response = await upload(type, content, perms);
    expect(response.status).toBe(200);
    return ItemImportPreviewResponseSchema.parse(await dataOf(response));
};

const seedSuppliers = () =>
    prisma.supplier.createMany({
        data: [
            { code: KJ, name: `${PREFIX}PT Kaca Jaya`, slug: "ipp-kj-01", country: "Indonesia", source: "LOCAL", currency: "IDR" },
            { code: AP, name: `${PREFIX}Aroma Prima`, slug: "ipp-ap-01", country: "Indonesia", source: "LOCAL", currency: "USD", is_fragrance: true },
            { code: OLD, name: `${PREFIX}PT Kaca Lama`, slug: "ipp-old-01", country: "Indonesia", source: "LOCAL", currency: "IDR", deleted_at: new Date() },
            ...FIVE_CODES.map((code, index) => ({
                code,
                name: `${PREFIX}Supplier ${index + 1}`,
                slug: `ipp-s${index + 1}`,
                country: "Indonesia",
                source: "LOCAL" as const,
                currency: "IDR" as const,
            })),
        ],
    });

const seedRm = (sku: string, links: Link[] = []) =>
    createItem(
        {
            type: "RM",
            data: {
                sku,
                name: `${PREFIX}Seed`,
                category: `${PREFIX}Cat`,
                unit: UNIT,
                suppliers: links.map((link) => ({ supplier_slug: link.slug, unit_price: link.unit_price, currency: link.currency ?? "IDR", is_preferred: link.is_preferred })),
            },
        },
        SEED_EMAIL,
    );
const seedFg = (sku: string, plan: boolean, links: Link[] = []) =>
    createItem(
        {
            type: "FG",
            data: {
                sku,
                name: `${PREFIX}Seed`,
                category: `${PREFIX}Cat`,
                unit: UNIT,
                size: SIZE,
                gender: "WOMEN",
                plan_purchase: plan,
                suppliers: links.map((link) => ({ supplier_slug: link.slug, unit_price: link.unit_price, currency: link.currency ?? "IDR", is_preferred: link.is_preferred })),
            },
        },
        SEED_EMAIL,
    );

async function cleanup(): Promise<void> {
    // Recipe lines and headers go before the items they point to (Restrict FKs, L144).
    await prisma.productionRecipeLine.deleteMany({
        where: { OR: [{ recipe: { item: { sku: { startsWith: PREFIX } } } }, { component: { sku: { startsWith: PREFIX } } }] },
    });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    const keys = await redisClient.keys("item-import:*");
    if (keys.length > 0) await redisClient.del(...keys);
    for (const job of await itemImportQueue.getJobs(["waiting", "active", "completed", "failed", "delayed"])) await job.remove();
}

// Every SQL text that Postgres runs while `run` executes (N7: a statement is a query).
const sqlOf = (query: unknown): string => {
    if (typeof query === "string") return query;
    if (typeof query === "object" && query !== null && "text" in query && typeof query.text === "string") return query.text;
    return "";
};
const sqlDuring = async (run: () => Promise<unknown>): Promise<string[]> => {
    const spy = spyOn(pg.Client.prototype, "query");
    spy.mockClear();
    try {
        await run();
        return spy.mock.calls.map(([query]) => sqlOf(query));
    } finally {
        spy.mockRestore();
    }
};

beforeEach(async () => {
    await cleanup();
    await seedSuppliers();
});
afterEach(cleanup);
afterAll(cleanup);

describe("S2B purchase columns of the item import preview", () => {
    test("AC1: a slice 1 RM file with 8 columns has no header error, and BTL-30 previews as update", async () => {
        await seedRm(`${PREFIX}BTL-30`, [{ slug: "ipp-kj-01", unit_price: 2500.5, is_preferred: true }]);
        const content = [
            "SKU,NAME,CATEGORY,UNIT,STATUS,MIN STOCK,OTHERS,DESCRIPTION",
            `${PREFIX}BTL-30,Botol,${PREFIX}Cat,${UNIT},ACTIVE,5,FALSE,`,
        ].join("\n");

        const preview = await previewOf("RM", content, RM_READ);

        expect(preview.rows).toMatchObject([{ sku: `${PREFIX}BTL-30`, result: "update", errors: [] }]);
    });

    test("AC2, AB4: an RM file with the header PLAN PURCHASE is refused as an unknown RM header", async () => {
        const header = [...ITEM_CSV_COLUMNS.RM, "PLAN PURCHASE"];
        const sample = rowOf("RM", base("RM", `${PREFIX}A`));
        const content = `${header.join(",")}\n${header.map((_, index) => sample[index] ?? "").join(",")}`;

        const response = await upload("RM", content, RM_READ);

        expect(response.status).toBe(400);
        expect(await response.text()).toContain("Header 'PLAN PURCHASE' tidak dikenal untuk item RM");
    });

    test("AC6: an unknown supplier code and a trashed supplier code each get their own row error", async () => {
        const content = fileOf("RM", [
            { ...base("RM", `${PREFIX}A`), SUPPLIER: "ZZ-99", PRICE: "100" },
            { ...base("RM", `${PREFIX}B`), SUPPLIER: OLD, PRICE: "100" },
        ]);

        const preview = await previewOf("RM", content, RM_READ);

        expect(preview.rows.map((row) => [row.result, row.errors])).toEqual([
            ["error", [UNKNOWN_MESSAGE]],
            ["error", [TRASHED_MESSAGE]],
        ]);
    });

    test("L2: a SUPPLIER cell of 200 characters previews with supplier_code null and a row error", async () => {
        const content = fileOf("RM", [{ ...base("RM", `${PREFIX}L2`), SUPPLIER: "A".repeat(200), PRICE: "100" }]);

        const preview = await previewOf("RM", content, RM_READ);

        expect(preview.rows).toMatchObject([{ sku: `${PREFIX}L2`, supplier_code: null, result: "error" }]);
        expect(preview.rows[0]!.errors).toContain("SUPPLIER tidak valid");
    });

    test("AC8: five rows with bad purchase cells are five row errors, and the decimal-comma row names the rule", async () => {
        const content = fileOf("RM", [
            { ...base("RM", `${PREFIX}P1`), SUPPLIER: KJ },
            { ...base("RM", `${PREFIX}P2`), SUPPLIER: KJ, PRICE: "12.34567" },
            { ...base("RM", `${PREFIX}P3`), SUPPLIER: KJ, PRICE: "100", "LEAD TIME": "0" },
            { ...base("RM", `${PREFIX}P4`), SUPPLIER: KJ, PRICE: "2.500,5" },
            { ...base("RM", `${PREFIX}P5`), PRICE: "100" },
        ]);

        const preview = await previewOf("RM", content, RM_READ);

        expect(preview.invalid).toBe(5);
        expect(preview.rows.map((row) => row.result)).toEqual(["error", "error", "error", "error", "error"]);
        expect(preview.rows[3]!.errors.join(" ")).toContain(DECIMAL_MESSAGE);
    });

    test("AC10: a sixth supplier on an item with 5 supplier rows is a row error; one of the 5 updates its row", async () => {
        // Five links (S1 to S5, S1 preferred); S6 is the sixth supplier of the first row.
        const links = FIVE_CODES.slice(0, 5).map((_, index) => ({ slug: `ipp-s${index + 1}`, unit_price: 100, is_preferred: index === 0 }));
        await seedRm(`${PREFIX}BTL-30`, links);
        await seedRm(`${PREFIX}BTL-31`, links);
        const content = fileOf("RM", [
            { ...base("RM", `${PREFIX}BTL-30`), SUPPLIER: `${PREFIX}S6`, PRICE: "100" },
            { ...base("RM", `${PREFIX}BTL-31`), SUPPLIER: `${PREFIX}S3`, PRICE: "200" },
        ]);

        const preview = await previewOf("RM", content, RM_READ);

        expect(preview.rows.map((row) => [row.result, row.errors])).toEqual([
            ["error", [MAX_SUPPLIERS_MESSAGE]],
            ["update", []],
        ]);
    });

    test("AC11: an FG row with a supplier and a blank setting is a row error on an item with the setting off; TRUE previews as update", async () => {
        await seedFg(`${PREFIX}GOR-30`, false);
        const blank = fileOf("FG", [{ ...base("FG", `${PREFIX}GOR-30`), SUPPLIER: KJ, PRICE: "100" }]);
        const planOn = fileOf("FG", [{ ...base("FG", `${PREFIX}GOR-30`), SUPPLIER: KJ, PRICE: "100", "PLAN PURCHASE": "TRUE" }]);

        const refused = await previewOf("FG", blank, FG_WRITE);
        const accepted = await previewOf("FG", planOn, FG_WRITE);

        expect(refused.rows.map((row) => [row.result, row.errors])).toEqual([["error", [PLAN_ON_MESSAGE]]]);
        expect(accepted.rows.map((row) => [row.result, row.errors])).toEqual([["update", []]]);
    });

    test("AC12: FALSE on an FG item that keeps its supplier row is a row error", async () => {
        await seedFg(`${PREFIX}GOR-32`, true, [{ slug: "ipp-kj-01", unit_price: 100, is_preferred: true }]);
        const content = fileOf("FG", [{ ...base("FG", `${PREFIX}GOR-32`), "PLAN PURCHASE": "FALSE" }]);

        const preview = await previewOf("FG", content, FG_WRITE);

        expect(preview.rows.map((row) => [row.result, row.errors])).toEqual([["error", [PLAN_OFF_MESSAGE]]]);
    });

    test("AC14: without supplier:fragrance:read, a fragrance row and a row on a fragrance item are errors; a name-only row updates", async () => {
        await seedRm(`${PREFIX}FO-AAA`, [{ slug: "ipp-ap-01", unit_price: 900, currency: "USD", is_preferred: true }]);
        await seedRm(`${PREFIX}FO-BBB`, [{ slug: "ipp-ap-01", unit_price: 900, currency: "USD", is_preferred: true }]);
        const content = fileOf("RM", [
            { ...base("RM", `${PREFIX}BTL-30`), SUPPLIER: AP, PRICE: "900" },
            { ...base("RM", `${PREFIX}FO-AAA`), SUPPLIER: KJ, PRICE: "100" },
            { ...base("RM", `${PREFIX}FO-BBB`), NAME: `${PREFIX}Renamed` },
        ]);

        const preview = await previewOf("RM", content, RM_WRITE_NO_FRAGRANCE);

        expect(preview.rows.map((row) => [row.result, row.errors])).toEqual([
            ["error", [FRAGRANCE_MESSAGE]],
            ["error", [FRAGRANCE_MESSAGE]],
            ["update", []],
        ]);
    });

    test("AB5: out-of-range and misread money cells are row errors, and nothing is written", async () => {
        const before = await prisma.item.count({ where: { sku: { startsWith: PREFIX } } });
        const content = fileOf("RM", [
            { ...base("RM", `${PREFIX}M1`), SUPPLIER: KJ, PRICE: "1000000000000" },
            { ...base("RM", `${PREFIX}M2`), SUPPLIER: KJ, PRICE: "-1" },
            { ...base("RM", `${PREFIX}M3`), SUPPLIER: KJ, PRICE: "100", MOQ: "1000000000000" },
            { ...base("RM", `${PREFIX}M4`), SUPPLIER: KJ, PRICE: "100", "LEAD TIME": "99999" },
            { ...base("RM", `${PREFIX}M5`), SUPPLIER: KJ, PRICE: "2.500,5" },
        ]);

        const preview = await previewOf("RM", content, RM_READ);

        expect(preview.invalid).toBe(5);
        expect(preview.rows.every((row) => row.result === "error" && row.errors.length === 1)).toBe(true);
        expect(await prisma.item.count({ where: { sku: { startsWith: PREFIX } } })).toBe(before);
    });

    test("AB6: an editor without supplier:read gets the fixed messages only, with no supplier name or other data", async () => {
        const content = fileOf("RM", [
            { ...base("RM", `${PREFIX}A`), SUPPLIER: "ZZ-99", PRICE: "100" },
            { ...base("RM", `${PREFIX}B`), SUPPLIER: OLD, PRICE: "100" },
        ]);

        const response = await upload("RM", content, RM_WRITE_NO_SUPPLIER_READ);
        const text = await response.text();
        const preview = ItemImportPreviewResponseSchema.parse((JSON.parse(text) as { data: unknown }).data);

        expect(preview.rows.map((row) => row.errors)).toEqual([[UNKNOWN_MESSAGE], [TRASHED_MESSAGE]]);
        expect(text).not.toContain(`${PREFIX}PT Kaca Lama`);
        expect(text).not.toContain(`${PREFIX}PT Kaca Jaya`);
    });

    test("N7: the preview reads the supplier codes once and the items once, at any row count", async () => {
        const run = async (prefix: string, count: number) => {
            const sql = await sqlDuring(async () => {
                const rows = Array.from({ length: count }, (_, index) => ({ ...base("RM", `${prefix}${index}`), SUPPLIER: KJ, PRICE: "100" }));
                const response = await upload("RM", fileOf("RM", rows), RM_READ);
                expect(response.status).toBe(200);
            });
            return {
                total: sql.length,
                supplierLookups: sql.filter((text) => /"suppliers"\."code" (IN|=)/.test(text)).length,
                itemReads: sql.filter((text) => text.includes('FROM "public"."items"')).length,
            };
        };

        const small = await run(`${PREFIX}NS-`, 2);
        const large = await run(`${PREFIX}NL-`, 40);

        expect([small.supplierLookups, small.itemReads]).toEqual([1, 1]);
        expect([large.supplierLookups, large.itemReads]).toEqual([1, 1]);
        expect(large.total).toBe(small.total);
    });

    test("N8: the import state keeps the supplier read access of the first execute, and a repeat execute keeps it", async () => {
        const content = fileOf("RM", [{ ...base("RM", `${PREFIX}N8`), SUPPLIER: KJ, PRICE: "100" }]);
        const { import_id } = await previewOf("RM", content, RM_WRITE_NO_FRAGRANCE);

        const first = await app.request("/api/app/item/rm/import/execute", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...auth(await token(RM_WRITE_NO_FRAGRANCE)) },
            body: JSON.stringify({ import_id }),
        });
        const repeat = await app.request("/api/app/item/rm/import/execute", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...auth(await token(RM_WRITE_FRAGRANCE)) },
            body: JSON.stringify({ import_id }),
        });

        expect([first.status, repeat.status]).toEqual([202, 202]);
        expect((await readItemImportStatus(import_id, ACTOR))?.supplier_access).toEqual({ general: true, fragrance: false });
    });
});

// BR30: the preview refuses a row that turns the setting off on a component of a live recipe (api.md → Import).
const RECIPE_USED_MESSAGE = "Rencanakan Pembelian tidak bisa dimatikan selama item dipakai di resep";

describe("AC59: a FG import row that turns off a live component is a row error in the preview", () => {
    test("AC59 previews the row as an error and KEM-GIF keeps the setting", async () => {
        const kem = await seedFg(`${PREFIX}KEM-GIF`, true);
        const gift = await seedFg(`${PREFIX}GS15-B`, false);
        await seedRecipe(gift.id, [lineOf(kem.id, 1)]);
        const content = fileOf("FG", [{ ...base("FG", `${PREFIX}KEM-GIF`), "PLAN PURCHASE": "FALSE" }]);

        const preview = await previewOf("FG", content, FG_WRITE);

        expect(preview.rows.map((row) => [row.result, row.errors])).toEqual([["error", [RECIPE_USED_MESSAGE]]]);
        expect(preview.invalid).toBe(1);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: kem.id } })).toMatchObject({ plan_purchase: true });
    });

    test("AC61 a recipe of a trashed FG item does not block the same row", async () => {
        const kem = await seedFg(`${PREFIX}KEM-GIF`, true);
        const gift = await seedFg(`${PREFIX}GS15-B`, false);
        await seedRecipe(gift.id, [lineOf(kem.id, 1)]);
        await prisma.item.update({ where: { id: gift.id }, data: { deleted_at: new Date() } });
        const content = fileOf("FG", [{ ...base("FG", `${PREFIX}KEM-GIF`), "PLAN PURCHASE": "FALSE" }]);

        const preview = await previewOf("FG", content, FG_WRITE);

        expect(preview.rows.map((row) => [row.result, row.errors])).toEqual([["update", []]]);
    });
});
