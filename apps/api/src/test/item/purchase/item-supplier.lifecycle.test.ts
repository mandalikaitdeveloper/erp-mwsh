import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ITEM_CSV_COLUMNS, ItemImportPreviewResponseSchema } from "@erp/shared/item/import/import.schema";
import { ITEM_FG_REPORT_COLUMN_KEYS } from "@erp/shared/item/item.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createItem } from "../../../modules/application/item/item.service.js";
import { TEST_STAFF_ID } from "../../setup.js";

// T10: lifecycle of the item supplier rows (docs/modules/item/purchase/ BR14, BR16, AC25, AC26, AC28).
// The rows follow their item (Cascade); a supplier with rows is never purged from the Trash (Restrict).

const PREFIX = "IPL-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9924;
const ACTOR = "item-ipl-actor@test.local";
const KACA_SLUG = "ipl-kaca-jaya";
const BOTOL_SLUG = "ipl-cv-botol-baru";

type Type = "FG" | "RM";
const LOWER = { FG: "fg", RM: "rm" } as const;

type Currency = "IDR" | "USD" | "CNY" | "EUR" | "JPY";

type RowInput = {
    supplier_slug: string;
    unit_price: number;
    currency: Currency;
    min_buy?: number | null;
    lead_time?: number | null;
    is_preferred?: boolean;
};

const tokens: Record<"rmDelete" | "fgRead" | "fgSupplierRead" | "supplierDelete", string> = {
    rmDelete: "",
    fgRead: "",
    fgSupplierRead: "",
    supplierDelete: "",
};

const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "Content-Type": "application/json" });

const itemUrl = (type: Type, path = "") => `/api/app/item/${LOWER[type]}${path}`;
const itemRequest = (type: Type, method: string, path: string, token: string) =>
    app.request(itemUrl(type, path), { method, headers: auth(token) });
const supplierRequest = (method: string, path: string, token: string) =>
    app.request(`/api/app/suppliers${path}`, { method, headers: auth(token) });

// N6: a fixture list holds one preferred row; a row defaults to preferred.
const row = (supplier_slug: string, unit_price = 85_000): RowInput => ({ supplier_slug, unit_price, currency: "IDR", is_preferred: true });

const seedFg = (sku: string, suppliers: RowInput[]) =>
    createItem(
        { type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN", plan_purchase: true, suppliers } },
        "seed@test.local",
    );
const seedRm = (sku: string, suppliers: RowInput[]) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: UNIT, suppliers } }, "seed@test.local");

const supplierRows = (itemId: string) => prisma.itemSupplier.count({ where: { item_id: itemId } });

async function seedSuppliers(): Promise<void> {
    await prisma.supplier.createMany({
        data: [
            { code: `${PREFIX}SUP-1`, name: `${PREFIX}PT Kaca Jaya`, slug: KACA_SLUG, country: "Indonesia", source: "LOCAL", currency: "IDR" },
            { code: `${PREFIX}SUP-2`, name: `${PREFIX}CV Botol Baru`, slug: BOTOL_SLUG, country: "Indonesia", source: "LOCAL", currency: "IDR" },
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
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

beforeAll(async () => {
    tokens.rmDelete = await mint(["item:rm:read", "item:rm:delete"], ACTOR);
    tokens.fgRead = await mint(["item:fg:read"], ACTOR);
    tokens.fgSupplierRead = await mint(["item:fg:read", "supplier:read"], ACTOR);
    tokens.supplierDelete = await mint(["supplier:delete"], ACTOR);
});

beforeEach(async () => {
    await cleanup();
    await seedSuppliers();
});
afterAll(cleanup);

describe("item supplier rows follow their item (AC25, BR14)", () => {
    test("AC25: Trash and restore keep the 2 supplier rows; a permanent delete removes them", async () => {
        const item = await seedRm(`${PREFIX}BTL-30`, [row(KACA_SLUG), { ...row(BOTOL_SLUG, 91_000), is_preferred: false }]);
        expect(await supplierRows(item.id)).toBe(2);

        expect((await itemRequest("RM", "DELETE", `/${item.id}`, tokens.rmDelete)).status).toBe(200);
        expect(await supplierRows(item.id)).toBe(2);

        expect((await itemRequest("RM", "PATCH", `/${item.id}/restore`, tokens.rmDelete)).status).toBe(200);
        expect(await supplierRows(item.id)).toBe(2);

        expect((await itemRequest("RM", "DELETE", `/${item.id}`, tokens.rmDelete)).status).toBe(200);
        expect((await itemRequest("RM", "DELETE", `/${item.id}/permanent`, tokens.rmDelete)).status).toBe(200);

        expect(await supplierRows(item.id)).toBe(0);
        expect(await prisma.item.findUnique({ where: { id: item.id } })).toBeNull();
    });
});

describe("supplier Clean Trash with item supplier rows (AC26, BR14)", () => {
    test("AC26: the supplier and its item row stay; the Restrict FK answers 409 CONFLICT", async () => {
        const item = await seedRm(`${PREFIX}BTL-99`, [row(BOTOL_SLUG)]);
        expect((await supplierRequest("DELETE", `/${BOTOL_SLUG}`, tokens.supplierDelete)).status).toBe(200);
        expect((await prisma.supplier.findUniqueOrThrow({ where: { slug: BOTOL_SLUG } })).deleted_at).not.toBeNull();

        const clean = await supplierRequest("DELETE", "/trash/clean", tokens.supplierDelete);

        // Security F4: the Restrict FK of item_suppliers answers 409 CONFLICT; the transaction rolls
        // back, so the supplier stays in the Trash with its item row.
        expect(clean.status).toBe(409);
        const body = (await clean.json()) as { code: string; message: string };
        expect(body.code).toBe("CONFLICT");
        expect(body.message).toBe(
            "Sebagian supplier di Sampah masih dipakai item atau bahan baku. Hapus tautan supplier itu dulu.",
        );
        expect((await prisma.supplier.findUniqueOrThrow({ where: { slug: BOTOL_SLUG } })).deleted_at).not.toBeNull();
        expect(await supplierRows(item.id)).toBe(1);
    });
});

describe("FG item export with supplier rows (AC28 S2B, BR16)", () => {
    test("AC28: the export holds the S2B columns with the preferred supplier cells, and the file imports again without a row error", async () => {
        await seedFg(`${PREFIX}GOR-30`, [row(KACA_SLUG)]);
        await seedFg(`${PREFIX}GOR-50`, [row(BOTOL_SLUG, 92_000)]);

        const exported = await app.request(itemUrl("FG", "/report/csv"), {
            method: "POST",
            headers: json(tokens.fgSupplierRead),
            body: JSON.stringify({ scope: "ALL", query: { search: PREFIX, sortBy: "sku", sortOrder: "asc" } }),
        });

        expect(exported.status).toBe(200);
        const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await exported.arrayBuffer());
        const lines = text.replace(/^\uFEFF/, "").split("\r\n");
        // S8: the default export is the import columns without the forecast columns (`forecast_group` is on request only).
        expect(lines[0]!.split(",")).toEqual([...ITEM_CSV_COLUMNS.FG.slice(0, ITEM_FG_REPORT_COLUMN_KEYS.length - 1)]);
        expect(lines[1]!.split(",").slice(8)).toEqual([
            "TRUE",
            "Tidak",
            `${PREFIX}SUP-1`,
            `${PREFIX}PT Kaca Jaya`,
            "85000",
            "IDR",
            "",
            "",
        ]);

        const form = new FormData();
        form.append("file", new File([text], "fg-items.csv", { type: "text/csv" }));
        const preview = await app.request(itemUrl("FG", "/import/preview"), {
            method: "POST",
            headers: auth(tokens.fgSupplierRead),
            body: form,
        });

        expect(preview.status).toBe(200);
        const data = ItemImportPreviewResponseSchema.parse(((await preview.json()) as { data: unknown }).data);
        expect(data.total).toBe(2);
        expect(data.invalid).toBe(0);
        expect(data.rows.map((entry) => entry.result)).toEqual(["update", "update"]);
    });
});
