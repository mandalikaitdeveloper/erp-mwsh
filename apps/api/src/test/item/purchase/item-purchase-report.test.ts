import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import type { RequestItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import { ITEM_CSV_COLUMNS, ITEM_CSV_TEXT_MARKER, ItemImportPreviewResponseSchema } from "@erp/shared/item/import/import.schema";
import { ResponseTableReportSchema } from "@erp/shared/report/report.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { itemImportQueue } from "../../../modules/application/item/import/queue/item-import.queue.js";
import { processItemImportJob } from "../../../modules/application/item/import/queue/item-import.worker.js";
import * as importService from "../../../modules/application/item/import/import.service.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { escapeCell } from "../../../modules/application/item/shared/item-report.shared.js";
import { TEST_STAFF_ID } from "../../setup.js";

// T10: the purchase columns of the item export, the print, and the import round trip (README BR10–BR12;
// AC19–AC24, AB1, AB7). Real Postgres and Redis. The import runs through the routes and the queued job.

const PREFIX = "IPR-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9925;
const ACTOR = "item-purchase-report@test.local";
const SEED = "seed@test.local";
const BOM = "﻿";

type Type = "FG" | "RM";
type Currency = "IDR" | "USD" | "CNY" | "EUR" | "JPY";
const LOWER = { FG: "fg", RM: "rm" } as const;

// Suppliers: KJ-01 and CBB-01 are general (IDR), AP-01 is fragrance (USD). The codes carry the test prefix.
const KJ = `${PREFIX}KJ-01`;
const CBB = `${PREFIX}CBB-01`;
const AP = `${PREFIX}AP-01`;
const DASH = "-AB1";

const BTL30 = `${PREFIX}BTL-30`;
const LBL01 = `${PREFIX}LBL-01`;
const FO_AAA = `${PREFIX}FO-AAA`;
const GOR30 = `${PREFIX}GOR-30`;

const SUPPLIER_CELLS = ["SUPPLIER", "SUPPLIER NAME", "PRICE", "CURRENCY", "MOQ", "LEAD TIME"] as const;
const BLANK_SUPPLIER_CELLS = Object.fromEntries(SUPPLIER_CELLS.map((name) => [name, ""]));
const ALL = { scope: "ALL", query: { search: PREFIX, sortBy: "sku", sortOrder: "asc" } };

const mint = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });

// The editor reads and writes both types, with the general and the fragrance supplier keys.
const EDITOR_PERMS = [
    "item:rm:read", "item:rm:write", "item:fg:read", "item:fg:write", "supplier:read", "supplier:fragrance:read",
];
const tokens: Record<"editor" | "generalOnly" | "fragranceOnly" | "noSupplier", string> = {
    editor: "",
    generalOnly: "",
    fragranceOnly: "",
    noSupplier: "",
};

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "Content-Type": "application/json" });
const itemUrl = (type: Type, path: string) => `/api/app/item/${LOWER[type]}${path}`;

// RFC 4180 reader: quoted cells, doubled quotes, CRLF line ends. A quoted cell keeps its LF, CR, and tab.
const parseCsv = (text: string): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
        const char = text[i]!;
        if (quoted) {
            if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
            else if (char === '"') quoted = false;
            else cell += char;
        } else if (char === '"') quoted = true;
        else if (char === ",") { row.push(cell); cell = ""; }
        else if (char === "\r" && text[i + 1] === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; i += 1; }
        else cell += char;
    }
    if (cell !== "" || row.length > 0) { row.push(cell); rows.push(row); }
    return rows;
};

// The export of the route. `text` keeps the BOM, so the same bytes go back into the import.
const exportCsv = async (type: Type, body: unknown, token: string) => {
    const response = await app.request(itemUrl(type, "/report/csv"), {
        method: "POST",
        headers: json(token),
        body: JSON.stringify(body),
    });
    expect(response.status).toBe(200);
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await response.arrayBuffer());
    expect(text.startsWith(BOM)).toBe(true);
    return { text, rows: parseCsv(text.slice(BOM.length)) };
};

// One export row by SKU, keyed by the CSV header.
const rowFor = (rows: string[][], sku: string): Record<string, string> => {
    const data = rows.slice(1).find((row) => row[0] === sku);
    if (!data) throw new Error(`Row ${sku} is missing from the export`);
    return Object.fromEntries(rows[0]!.map((name, index) => [name, data[index] ?? ""]));
};
const supplierCells = (row: Record<string, string>) => Object.fromEntries(SUPPLIER_CELLS.map((name) => [name, row[name]]));

// Counts the calls that one export makes on its read transaction (N+1 guard, D09, T09). Same counter as the
// import worker test. The export opens its own transaction, so `$transaction` is replaced for this call only.
const countingTx = <T extends object>(target: T, onCall: () => void): T =>
    new Proxy(target, {
        get(obj, key) {
            const value: unknown = Reflect.get(obj, key, obj);
            if (typeof value === "function") return (...args: unknown[]) => { onCall(); return Reflect.apply(value, obj, args); };
            return typeof value === "object" && value !== null ? countingTx(value, onCall) : value;
        },
    });

const countExportCalls = async (body: unknown, token: string): Promise<{ calls: number; rows: string[][] }> => {
    let calls = 0;
    const real = prisma.$transaction;
    const bound = real.bind(prisma) as (...args: unknown[]) => unknown;
    prisma.$transaction = ((...args: unknown[]) => {
        const [run, ...rest] = args as [(tx: Prisma.TransactionClient) => Promise<unknown>, ...unknown[]];
        return bound((tx: Prisma.TransactionClient) => run(countingTx(tx, () => { calls += 1; })), ...rest);
    }) as typeof prisma.$transaction;
    try {
        const exported = await exportCsv("RM", body, token);
        return { calls, rows: exported.rows };
    } finally {
        prisma.$transaction = real;
    }
};

// Seeds `count` RM items under `prefix`. Each item has one preferred row (KJ-01) and its own price, 1000 + n.
async function seedPricedRm(prefix: string, count: number): Promise<Awaited<ReturnType<typeof seedRm>>[]> {
    const items: Awaited<ReturnType<typeof seedRm>>[] = [];
    for (let index = 1; index <= count; index += 1) {
        items.push(await seedRm(`${prefix}-${index}`, [link(KJ, 1000 + index)]));
    }
    return items;
}

// The export holds `count` data rows under `prefix`, and each row keeps its own supplier code and price.
const expectPricedRows = (rows: string[][], prefix: string, count: number): void => {
    expect(rows.length - 1).toBe(count);
    for (let index = 1; index <= count; index += 1) {
        const row = rowFor(rows, `${prefix}-${index}`);
        expect([row.SUPPLIER, row.PRICE]).toEqual([KJ, String(1000 + index)]);
    }
};

// Preview through the route, as the import page does.
const previewFile = async (type: Type, text: string, token: string) => {
    const form = new FormData();
    form.append("file", new File([text], `${LOWER[type]}-items.csv`, { type: "text/csv" }));
    const response = await app.request(itemUrl(type, "/import/preview"), { method: "POST", headers: auth(token), body: form });
    expect(response.status).toBe(200);
    return ItemImportPreviewResponseSchema.parse(((await response.json()) as { data: unknown }).data);
};

// Execute through the route, then run the queued job the way the worker process does.
const executeImport = async (type: Type, importId: string, token: string) => {
    const response = await app.request(itemUrl(type, "/import/execute"), {
        method: "POST",
        headers: json(token),
        body: JSON.stringify({ import_id: importId, mode: "update" }),
    });
    expect(response.status).toBe(202);
    await processItemImportJob((await itemImportQueue.getJob(importId))!);
    return importService.getStatus(type, importId, ACTOR);
};

// Supplier rows of every item of the test, sorted, for the before and after comparison.
const purchaseState = async () => {
    const items = await prisma.item.findMany({
        where: { sku: { startsWith: PREFIX } },
        select: {
            sku: true,
            plan_purchase: true,
            suppliers: {
                select: { unit_price: true, currency: true, min_buy: true, lead_time: true, is_preferred: true, supplier: { select: { code: true } } },
            },
        },
    });
    return items
        .map((item) => ({
            sku: item.sku,
            plan_purchase: item.plan_purchase,
            suppliers: item.suppliers
                .map((link) => ({
                    code: link.supplier.code,
                    unit_price: Number(link.unit_price),
                    currency: link.currency,
                    min_buy: link.min_buy === null ? null : Number(link.min_buy),
                    lead_time: link.lead_time,
                    is_preferred: link.is_preferred,
                }))
                .sort((a, b) => a.code.localeCompare(b.code)),
        }))
        .sort((a, b) => a.sku.localeCompare(b.sku));
};

const link = (
    code: string,
    unit_price: number,
    currency: Currency = "IDR",
    is_preferred = true,
    min_buy: number | null = null,
    lead_time: number | null = null,
): RequestItemSupplierDTO => ({ supplier_slug: code.toLowerCase(), unit_price, currency, min_buy, lead_time, is_preferred });

const seedRm = (sku: string, suppliers?: RequestItemSupplierDTO[]) =>
    createItem(
        { type: "RM", data: { sku, name: `${PREFIX}Botol ${sku}`, category: `${PREFIX}Botol`, unit: UNIT, min_stock: 2.5, is_others: true, ...(suppliers ? { suppliers } : {}) } },
        SEED,
    );

const seedFg = (sku: string, suppliers?: RequestItemSupplierDTO[]) =>
    createItem(
        {
            type: "FG",
            data: { sku, name: `${PREFIX}Parfum ${sku}`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN", plan_purchase: true, ...(suppliers ? { suppliers } : {}) },
        },
        SEED,
    );

const supplierRow = (code: string, name: string, currency: Currency = "IDR", is_fragrance = false) => ({
    code,
    name,
    slug: code.toLowerCase(),
    country: "Indonesia",
    source: "LOCAL" as const,
    currency,
    is_fragrance,
});

async function seedSuppliers(): Promise<void> {
    await prisma.supplier.createMany({
        data: [
            supplierRow(KJ, "PT Kaca Jaya"),
            supplierRow(CBB, "CV Botol Baru"),
            supplierRow(AP, "Aroma Prima", "USD", true),
        ],
    });
}

async function cleanup(): Promise<void> {
    // Items cascade their supplier rows (BR14); the suppliers go after them (Restrict FK).
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { OR: [{ code: { startsWith: PREFIX } }, { code: DASH }] } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    const keys = await redisClient.keys("item-import:*");
    if (keys.length > 0) await redisClient.del(...keys);
    for (const job of await itemImportQueue.getJobs(["waiting", "active", "completed", "failed", "delayed"])) await job.remove();
}

beforeAll(async () => {
    tokens.editor = await mint(EDITOR_PERMS);
    tokens.generalOnly = await mint(["item:rm:read", "item:rm:write", "supplier:read"]);
    tokens.fragranceOnly = await mint(["item:rm:read", "supplier:fragrance:read"]);
    tokens.noSupplier = await mint(["item:rm:read", "item:rm:write"]);
});

beforeEach(async () => {
    await cleanup();
    await seedSuppliers();
});
afterAll(cleanup);

describe("RM export shows the preferred supplier row (AC19)", () => {
    test("AC19: BTL-30 has KJ-01 with its preferred cells, and LBL-01 without rows has blank supplier cells", async () => {
        await seedRm(BTL30, [link(KJ, 2500.5, "IDR", true, 1000, 14)]);
        await seedRm(LBL01);

        const { rows } = await exportCsv("RM", ALL, tokens.editor);

        expect(supplierCells(rowFor(rows, BTL30))).toEqual({
            SUPPLIER: KJ,
            "SUPPLIER NAME": "PT Kaca Jaya",
            PRICE: "2500.5",
            CURRENCY: "IDR",
            MOQ: "1000",
            "LEAD TIME": "14",
        });
        expect(supplierCells(rowFor(rows, LBL01))).toEqual(BLANK_SUPPLIER_CELLS);
    });
});

describe("RM export hides the supplier row the actor cannot read (AC20, AB7)", () => {
    test("AC20: FO-AAA shows AP-01 to an actor with supplier:fragrance:read, and the import of blank cells leaves AP-01 unchanged", async () => {
        await seedRm(FO_AAA, [link(AP, 3.2, "USD", true)]);

        const control = await exportCsv("RM", ALL, tokens.editor);
        expect(supplierCells(rowFor(control.rows, FO_AAA)).SUPPLIER).toBe(AP);

        const hidden = await exportCsv("RM", ALL, tokens.generalOnly);
        expect(supplierCells(rowFor(hidden.rows, FO_AAA))).toEqual(BLANK_SUPPLIER_CELLS);

        const before = await purchaseState();
        const preview = await previewFile("RM", hidden.text, tokens.generalOnly);
        expect([preview.total, preview.invalid]).toEqual([1, 0]);
        const status = await executeImport("RM", preview.import_id, tokens.generalOnly);

        expect(status).toMatchObject({ failed: 0 });
        expect(await purchaseState()).toEqual(before);
    });

    test("AB7: an actor without supplier:read sees blank cells for BTL-30 and FO-AAA, and one with only supplier:fragrance:read sees only AP-01", async () => {
        await seedRm(BTL30, [link(KJ, 2500.5, "IDR", true, 1000, 14)]);
        await seedRm(FO_AAA, [link(AP, 3.2, "USD", true)]);

        const none = await exportCsv("RM", ALL, tokens.noSupplier);
        expect(supplierCells(rowFor(none.rows, BTL30))).toEqual(BLANK_SUPPLIER_CELLS);
        expect(supplierCells(rowFor(none.rows, FO_AAA))).toEqual(BLANK_SUPPLIER_CELLS);

        const fragranceOnly = await exportCsv("RM", ALL, tokens.fragranceOnly);
        expect(supplierCells(rowFor(fragranceOnly.rows, BTL30))).toEqual(BLANK_SUPPLIER_CELLS);
        expect(supplierCells(rowFor(fragranceOnly.rows, FO_AAA)).SUPPLIER).toBe(AP);
    });
});

describe("export and import round trip (AC21)", () => {
    test("AC21: 3 RM and 2 FG items with supplier rows export, import in Update mode with no row error, and keep their purchase data", async () => {
        await seedRm(BTL30, [link(KJ, 2500.5, "IDR", true, 1000, 14), link(CBB, 2400, "IDR", false)]);
        await seedRm(`${PREFIX}BTL-60`, [link(KJ, 3000, "IDR", true)]);
        await seedRm(LBL01, [link(CBB, 1200.25, "IDR", true, null, 7)]);
        await seedFg(GOR30, [link(KJ, 2500, "IDR", true, 50, 7)]);
        await seedFg(`${PREFIX}GOR-50`, [link(CBB, 900, "IDR", true)]);
        const before = await purchaseState();

        for (const [type, count] of [["RM", 3], ["FG", 2]] as const) {
            const exported = await exportCsv(type, ALL, tokens.editor);
            expect(exported.rows.length - 1).toBe(count);
            expect(exported.rows.slice(1).every((row) => row[exported.rows[0]!.indexOf("SUPPLIER")] !== "")).toBe(true);

            const preview = await previewFile(type, exported.text, tokens.editor);
            expect([preview.total, preview.invalid]).toEqual([count, 0]);
            const status = await executeImport(type, preview.import_id, tokens.editor);
            expect(status).toMatchObject({ failed: 0 });
        }

        expect(await purchaseState()).toEqual(before);
    });
});

describe("FG export of the purchase columns (AC22)", () => {
    test("AC22: a print with the supplier code and the price holds those 2 columns, and is_others stays a boolean", async () => {
        await seedFg(GOR30, [link(KJ, 2500, "IDR", true)]);

        const response = await app.request(itemUrl("FG", "/report/print"), {
            method: "POST",
            headers: json(tokens.editor),
            body: JSON.stringify({ ...ALL, columns: ["supplier_code", "unit_price", "is_others"] }),
        });

        expect(response.status).toBe(200);
        const report = ResponseTableReportSchema.parse(((await response.json()) as { data: unknown }).data);
        expect(report.columns).toEqual([
            { key: "supplier_code", label: "SUPPLIER" },
            { key: "unit_price", label: "PRICE" },
            { key: "is_others", label: "OTHERS" },
        ]);
        expect(report.rows).toEqual([{ supplier_code: KJ, unit_price: 2500, is_others: false }]);
    });
});

describe("formula and LF neutralization of the export (AC23, AC24, AB1)", () => {
    test("AC23: a supplier name with a formula and a code with a leading dash export as text, and the import links the item to -AB1", async () => {
        await prisma.supplier.create({ data: supplierRow(DASH, '=HYPERLINK("x")') });
        await seedRm(BTL30, [link(DASH, 1500, "IDR", true)]);
        const before = await purchaseState();

        const exported = await exportCsv("RM", ALL, tokens.editor);
        for (const row of exported.rows.slice(1)) {
            for (const value of row) expect(/^[=\-]/.test(value)).toBe(false);
        }
        expect(supplierCells(rowFor(exported.rows, BTL30))).toEqual({
            SUPPLIER: `${ITEM_CSV_TEXT_MARKER}${DASH}`,
            "SUPPLIER NAME": `${ITEM_CSV_TEXT_MARKER}=HYPERLINK("x")`,
            PRICE: "1500",
            CURRENCY: "IDR",
            MOQ: "",
            "LEAD TIME": "",
        });

        const preview = await previewFile("RM", exported.text, tokens.editor);
        expect(preview.invalid).toBe(0);
        expect(preview.rows[0]!.supplier_code).toBe(DASH);
        await executeImport("RM", preview.import_id, tokens.editor);
        expect(await purchaseState()).toEqual(before);
        expect((await purchaseState()).find((item) => item.sku === BTL30)!.suppliers).toEqual([
            { code: DASH, unit_price: 1500, currency: "IDR", min_buy: null, lead_time: null, is_preferred: true },
        ]);
    });

    test("AC24: a stored description that starts with LF exports without a leading LF, and the import reads it back trimmed", async () => {
        const item = await seedRm(BTL30);
        await prisma.item.update({ where: { id: item.id }, data: { description: "\nBotol kaca" } });

        const exported = await exportCsv("RM", ALL, tokens.editor);
        const cell = rowFor(exported.rows, BTL30).DESCRIPTION!;
        expect(cell.startsWith("\n")).toBe(false);
        expect(cell).toBe(`${ITEM_CSV_TEXT_MARKER}\nBotol kaca`);

        const preview = await previewFile("RM", exported.text, tokens.editor);
        expect(preview.invalid).toBe(0);
        await executeImport("RM", preview.import_id, tokens.editor);
        expect((await prisma.item.findUniqueOrThrow({ where: { sku: BTL30 } })).description).toBe("Botol kaca");
    });

    test("AC24: escapeCell gives a text cell that starts with LF the formula prefix, so the cell starts with the prefix and not with LF", () => {
        expect(escapeCell("\nBotol kaca")).toBe(`"'\nBotol kaca"`);
    });

    test("AB1: a supplier name that starts with a formula or a control character exports with the text marker, and the import accepts the file", async () => {
        const names = ["=A1", "+B2", "-C3", "@D4", "\tE5", "\rF6", "\nG7"];
        for (const [index, name] of names.entries()) {
            const code = `${PREFIX}NM${index + 1}`;
            await prisma.supplier.create({ data: supplierRow(code, name) });
            await seedRm(`${PREFIX}NM-${index + 1}`, [link(code, 100 + index, "IDR", true)]);
        }

        const exported = await exportCsv("RM", ALL, tokens.editor);
        const nameIndex = exported.rows[0]!.indexOf("SUPPLIER NAME");
        const supplierNames = exported.rows.slice(1).map((row) => row[nameIndex]!);

        expect(supplierNames).toEqual(names.map((name) => `${ITEM_CSV_TEXT_MARKER}${name}`));
        for (const value of supplierNames) expect(/^[=+\-@\t\r\n]/.test(value)).toBe(false);

        const preview = await previewFile("RM", exported.text, tokens.editor);
        expect([preview.total, preview.invalid]).toEqual([names.length, 0]);
    });
});

describe("export statement count and supplier data (D09, T09)", () => {
    test("ALL and SELECTED: one item and twenty items issue the same statements, and each row keeps its supplier", async () => {
        const oneSku = `${PREFIX}CNT-ONE`;
        const manySku = `${PREFIX}CNT-MANY`;
        const one = await seedPricedRm(oneSku, 1);
        const many = await seedPricedRm(manySku, 20);

        const allOne = await countExportCalls({ scope: "ALL", query: { search: oneSku, sortBy: "sku", sortOrder: "asc" } }, tokens.editor);
        const allMany = await countExportCalls({ scope: "ALL", query: { search: manySku, sortBy: "sku", sortOrder: "asc" } }, tokens.editor);
        const selectedOne = await countExportCalls({ scope: "SELECTED", selected_ids: one.map((item) => item.id) }, tokens.editor);
        const selectedMany = await countExportCalls({ scope: "SELECTED", selected_ids: many.map((item) => item.id) }, tokens.editor);

        expectPricedRows(allOne.rows, oneSku, 1);
        expectPricedRows(allMany.rows, manySku, 20);
        expectPricedRows(selectedOne.rows, oneSku, 1);
        expectPricedRows(selectedMany.rows, manySku, 20);
        expect(allOne.calls).toBeGreaterThan(0);
        expect(allMany.calls).toBe(allOne.calls);
        expect(selectedMany.calls).toBe(selectedOne.calls);
    });
});
