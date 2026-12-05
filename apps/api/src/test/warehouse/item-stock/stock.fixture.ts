import { randomUUID } from "node:crypto";
import type { ItemType, StockCondition } from "@prisma/client";
import { addPeriodMonths, currentPeriodMonth } from "@erp/shared/lib/period-month";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockEntries, type ItemStockEntry } from "../../../lib/item-stock-ledger.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { TEST_STAFF_ID } from "../../setup.js";

// Fixtures for the item stock read tests (docs/modules/warehouse/item-stock/flow.md). Stock enters through the
// item ledger (BR4), the same path as adjust, so a test never writes a balance row by hand. Each test file owns
// one prefix: the prefix names the items, the Warehouses, and the rows that the cleanup removes.

export const ACTOR = "item-stock-read@test.local";
export const OCT = new Date("2026-10-01T00:00:00.000Z");
export const NOV = new Date("2026-11-01T00:00:00.000Z");
const TX = { maxWait: 20_000, timeout: 30_000 };
const FG_SIZE = 9931;
const CATEGORY = "ISR Kategori";
const UNIT = "ISR UNIT";

type WarehouseTypeName = "FINISH_GOODS" | "RAW_MATERIAL";

export type StockLine = {
    itemId: string;
    itemType: ItemType;
    condition?: StockCondition;
    delta: number | string;
};

export async function newWarehouse(input: {
    slug: string;
    name: string;
    types: WarehouseTypeName[];
    stockRole?: "STANDARD" | "QC_INCOMING";
}): Promise<string> {
    const row = await prisma.warehouse.create({
        data: { slug: input.slug, name: input.name, type: input.types, stock_role: input.stockRole ?? "STANDARD", updated_by: ACTOR },
    });
    return row.id;
}

// `category` and `size` default to the fixture values. A row-order test passes its own (S7c1 decision k); `size` is FG only.
export async function newItem(type: ItemType, sku: string, name: string, shape: { category?: string; size?: number } = {}): Promise<string> {
    const category = shape.category ?? CATEGORY;
    const dto = type === "FG"
        ? await createItem({ type: "FG", data: { sku, name, category, unit: UNIT, size: shape.size ?? FG_SIZE, gender: "WOMEN" } }, ACTOR)
        : await createItem({ type: "RM", data: { sku, name, category, unit: UNIT } }, ACTOR);
    return dto.id;
}

// One posting per Warehouse: the ledger locks one Warehouse per transaction (flow.md → Lock order). Each line adds its
// delta to the one live row of its key (item-stock-live README BR1); a line has no month.
export async function postStock(warehouseId: string, lines: StockLine[]): Promise<void> {
    const entries: ItemStockEntry[] = lines.map((line) => ({
        item_id: line.itemId,
        item_type: line.itemType,
        warehouse_id: warehouseId,
        stock_condition: line.condition ?? "GOOD",
        delta: line.delta,
    }));
    await prisma.$transaction(async (tx) => {
        await lockItemStockWarehouse(tx, warehouseId);
        await lockItemStockItems(tx, lines.map((line) => line.itemId));
        await postItemStockEntries(tx, entries, { posting_group_id: randomUUID(), actor: ACTOR, reason: "Saldo awal uji" });
    }, TX);
}

// Report cost fixtures (D09, S22). `seedScaleItems` writes `count` FG items in a few set-based statements. Each item
// holds GOOD 10 at the first Warehouse (IN 6 in the month before, IN 4 now) and GOOD 4 at the second (IN 4 now). For the
// range of the current month, a row then reads Saldo Awal 6, Masuk 8, Keluar 0, Saldo Akhir 14, Tersedia 14. The rows
// follow the arithmetic CHECK of the movements, so the history is a valid ledger. A test fixture may write the test database.
export type ScaleWarehouses = { first: string; second: string };

export async function newScaleWarehouses(prefix: string): Promise<ScaleWarehouses> {
    return {
        first: await newWarehouse({ slug: `${prefix}gfg-a`, name: `${prefix}Gudang A`, types: ["FINISH_GOODS"] }),
        second: await newWarehouse({ slug: `${prefix}gfg-b`, name: `${prefix}Gudang B`, types: ["FINISH_GOODS"] }),
    };
}

export async function seedScaleItems(prefix: string, tag: string, count: number, warehouses: ScaleWarehouses): Promise<void> {
    const template = `${prefix}tpl-${tag}`;
    await newItem("FG", template, `${prefix}Tpl ${tag}`);
    const like = `${prefix}${tag}-%`;
    await prisma.$executeRaw`
        INSERT INTO items (id, sku, type, name, category_id, unit_id, status, size_id, gender, is_others, plan_purchase, version, created_at, updated_at)
        SELECT gen_random_uuid()::text, ${`${prefix}${tag}-`}::text || lpad(g::text, 6, '0'), 'FG'::"ItemType", ${`${prefix}${tag} `}::text || g::text,
               t.category_id, t.unit_id, 'ACTIVE'::"ItemStatus", t.size_id, t.gender, false, false, 1, now(), now()
        FROM generate_series(1, ${count}::int) AS g
        CROSS JOIN (SELECT category_id, unit_id, size_id, gender FROM items WHERE sku = ${template}) AS t`;
    await prisma.$executeRaw`
        INSERT INTO item_stock_balances (item_id, item_type, warehouse_id, stock_condition, qty, created_at, updated_at)
        SELECT i.id, 'FG'::"ItemType", w.id, 'GOOD'::"StockCondition", w.qty, now(), now()
        FROM items i
        CROSS JOIN (VALUES (${warehouses.first}::text, 10), (${warehouses.second}::text, 4)) AS w(id, qty)
        WHERE i.sku LIKE ${like}`;
    await prisma.$executeRaw`
        INSERT INTO item_stock_movements (item_id, item_type, warehouse_id, stock_condition, movement_type, qty, qty_before, qty_after, reason, actor, posting_group_id, created_at)
        SELECT i.id, 'FG'::"ItemType", m.warehouse_id, 'GOOD'::"StockCondition", 'IN'::"MovementType", m.qty, m.before, m.before + m.qty,
               'fixture', ${ACTOR}, gen_random_uuid(), m.at
        FROM items i
        CROSS JOIN (VALUES
            (${warehouses.first}::text, 6, 0, date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta') - interval '10 days' - interval '7 hours'),
            (${warehouses.first}::text, 4, 6, now() AT TIME ZONE 'UTC'),
            (${warehouses.second}::text, 4, 0, now() AT TIME ZONE 'UTC')
        ) AS m(warehouse_id, qty, before, at)
        WHERE i.sku LIKE ${like}`;
    await prisma.$executeRaw`ANALYZE item_stock_movements`;
    await prisma.$executeRaw`ANALYZE item_stock_balances`;
    await prisma.$executeRaw`ANALYZE items`;
}

// Sets the reservation (Dipesan) of one balance key. The read tests need a value that a draft would reserve (BR72);
// the reservation writers have their own tests. The key must already hold a balance row.
export async function setReserved(itemId: string, warehouseId: string, condition: StockCondition, qty: number): Promise<void> {
    await prisma.itemStockBalance.updateMany({
        where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: condition },
        data: { reserved_qty: qty },
    });
}

export async function trashItem(itemId: string): Promise<void> {
    await prisma.item.update({ where: { id: itemId }, data: { deleted_at: new Date() } });
}

export async function restoreItem(itemId: string): Promise<void> {
    await prisma.item.update({ where: { id: itemId }, data: { deleted_at: null } });
}

// Item stock rows go first (Restrict), then items, then Warehouses. Old stock is not touched here.
export async function cleanupItemStock(prefix: string): Promise<void> {
    await prisma.itemStockMovement.deleteMany({ where: { item: { sku: { startsWith: prefix } } } });
    await prisma.itemStockBalance.deleteMany({ where: { item: { sku: { startsWith: prefix } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: prefix } } });
    await prisma.itemStockMovement.deleteMany({ where: { warehouse: { slug: { startsWith: prefix } } } });
    await prisma.itemStockBalance.deleteMany({ where: { warehouse: { slug: { startsWith: prefix } } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: prefix } } });
}

export async function tokenWith(perms: string[]): Promise<string> {
    return encryptAccess({ sub: TEST_STAFF_ID, role: "staff", email: "staff@test.local", perms, is_system: false });
}

export async function get(path: string, token?: string): Promise<Response> {
    return app.request(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
}

export async function post(path: string, body: unknown, token?: string): Promise<Response> {
    return app.request(path, {
        method: "POST",
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
}

// The business month `offset` months from now: 0 is this month, -1 the month before. Adjust windows follow the
// clock (BR14), so a test derives its months here and never hard-codes one.
export const monthKey = (offset: number): string => addPeriodMonths(currentPeriodMonth(), offset);

// The stored form of a month key: the first day of the month, in UTC (period_month).
export function monthDate(key: string): Date {
    const [year, month] = key.split("-").map(Number);
    return new Date(Date.UTC(year!, month! - 1, 1));
}

export function query(params: Record<string, string>): string {
    return new URLSearchParams(params).toString();
}

// The row with this SKU. A missing row fails the test with its SKU in the message.
export function findRow<T extends { sku: string }>(rows: T[], sku: string): T {
    const row = rows.find((candidate) => candidate.sku === sku);
    if (!row) throw new Error(`Baris dengan SKU ${sku} tidak ada`);
    return row;
}
