import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { jakartaToday } from "../../../../lib/outlet-safety-stock.js";
import { execute, preview } from "../../../../modules/application/warehouse/item-stock/outlet-sales/outlet-sales.service.js";
import { processItemStockSalesImportJob } from "../../../../modules/application/warehouse/item-stock/outlet-sales/queue/outlet-sales.worker.js";
import { newItem } from "../stock.fixture.js";
import { cleanupOutletStock, newOutlet, postOutletStock, type OutletFixture } from "../outlet/outlet.fixture.js";

// Fixtures of the S7g sales import tests (docs/modules/warehouse/item-stock/flow.md → S7g). Each test file owns one prefix: it names
// the items, the outlets, and the posted imports that the cleanup removes. Stock enters through the item ledger, never by a hand-written
// balance row (BR4). The prefix of the outlet CODE is the prefix in upper case: a CSV cell writes `codeOf(P, "tp")`.

export const SALES_OWNER = "item-stock-sales-import@test.local";
export const SALES_OTHER_OWNER = "item-stock-sales-import-other@test.local";
// A literal on purpose: a test must fail when the code renames the key.
export const SALES_PREVIEW_KEY = (importId: string): string => `item-stock-sales-import:preview:${importId}`;
export const SALES_STATUS_KEY = (importId: string): string => `item-stock-sales-import:status:${importId}`;
export const SALES_PREVIEW_PATTERN = "item-stock-sales-import:*";

// A CSV file from lines, with a LF line end and no BOM. The caller writes quotes and delimiters.
export const csvFile = (lines: string[]): Buffer => Buffer.from(lines.join("\n"), "utf8");

// The outlet code that `newOutlet` gives: the slug in upper case.
export const codeOf = (prefix: string, tag: string): string => `${prefix}${tag}`.toUpperCase().slice(0, 50);

export type SalesFixtureOutlet = OutletFixture & { code: string };

export async function seedOutlets(prefix: string, tags: string[]): Promise<Record<string, SalesFixtureOutlet>> {
    const outlets: Record<string, SalesFixtureOutlet> = {};
    for (const tag of tags) outlets[tag] = { ...(await newOutlet(prefix, tag)), code: codeOf(prefix, tag) };
    return outlets;
}

// Live FG items with SKU = prefix + name.
export async function seedFgItems(prefix: string, names: string[]): Promise<Record<string, string>> {
    const ids: Record<string, string> = {};
    for (const name of names) ids[name] = await newItem("FG", `${prefix}${name}`, `${prefix}${name} item`);
    return ids;
}

export const postGoodAt = (outletId: string, itemId: string, qty: number): Promise<void> => postOutletStock(outletId, [{ itemId, delta: qty }]);

// A posted import header with one active outlet row per outlet (the guard of BR92). The header is a fixture of the rows that the
// execute writes; the execute tests make their own through the worker.
export async function insertPostedImport(
    prefix: string,
    tag: string,
    outletIds: string[],
    salesDate: string,
    over: { active?: boolean } = {},
): Promise<{ id: string; documentNumber: string }> {
    const id = randomUUID();
    const documentNumber = `IPO-${prefix.toUpperCase()}${tag}`.slice(0, 30);
    await prisma.itemStockSalesImport.create({
        data: {
            id,
            slug: `${prefix}${tag}`,
            document_number: documentNumber,
            sales_date: new Date(salesDate),
            original_filename: "penjualan.csv",
            outlet_count: outletIds.length,
            line_count: outletIds.length,
            sales_qty: outletIds.length,
            customer_return_qty: 0,
            created_by: SALES_OWNER,
            posted_at: new Date(),
            outlets: { create: outletIds.map((outletId) => ({ outlet_id: outletId, is_active: over.active ?? true })) },
        },
    });
    return { id, documentNumber };
}

// Children before parents (Restrict): lines, outlet rows, movements, headers, then the item stock rows and outlets. The imports that
// the worker posts have the slug of their document number, so the cleanup finds them by the outlets of the prefix too.
export async function cleanupSalesImport(prefix: string): Promise<void> {
    const ownedImport = { OR: [{ slug: { startsWith: prefix } }, { outlets: { some: { outlet: { slug: { startsWith: prefix } } } } }] };
    await prisma.itemStockSalesImportLine.deleteMany({ where: { import_outlet: { sales_import: ownedImport } } });
    await prisma.itemStockSalesImportOutlet.deleteMany({ where: { sales_import: ownedImport } });
    await prisma.itemStockMovement.deleteMany({ where: { sales_import: ownedImport } });
    await prisma.itemStockSalesImport.deleteMany({ where: ownedImport });
    await cleanupOutletStock(prefix);
}

export async function clearSalesImportRedis(): Promise<void> {
    const keys = await redisClient.keys(SALES_PREVIEW_PATTERN);
    if (keys.length > 0) await redisClient.del(...keys);
}

// The stored preview of one import, as Redis holds it (the `ImportCacheService` envelope).
export async function readStoredPreview(importId: string): Promise<{ owner: string; data: Record<string, unknown> } | null> {
    const raw = await redisClient.get(SALES_PREVIEW_KEY(importId));
    return raw === null ? null : (JSON.parse(raw) as { owner: string; data: Record<string, unknown> });
}

// The date of today and of the day after, in Asia/Jakarta.
export const todayJakarta = (): string => jakartaToday(new Date());
export const tomorrowJakarta = (): string => {
    const next = new Date(`${todayJakarta()}T00:00:00.000Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    return next.toISOString().slice(0, 10);
};
export const daysAgoJakarta = (days: number): string => {
    const past = new Date(`${todayJakarta()}T00:00:00.000Z`);
    past.setUTCDate(past.getUTCDate() - days);
    return past.toISOString().slice(0, 10);
};

// Posts one import as production does: preview, execute (status and job), then the processor. It returns the posted import.
export async function postSalesImportThroughWorker(
    lines: string[],
    salesDate: string,
    owner: string = SALES_OWNER,
): Promise<{ importId: string; slug: string }> {
    const { import_id } = await preview(csvFile(["OUTLET,SKU,QTY", ...lines]), { sales_date: new Date(salesDate), original_filename: "penjualan.csv" }, owner);
    await execute(import_id, owner);
    const result = await processItemStockSalesImportJob({ data: { import_id, actor_email: owner } });
    if (result.state !== "DONE" || !result.slug) throw new Error(`Fixture import did not post: ${result.state}`);
    return { importId: import_id, slug: result.slug };
}
