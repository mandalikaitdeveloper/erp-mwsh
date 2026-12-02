import { spyOn } from "bun:test";
import { randomUUID } from "node:crypto";
import { redisClient } from "../../../../config/redis.js";
import prisma from "../../../../config/prisma.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { newItem, newWarehouse, postStock } from "../stock.fixture.js";

// Fixtures of the item stock import tests (docs/modules/warehouse/item-stock/flow.md → Import (S7d)). Each test
// file owns one prefix; it names the items and the Warehouses that the cleanup of `stock.fixture.ts` removes.
// Stock enters through the item ledger, never by a hand-written balance row (BR4).

export const IMPORT_OWNER = "item-stock-import@test.local";
export const OTHER_OWNER = "item-stock-import-other@test.local";
export const IMPORT_PREVIEW_KEY = (importId: string): string => `item-stock-import:preview:${importId}`;

// A CSV file from lines, with a LF line end and no BOM. The caller writes quotes and delimiters.
export const csvFile = (lines: string[]): Buffer => Buffer.from(lines.join("\n"), "utf8");

// Seeded items of one type: a few named items, with the SKU = prefix + name.
export async function seedItems(prefix: string, type: "FG" | "RM", names: string[]): Promise<Record<string, string>> {
    const ids: Record<string, string> = {};
    for (const name of names) ids[name] = await newItem(type, `${prefix}${name}`, `${prefix}${name} item`);
    return ids;
}

export async function seedWarehouse(prefix: string, suffix: string): Promise<string> {
    return newWarehouse({ slug: `${prefix}${suffix}`, name: `${prefix}${suffix} gudang`, types: ["FINISH_GOODS", "RAW_MATERIAL"] });
}

// `count` extra live FG items in one set-based statement (S18, D09). The template item gives the category, unit,
// and size. A test fixture may write the test database.
export async function seedBulkFgItems(prefix: string, tag: string, count: number): Promise<void> {
    const template = `${prefix}tpl-${tag}`;
    await newItem("FG", template, `${prefix}Tpl ${tag}`);
    if (count === 0) return;
    await prisma.$executeRaw`
        INSERT INTO items (id, sku, type, name, category_id, unit_id, status, size_id, gender, is_others, plan_purchase, version, created_at, updated_at)
        SELECT gen_random_uuid()::text, ${`${prefix}${tag}-`}::text || lpad(g::text, 6, '0'), 'FG'::"ItemType", ${`${prefix}${tag} `}::text || g::text,
               t.category_id, t.unit_id, 'ACTIVE'::"ItemStatus", t.size_id, t.gender, false, false, 1, now(), now()
        FROM generate_series(1, ${count}::int) AS g
        CROSS JOIN (SELECT category_id, unit_id, size_id, gender FROM items WHERE sku = ${template}) AS t`;
    await prisma.$executeRaw`ANALYZE items`;
}

// Add only enough fixture rows to reach the requested live FG total, including the template item.
export async function seedBulkFgItemsToLiveTotal(prefix: string, tag: string, targetLiveCount: number): Promise<void> {
    const existingCount = await prisma.item.count({ where: { type: "FG", deleted_at: null } });
    const fixtureCount = targetLiveCount - existingCount;
    if (fixtureCount < 1) throw new Error("Cannot seed the requested FG total from the existing live rows");
    await seedBulkFgItems(prefix, tag, fixtureCount - 1);
}

// Stock of one item in one Warehouse through the ledger: GOOD 10 (an adjust), an IN 5 then an OUT 5 (a live row 0
// with two movements), or REJECT 2 only (AC68).
export async function postGood(warehouseId: string, itemId: string, itemType: "FG" | "RM", qty: number): Promise<void> {
    await postStock(warehouseId, [{ itemId, itemType, delta: qty }]);
}

export async function postInThenOut(warehouseId: string, itemId: string, itemType: "FG" | "RM", qty: number): Promise<void> {
    await postStock(warehouseId, [{ itemId, itemType, delta: qty }]);
    await postStock(warehouseId, [{ itemId, itemType, delta: -qty }]);
}

export async function postReject(warehouseId: string, itemId: string, itemType: "FG" | "RM", qty: number): Promise<void> {
    await postStock(warehouseId, [{ itemId, itemType, condition: "REJECT", delta: qty }]);
}

// The stored preview of one import, as Redis holds it (the `ImportCacheService` envelope).
export async function readStoredPreview(importId: string): Promise<{ owner: string; data: Record<string, unknown> } | null> {
    const raw = await redisClient.get(IMPORT_PREVIEW_KEY(importId));
    return raw === null ? null : (JSON.parse(raw) as { owner: string; data: Record<string, unknown> });
}

export const newImportId = (): string => randomUUID();

// The Redis keys of the execute and the status (data.md → Import state). The names are literals on purpose: a test
// must fail when the code renames a key.
export const IMPORT_STATUS_KEY = (importId: string): string => `item-stock-import:status:${importId}`;
export const IMPORT_LOCK_KEY = (type: "FG" | "RM", warehouseId: string): string => `item-stock-import:lock:${type}:${warehouseId}`;

// Removes every key of the import state, so each test starts with no preview, status, or lock.
export async function clearImportRedis(): Promise<void> {
    const keys = await redisClient.keys("item-stock-import:*");
    if (keys.length > 0) await redisClient.del(...keys);
}

// A status as the worker would leave it (the `ImportCacheService` envelope). Only a test writes it this way.
export async function writeStoredStatus(importId: string, owner: string, data: unknown): Promise<void> {
    await redisClient.setex(IMPORT_STATUS_KEY(importId), 3_600, JSON.stringify({ owner, data }));
}

export async function readStoredStatus(importId: string): Promise<{ owner: string; data: Record<string, unknown> } | null> {
    const raw = await redisClient.get(IMPORT_STATUS_KEY(importId));
    return raw === null ? null : (JSON.parse(raw) as { owner: string; data: Record<string, unknown> });
}

// A hook on the status writes of the worker. The worker writes the status once before the first chunk (write 1) and
// once after each chunk commit (write 2 is after chunk 1). The hook runs before write `nth` and may throw: that is a
// transient error after a committed chunk, the retry case of AC70 and AC89. Call `restore` in a `finally`.
export function hookStatusWrites(hook: (nth: number) => Promise<void>): { restore: () => void } {
    const original = ImportCacheService.save.bind(ImportCacheService);
    let writes = 0;
    const spy = spyOn(ImportCacheService, "save").mockImplementation(async (prefix, id, data, owner, ttl) => {
        if (prefix === "item-stock-import:status") await hook(++writes);
        return original(prefix, id, data, owner, ttl);
    });
    return { restore: () => spy.mockRestore() };
}

// Every key name in a value, at any depth. A preview must hold no month and no date key (BR44, A21).
export function keyNamesOf(value: unknown): string[] {
    if (Array.isArray(value)) return value.flatMap(keyNamesOf);
    if (value !== null && typeof value === "object") {
        return Object.entries(value).flatMap(([key, inner]) => [key, ...keyNamesOf(inner)]);
    }
    return [];
}
