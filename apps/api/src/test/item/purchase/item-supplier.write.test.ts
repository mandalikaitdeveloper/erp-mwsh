import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseItemSchema } from "@erp/shared/item/item.schema";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { ResponseItemSupplierSchema } from "@erp/shared/item/item-supplier.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { logActivityFor } from "../../../lib/activity-logger.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { activityDescriptionBudget, describeItemUpdate } from "../../../modules/application/item/shared/item-log.shared.js";
import { createItem, updateItem } from "../../../modules/application/item/shared/item.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { TEST_STAFF_ID } from "../../setup.js";

// Item purchase data (docs/modules/item/purchase/): supplier rows and "Rencanakan Pembelian"
// on item create and edit. Route level, real Postgres and Redis (T02, T07).

const PREFIX = "IPS-";
const URL = "/api/app/item";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9931;
const WRITER_EMAIL = "item-ips-fg@test.local";
const RM_WRITER_EMAIL = "item-ips-rm@test.local";
const GENERAL_SLUG = "ips-kaca-jaya";
const FRAGRANCE_SLUG = "ips-aroma-prima";
const TRASHED_SLUG = "ips-kaca-trashed";
const ACTIVITY_EMAIL_PREFIX = "item-ips-";

type Currency = "IDR" | "USD" | "CNY" | "EUR" | "JPY";

type RowInput = {
    supplier_slug?: string;
    supplier?: { name: string; country: string; source?: "LOCAL" | "IMPORT"; currency?: Currency };
    unit_price: number;
    currency: Currency;
    min_buy?: number | null;
    lead_time?: number | null;
    is_preferred?: boolean;
};

const tokens: Record<"fgWriter" | "fgWriterNoSupplier" | "rmWriter" | "rmWriterNoFragrance" | "rmWriterFragrance", string> = {
    fgWriter: "",
    fgWriterNoSupplier: "",
    rmWriter: "",
    rmWriterNoFragrance: "",
    rmWriterFragrance: "",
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
const rmData = (sku: string) => ({
    sku,
    name: `${PREFIX}Botol Kaca`,
    category: `${PREFIX}Botol`,
    unit: UNIT,
});
// The edit body has no `sku` (BR20).
const editBody = (version: number, overrides: Record<string, unknown> = {}) => {
    const { sku: _sku, ...rest } = fgData("unused");
    return { ...rest, version, ...overrides };
};
const rmEditBody = (version: number, overrides: Record<string, unknown> = {}) => {
    const { sku: _sku, ...rest } = rmData("unused");
    return { ...rest, version, ...overrides };
};

type Row = RowInput & ({ supplier_slug: string } | { supplier: NonNullable<RowInput["supplier"]> });

// N6: a fixture list holds one preferred row. A row defaults to preferred; a list with two rows sets
// `is_preferred: false` on the others.
const row = (input: Row): Row => ({ is_preferred: true, ...input });

const seedFg = (sku: string, extra: { plan_purchase?: boolean; suppliers?: RowInput[] } = {}) =>
    createItem({ type: "FG", data: { ...fgData(sku), ...extra } }, "seed@test.local");
const seedRm = (sku: string, extra: { suppliers?: RowInput[] } = {}) =>
    createItem({ type: "RM", data: { ...rmData(sku), ...extra } }, "seed@test.local");

const send = (path: string, method: "POST" | "PUT", token: string, body: unknown) =>
    app.request(`${URL}/${path}`, { method, headers: json(token), body: JSON.stringify(body) });
const detail = (path: string, id: string, token: string) => app.request(`${URL}/${path}/${id}`, { headers: auth(token) });

async function seedSuppliers(): Promise<void> {
    await prisma.supplier.createMany({
        data: [
            { code: `${PREFIX}SUP-G`, name: `${PREFIX}PT Kaca Jaya`, slug: GENERAL_SLUG, country: "Indonesia", source: "LOCAL", currency: "IDR" },
            { code: `${PREFIX}SUP-F`, name: `${PREFIX}Aroma Prima`, slug: FRAGRANCE_SLUG, country: "Indonesia", source: "LOCAL", currency: "IDR", is_fragrance: true },
            { code: `${PREFIX}SUP-T`, name: `${PREFIX}PT Kaca Trash`, slug: TRASHED_SLUG, country: "Indonesia", source: "LOCAL", currency: "IDR", deleted_at: new Date() },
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
    tokens.fgWriter = await mint(["item:fg:read", "item:fg:write", "supplier:read"], WRITER_EMAIL);
    tokens.fgWriterNoSupplier = await mint(["item:fg:read", "item:fg:write"], `${ACTIVITY_EMAIL_PREFIX}fg-nosupplier@test.local`);
    tokens.rmWriter = await mint(["item:rm:read", "item:rm:write", "supplier:read"], RM_WRITER_EMAIL);
    tokens.rmWriterNoFragrance = await mint(["item:rm:read", "item:rm:write", "supplier:read"], `${ACTIVITY_EMAIL_PREFIX}rm-nofragrance@test.local`);
    tokens.rmWriterFragrance = await mint(
        ["item:rm:read", "item:rm:write", "supplier:read", "supplier:fragrance:read"],
        `${ACTIVITY_EMAIL_PREFIX}rm-fragrance@test.local`,
    );
});

beforeEach(async () => {
    await cleanup();
    await seedSuppliers();
});
afterAll(cleanup);

describe("AC1, AC5: FG create and edit with the setting", () => {
    test("AC1: a new FG item without the setting answers plan_purchase false on its detail", async () => {
        const created = await send("fg", "POST", tokens.fgWriter, fgData(`${PREFIX}GOR-30`));
        expect(created.status).toBe(201);
        const { data } = (await created.json()) as { data: { id: string } };

        const response = await detail("fg", data.id, tokens.fgWriter);

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: unknown };
        expect(ResponseItemSchema.parse(body.data)).toMatchObject({ plan_purchase: false, suppliers: [] });
    });

    test("AC5: one edit turns the setting on and adds PT Kaca Jaya, and the detail shows both", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await send(
            `fg/${fg.id}`,
            "PUT",
            tokens.fgWriter,
            editBody(fg.version, { plan_purchase: true, suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR" })] }),
        );

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: unknown };
        const parsed = ResponseItemSchema.parse(body.data);
        expect(parsed.plan_purchase).toBe(true);
        expect(parsed.suppliers?.map((entry) => [entry.supplier_slug, entry.unit_price, entry.currency])).toEqual([
            [GENERAL_SLUG, 85000, "IDR"],
        ]);

        const shown = await detail("fg", fg.id, tokens.fgWriter);
        const shownBody = (await shown.json()) as { data: unknown };
        expect(ResponseItemSchema.parse(shownBody.data)).toMatchObject({ plan_purchase: true, version: 2 });
        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { email: WRITER_EMAIL } });
        expect(log.description).toContain("plan_purchase false -> true");
    });
});

describe("AC3, AC12, AC13: RM supplier rows", () => {
    test("AC3: an RM item saves one supplier row and its detail lists the same values", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`);

        const response = await send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriter,
            rmEditBody(rm.version, {
                suppliers: [
                    row({ supplier_slug: GENERAL_SLUG, unit_price: 2500.5, currency: "IDR", min_buy: 1000, lead_time: 14, is_preferred: true }),
                ],
            }),
        );

        expect(response.status).toBe(200);
        const shown = await detail("rm", rm.id, tokens.rmWriter);
        const body = (await shown.json()) as { data: { suppliers: unknown[] } };
        const rows = body.data.suppliers.map((entry) => ResponseItemSupplierSchema.parse(entry));
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            supplier_slug: GENERAL_SLUG,
            unit_price: 2500.5,
            currency: "IDR",
            min_buy: 1000,
            lead_time: 14,
            is_preferred: true,
        });
    });

    test("AC12: an edit with a new inline supplier creates the supplier and links the row", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`);

        const response = await send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriter,
            rmEditBody(rm.version, {
                suppliers: [
                    row({
                        supplier: { name: `${PREFIX}CV Botol Baru`, country: "Indonesia", source: "LOCAL", currency: "IDR" },
                        unit_price: 1500,
                        currency: "IDR",
                    }),
                ],
            }),
        );

        expect(response.status).toBe(200);
        const supplier = await prisma.supplier.findFirst({ where: { name: `${PREFIX}CV Botol Baru` } });
        expect(supplier).not.toBeNull();
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: rm.id }, include: { supplier: true } });
        expect(rows.map((entry) => entry.supplier.slug)).toEqual([supplier!.slug]);
    });

    test("AC13: an edit that sends a supplier in the Trash is refused and writes no row", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`);

        const response = await send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriter,
            rmEditBody(rm.version, { suppliers: [row({ supplier_slug: TRASHED_SLUG, unit_price: 1000, currency: "IDR" })] }),
        );

        expect(response.status).toBe(400);
        const body = (await response.json()) as { message: string };
        expect(body.message).toBe("Supplier sudah dihapus, restore dulu via halaman Supplier");
        expect(await prisma.itemSupplier.count({ where: { item_id: rm.id } })).toBe(0);
    });
});

describe("BR6: the setting and the rows", () => {
    test("AC4: an FG edit that sends a row with the setting off is refused on the suppliers field", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await send(
            `fg/${fg.id}`,
            "PUT",
            tokens.fgWriter,
            editBody(fg.version, { plan_purchase: false, suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR" })] }),
        );

        expect(response.status).toBe(422);
        const body = (await response.json()) as { details: Array<{ path: number[] | string[] }> };
        expect(body.details.some((issue) => issue.path[0] === "suppliers")).toBe(true);
        expect(await prisma.itemSupplier.count({ where: { item_id: fg.id } })).toBe(0);
    });

    test("AC10: an edit that turns the setting off keeps the row and answers 409 ITEM_HAS_SUPPLIERS", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`, {
            plan_purchase: true,
            suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR" })],
        });

        const response = await send(`fg/${fg.id}`, "PUT", tokens.fgWriter, editBody(fg.version, { plan_purchase: false }));

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code: string }).code).toBe("ITEM_HAS_SUPPLIERS");
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(stored.plan_purchase).toBe(true);
        expect(stored.version).toBe(fg.version);
        expect(await prisma.itemSupplier.count({ where: { item_id: fg.id } })).toBe(1);
    });

    test("AC11: one edit removes the row and turns the setting off", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`, {
            plan_purchase: true,
            suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR" })],
        });

        const response = await send(
            `fg/${fg.id}`,
            "PUT",
            tokens.fgWriter,
            editBody(fg.version, { plan_purchase: false, suppliers: [] }),
        );

        expect(response.status).toBe(200);
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(stored.plan_purchase).toBe(false);
        expect(await prisma.itemSupplier.count({ where: { item_id: fg.id } })).toBe(0);
    });
});

describe("BR8: fragrance suppliers", () => {
    test("AC15: an actor without supplier:fragrance:read cannot change the rows of an item with a fragrance row", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [row({ supplier_slug: FRAGRANCE_SLUG, unit_price: 900, currency: "IDR" })],
        });

        const response = await send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriterNoFragrance,
            rmEditBody(rm.version, { suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 1000, currency: "IDR" })] }),
        );

        expect(response.status).toBe(403);
        expect(((await response.json()) as { message: string }).message).toBe("Tidak memiliki akses untuk mengubah supplier item ini.");
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: rm.id }, include: { supplier: true } });
        expect(rows.map((entry) => entry.supplier.slug)).toEqual([FRAGRANCE_SLUG]);
    });

    test("AC16: an actor without supplier:fragrance:read cannot add a fragrance supplier", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`);

        const response = await send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriterNoFragrance,
            rmEditBody(rm.version, { suppliers: [row({ supplier_slug: FRAGRANCE_SLUG, unit_price: 900, currency: "IDR" })] }),
        );

        expect(response.status).toBe(403);
        expect(await prisma.itemSupplier.count({ where: { item_id: rm.id } })).toBe(0);
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: rm.id } });
        expect(stored.version).toBe(rm.version);
    });

    test("AB1: an edit that omits suppliers keeps the fragrance rows for the same actor, hidden in the response", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [row({ supplier_slug: FRAGRANCE_SLUG, unit_price: 900, currency: "IDR" })],
        });

        const response = await send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriterNoFragrance,
            rmEditBody(rm.version, { name: `${PREFIX}Botol Kaca Baru` }),
        );

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: unknown };
        const parsed = ResponseItemSchema.parse(body.data);
        expect(parsed.name).toBe(`${PREFIX}Botol Kaca Baru`);
        expect(parsed.suppliers).toEqual([]);
        expect(parsed.can_edit_suppliers).toBe(false);
        expect(await prisma.itemSupplier.count({ where: { item_id: rm.id } })).toBe(1);
    });

    // F1 (security checkpoint): an inline name resolves to the same supplier as its slug, so BR8
    // must refuse the fragrance supplier on that path too (AB1).
    test("F1: an edit with an inline fragrance supplier name answers 403 and writes no row", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`);

        const response = await send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriterNoFragrance,
            rmEditBody(rm.version, {
                suppliers: [row({ supplier: { name: `${PREFIX}Aroma Prima`, country: "Indonesia" }, unit_price: 900, currency: "IDR" })],
            }),
        );

        expect(response.status).toBe(403);
        expect(((await response.json()) as { message: string }).message).toBe("Tidak memiliki akses untuk mengubah supplier item ini.");
        expect(await prisma.itemSupplier.count({ where: { item_id: rm.id } })).toBe(0);
        expect(await prisma.supplier.count({ where: { slug: FRAGRANCE_SLUG } })).toBe(1);
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: rm.id } });
        expect(stored.version).toBe(rm.version);
    });

    test("F1: a create with an inline fragrance supplier name answers 403 and stores no item", async () => {
        const response = await send("rm", "POST", tokens.rmWriterNoFragrance, {
            ...rmData(`${PREFIX}SET-F1`),
            suppliers: [row({ supplier: { name: `${PREFIX}Aroma Prima`, country: "Indonesia" }, unit_price: 900, currency: "IDR" })],
        });

        expect(response.status).toBe(403);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}SET-F1` } })).toBe(0);
        expect(await prisma.supplier.count({ where: { slug: FRAGRANCE_SLUG } })).toBe(1);
    });

    test("F1: an actor with supplier:fragrance:read links the same inline fragrance supplier", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`);

        const response = await send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriterFragrance,
            rmEditBody(rm.version, {
                suppliers: [row({ supplier: { name: `${PREFIX}Aroma Prima`, country: "Indonesia" }, unit_price: 900, currency: "IDR" })],
            }),
        );

        expect(response.status).toBe(200);
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: rm.id }, include: { supplier: true } });
        expect(rows.map((entry) => entry.supplier.slug)).toEqual([FRAGRANCE_SLUG]);
    });

    test("F1: an inline general supplier name stays allowed without supplier:fragrance:read", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`);

        const response = await send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriterNoFragrance,
            rmEditBody(rm.version, {
                suppliers: [row({ supplier: { name: `${PREFIX}Kaca Jaya`, country: "Indonesia" }, unit_price: 2500, currency: "IDR" })],
            }),
        );

        expect(response.status).toBe(200);
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: rm.id }, include: { supplier: true } });
        expect(rows.map((entry) => entry.supplier.slug)).toEqual([GENERAL_SLUG]);
    });
});

describe("D12, D14: version and locks", () => {
    test("AC24: two editors at version 3, the first save wins and the second answers 409 STALE_VERSION", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`, { plan_purchase: true });
        await prisma.item.update({ where: { id: fg.id }, data: { version: 3 } });
        const first = editBody(3, { suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR" })] });
        const second = editBody(3, { suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 87000, currency: "IDR" })] });

        const firstSave = await send(`fg/${fg.id}`, "PUT", tokens.fgWriter, first);
        const secondSave = await send(`fg/${fg.id}`, "PUT", tokens.fgWriter, second);

        expect(firstSave.status).toBe(200);
        expect(secondSave.status).toBe(409);
        expect(((await secondSave.json()) as { code: string }).code).toBe("STALE_VERSION");
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: fg.id } });
        expect(rows.map((entry) => Number(entry.unit_price))).toEqual([85000]);
    });

    test("AB2: two parallel supplier edits leave one winner, one 409, and one preferred row", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`);
        await prisma.item.update({ where: { id: rm.id }, data: { version: 3 } });
        const other = await prisma.supplier.create({
            data: { code: `${PREFIX}SUP-H`, name: `${PREFIX}CV Kaca Lain`, slug: `${PREFIX}kaca-lain`.toLowerCase(), country: "Indonesia" },
        });
        const first = rmEditBody(3, {
            suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR", is_preferred: true })],
        });
        const second = rmEditBody(3, {
            suppliers: [row({ supplier_slug: other.slug, unit_price: 2700, currency: "IDR", is_preferred: true })],
        });

        const responses = await Promise.all([
            send(`rm/${rm.id}`, "PUT", tokens.rmWriter, first),
            send(`rm/${rm.id}`, "PUT", tokens.rmWriter, second),
        ]);

        expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: rm.id } });
        expect(rows).toHaveLength(1);
        expect(rows.filter((entry) => entry.is_preferred)).toHaveLength(1);
    });

    test("AB3: an edit that adds a row waits on the item lock and refuses when the setting is already off (held-lock race)", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`, { plan_purchase: true });
        const held = await holdLock(async (tx) => {
            // The row lock holder is the other writer: it turns the setting off and commits.
            await tx.item.update({ where: { id: fg.id }, data: { plan_purchase: false } });
        });

        const pending = send(
            `fg/${fg.id}`,
            "PUT",
            tokens.fgWriter,
            editBody(fg.version, { suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR" })] }),
        );
        await waitForLockWaiters(1);
        await held.release();
        const response = await pending;

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code: string }).code).toBe("ITEM_HAS_SUPPLIERS");
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(stored.plan_purchase).toBe(false);
        expect(await prisma.itemSupplier.count({ where: { item_id: fg.id } })).toBe(0);
    });
});

describe("BR9: one preferred row per item", () => {
    test("AC16: an RM edit that sends 2 rows without a preferred row answers 422 and keeps the stored row", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR", is_preferred: true })],
        });

        const response = await send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriter,
            rmEditBody(rm.version, {
                suppliers: [
                    row({ supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR", is_preferred: false }),
                    row({ supplier_slug: FRAGRANCE_SLUG, unit_price: 900, currency: "IDR", is_preferred: false }),
                ],
            }),
        );

        expect(response.status).toBe(422);
        const body = (await response.json()) as { details: Array<{ path: string[]; message: string }> };
        expect(body.details).toContainEqual(expect.objectContaining({ path: ["suppliers"], message: "Pilih satu supplier utama" }));
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: rm.id } });
        expect(rows.map((entry) => ({ preferred: entry.is_preferred, price: Number(entry.unit_price) }))).toEqual([{ preferred: true, price: 2500 }]);
    });

    test("AC16: an RM edit that sends 1 row without a preferred row answers 422 and keeps the stored row", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR", is_preferred: true })],
        });

        const response = await send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriter,
            rmEditBody(rm.version, {
                suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 2600, currency: "IDR", is_preferred: false })],
            }),
        );

        expect(response.status).toBe(422);
        const body = (await response.json()) as { details: Array<{ path: string[]; message: string }> };
        expect(body.details).toContainEqual(expect.objectContaining({ path: ["suppliers"], message: "Pilih satu supplier utama" }));
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: rm.id } });
        expect(rows.map((entry) => ({ preferred: entry.is_preferred, price: Number(entry.unit_price) }))).toEqual([{ preferred: true, price: 2500 }]);
    });

    test("N5: a create that reaches the trigger without a preferred row answers 422 on suppliers and stores no item", async () => {
        const sku = `${PREFIX}BTL-40`;

        // The service call bypasses the contract refine, so the deferred trigger refuses the commit.
        const error = await createItem(
            {
                type: "RM",
                data: { ...rmData(sku), suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR", is_preferred: false })] },
            },
            "seed@test.local",
        ).then(() => null, (caught: unknown) => caught);

        expect(error).toMatchObject({ statusCode: 422, details: [{ path: ["suppliers"], message: "Pilih satu supplier utama" }] });
        expect(await prisma.item.count({ where: { sku } })).toBe(0);
    });

    test("N5: an edit that reaches the trigger without a preferred row answers 422 and keeps the stored rows", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`, {
            suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR", is_preferred: true })],
        });

        // The service call bypasses the contract refine, so the deferred trigger refuses the commit.
        const error = await updateItem(
            {
                type: "RM",
                id: rm.id,
                data: {
                    name: `${PREFIX}Botol Kaca`,
                    category: `${PREFIX}Botol`,
                    unit: UNIT,
                    version: rm.version,
                    suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 2600, currency: "IDR", is_preferred: false })],
                },
            },
            "seed@test.local",
        ).then(() => null, (caught: unknown) => caught);

        expect(error).toMatchObject({ statusCode: 422, details: [{ path: ["suppliers"], message: "Pilih satu supplier utama" }] });
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: rm.id } });
        expect(rows.map((entry) => ({ preferred: entry.is_preferred, price: Number(entry.unit_price) }))).toEqual([{ preferred: true, price: 2500 }]);
    });

    test("purchase BR7: an RM edit that waits on a supplier trashed meanwhile is refused and writes no row (held-lock race)", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`);
        const held = await holdLock(async (tx) => {
            // The other writer moves the general supplier to Trash and commits after the edit starts.
            await tx.supplier.update({ where: { slug: GENERAL_SLUG }, data: { deleted_at: new Date() } });
        });

        const pending = send(
            `rm/${rm.id}`,
            "PUT",
            tokens.rmWriter,
            rmEditBody(rm.version, { suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 2500, currency: "IDR", is_preferred: true })] }),
        );
        try {
            await waitForLockWaiters(1);
        } finally {
            await held.release();
        }
        const response = await pending;

        expect(response.status).toBe(400);
        const body = (await response.json()) as { message: string };
        expect(body.message).toBe("Supplier sudah dihapus, restore dulu via halaman Supplier");
        expect(await prisma.itemSupplier.count({ where: { item_id: rm.id } })).toBe(0);
    });
});

describe("AB6, AC2: an RM item never holds the setting", () => {
    test("AC2: an RM edit that sends plan_purchase true is refused and the item does not change", async () => {
        const rm = await seedRm(`${PREFIX}BTL-30`);

        const response = await send(`rm/${rm.id}`, "PUT", tokens.rmWriter, rmEditBody(rm.version, { plan_purchase: true }));

        expect(response.status).toBe(422);
        const stored = await prisma.item.findUniqueOrThrow({ where: { id: rm.id } });
        expect(stored).toMatchObject({ name: `${PREFIX}Botol Kaca`, version: rm.version, plan_purchase: false });
    });

    test("AB6: an RM create that sends the setting or an FG field is refused and stores nothing", async () => {
        const withSetting = await send("rm", "POST", tokens.rmWriter, { ...rmData(`${PREFIX}BTL-31`), plan_purchase: true });
        const withSize = await send("rm", "POST", tokens.rmWriter, { ...rmData(`${PREFIX}BTL-32`), size: SIZE });

        expect([withSetting.status, withSize.status]).toEqual([422, 422]);
        expect(await prisma.item.count({ where: { sku: { startsWith: `${PREFIX}BTL-3` } } })).toBe(0);
    });
});

describe("BR15: activity log", () => {
    test("AC27: an edit that changes the unit price logs the supplier row before and after", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`, {
            plan_purchase: true,
            suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 85000, currency: "IDR" })],
        });

        const response = await send(
            `fg/${fg.id}`,
            "PUT",
            tokens.fgWriter,
            editBody(fg.version, { suppliers: [row({ supplier_slug: GENERAL_SLUG, unit_price: 87500, currency: "IDR" })] }),
        );

        expect(response.status).toBe(200);
        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { email: WRITER_EMAIL } });
        expect(log.description).toContain("suppliers");
        expect(log.description).toContain("85000");
        expect(log.description).toContain("87500");
        // W-B1a-1: only the changed row is serialized, so the slug appears once (was the JSON
        // tuple of every row before and after).
        expect(log.description.split(GENERAL_SLUG)).toHaveLength(2);
    });

    // W-B1a-1 (BR15, S02): the description is capped at 255 characters, so the old JSON of every
    // row before and after lost the changed value. Only the changed rows enter the description.
    test("W-B1a-1: an edit that changes one price over five rows logs that row only and fits 255", async () => {
        const extra = await Promise.all(
            ["a", "b", "c", "d"].map((suffix, index) =>
                prisma.supplier.create({
                    data: {
                        code: `${PREFIX}SUP-5${index}`,
                        name: `${PREFIX}CV Lima ${suffix.toUpperCase()}`,
                        slug: `${PREFIX}lima-${suffix}`.toLowerCase(),
                        country: "Indonesia",
                    },
                }),
            ),
        );
        const slugs = [GENERAL_SLUG, ...extra.map((entry) => entry.slug)];
        const suppliers = slugs.map((slug, index) => row({ supplier_slug: slug, unit_price: 1000 + index, currency: "IDR", is_preferred: index === 0 }));
        const fg = await seedFg(`${PREFIX}GOR-51`, { plan_purchase: true, suppliers });
        const changedSlug = slugs[2] as string;
        const edited = suppliers.map((entry, index) =>
            index === 2 ? row({ supplier_slug: changedSlug, unit_price: 9999, currency: "IDR", is_preferred: false }) : entry,
        );

        const response = await send(`fg/${fg.id}`, "PUT", tokens.fgWriter, editBody(fg.version, { suppliers: edited }));

        expect(response.status).toBe(200);
        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { email: WRITER_EMAIL } });
        expect(log.description.length).toBeLessThanOrEqual(255);
        expect(log.description).toContain(changedSlug);
        expect(log.description).toContain("1002");
        expect(log.description).toContain("9999");
        // The four rows that did not change stay out of the description.
        expect(log.description).not.toContain(slugs[3] as string);
        expect(log.description).not.toContain(slugs[4] as string);
    });

    // W2-1 (whole-branch CODE r2): the logger prepends "[act-as <target email>] " before its own
    // 255 cap, and the item fields share the budget, so the composer must reserve the supplier
    // count and shorten the item fields first.
    test("W2-1: an act-as actor with a long target email keeps the supplier count intact", async () => {
        const targetEmail = "act-as-target-dengan-nama-akun-yang-panjang-sekali@subdomain.contoh.test.local";
        expect(targetEmail.length).toBeGreaterThan(60);
        const extra = await Promise.all(
            ["a", "b", "c", "d"].map((suffix, index) =>
                prisma.supplier.create({
                    data: {
                        code: `${PREFIX}SUP-6${index}`,
                        name: `${PREFIX}CV Enam ${suffix.toUpperCase()}`,
                        slug: `${PREFIX}enam-${suffix}`.toLowerCase(),
                        country: "Indonesia",
                    },
                }),
            ),
        );
        const slugs = [GENERAL_SLUG, ...extra.map((entry) => entry.slug)];
        const suppliers = slugs.map((slug, index) => row({ supplier_slug: slug, unit_price: 1000 + index, currency: "IDR", is_preferred: index === 0 }));
        const fg = await seedFg(`${PREFIX}GOR-61`, { plan_purchase: true, suppliers });
        const beforeResponse = await detail("fg", fg.id, tokens.fgWriter);
        const before = ((await beforeResponse.json()) as { data: ResponseItemDTO }).data;
        const longDescription = `Catatan panjang ${"x".repeat(120)}`;
        const edited = suppliers.map((entry, index) =>
            row({ supplier_slug: slugs[index] as string, unit_price: 5000 + index, currency: "IDR", is_preferred: index === 0 }),
        );

        const response = await send(
            `fg/${fg.id}`,
            "PUT",
            tokens.fgWriter,
            editBody(fg.version, { description: longDescription, suppliers: edited }),
        );

        expect(response.status).toBe(200);
        const after = ((await response.json()) as { data: ResponseItemDTO }).data;
        const identity = { email: `${ACTIVITY_EMAIL_PREFIX}act-as@test.local`, actAsTargetEmail: targetEmail };
        const description = describeItemUpdate(before, after, activityDescriptionBudget(identity.actAsTargetEmail));
        await logActivityFor(identity, "UPDATE", description);

        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { email: identity.email } });
        expect(log.description.startsWith(`[act-as ${targetEmail}] `)).toBe(true);
        expect(log.description).toContain(`Updated FG item "${fg.sku}"`);
        expect(log.description.length).toBeLessThanOrEqual(255);
        // The logger cut nothing: the description ends with the whole omitted count.
        expect(log.description).not.toEndWith("...");
        expect((log.description.match(/~ips-/g) ?? []).length).toBeGreaterThan(0);
        const hidden = Number(/dan (\d+) perubahan supplier lainnya$/.exec(log.description)?.[1]);
        expect((log.description.match(/~ips-/g) ?? []).length + hidden).toBe(5);
    });
});

// D13, CODE r1 B1a-2: two edits that add the same NEW inline supplier name race on the unique
// `slug` and `code` of the supplier. Both edits must succeed, and the two items must share the
// one supplier row the winner created.
describe("D13: the inline supplier create under a parallel edit", () => {
    test("B1a-2: two parallel edits that add the same new supplier name both answer 200 and share one row", async () => {
        const [first, second] = await Promise.all([seedRm(`${PREFIX}BTL-40`), seedRm(`${PREFIX}BTL-41`)]);
        const name = `${PREFIX}CV Sinar Baru`;
        const body = (version: number) =>
            rmEditBody(version, {
                suppliers: [row({ supplier: { name, country: "Indonesia" }, unit_price: 1200, currency: "IDR" })],
            });
        // Held-lock race (L036): both edits resolve the supplier before they reach their own item
        // row, so holding both item locks proves both supplier inserts ran before the release.
        const held = await holdLock(async (tx) => {
            await tx.item.updateMany({
                where: { id: { in: [first.id, second.id] } },
                data: { updated_by: "race-holder@test.local" },
            });
        });

        const pending = [first, second].map((item) => send(`rm/${item.id}`, "PUT", tokens.rmWriter, body(item.version)));
        await waitForLockWaiters(2);
        await held.release();
        const responses = await Promise.all(pending);

        expect(responses.map((response) => response.status)).toEqual([200, 200]);
        const suppliers = await prisma.supplier.findMany({ where: { name } });
        expect(suppliers).toHaveLength(1);
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: { in: [first.id, second.id] } } });
        expect(rows).toHaveLength(2);
        expect(rows.every((entry) => entry.supplier_id === suppliers[0]?.id)).toBe(true);
    });
});
