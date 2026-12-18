import { randomUUID } from "node:crypto";
import type { ItemType, StockCondition } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../lib/item-stock-ledger.js";
import { createItem } from "../../modules/application/item/item.service.js";
import type { TransferActor } from "../../modules/application/warehouse/transfer/internal/transfer.shared.js";

// Fixtures of the warehouse transfer suites. Every row carries one prefix, so cleanup is scoped.
export const TRF_PREFIX = "trf-t-";

// Every fixture actor holds `warehouse:read` (scope: all Warehouses, transfer BR28, BR32) unless a test names a scope.
export const actorOf = (id: string, email: string, perms: string[] = ["warehouse:read"]): TransferActor => ({ id, email, perms, is_system: false });
export const MAKER = actorOf("aaaaaaaa-0000-0000-0000-0000000000a1", "maker@test.local");
export const OTHER = actorOf("aaaaaaaa-0000-0000-0000-0000000000a2", "other@test.local");

export type TransferFixture = {
    source: { id: string; slug: string };
    destination: { id: string; slug: string };
    fgWarehouses: { source: { id: string; slug: string }; destination: { id: string; slug: string } };
    // ITEM documents (S7c1): items of the item master, with stock in the item ledger.
    itemRm: { id: string; sku: string };
    itemRm2: { id: string; sku: string };
    itemFg: { id: string; sku: string };
};

let counter = 0;
const unique = (): string => `${Date.now().toString(36)}${(counter += 1)}`;

export async function seedTransferFixture(): Promise<TransferFixture> {
    const tag = unique();
    const warehouse = (name: string, type: Array<"RAW_MATERIAL" | "FINISH_GOODS">) =>
        prisma.warehouse.create({ data: { slug: `${TRF_PREFIX}${name}-${tag}`, name: `TRF-T ${name} ${tag}`, type }, select: { id: true, slug: true } });
    const [source, destination, fgSource, fgDestination] = [
        await warehouse("src", ["RAW_MATERIAL"]), await warehouse("dst", ["RAW_MATERIAL"]),
        await warehouse("fgsrc", ["FINISH_GOODS"]), await warehouse("fgdst", ["FINISH_GOODS"]),
    ];
    // Each pair is a supply route (transfer BR34): the destination is supplied from the source.
    await prisma.warehouseSupply.createMany({
        data: [
            { warehouse_id: destination.id, supplier_warehouse_id: source.id },
            { warehouse_id: fgDestination.id, supplier_warehouse_id: fgSource.id },
        ],
    });
    const itemRm = await newTransferItem("RM", `${TRF_PREFIX}irm-a-${tag}`);
    const itemRm2 = await newTransferItem("RM", `${TRF_PREFIX}irm-b-${tag}`);
    const itemFg = await newTransferItem("FG", `${TRF_PREFIX}ifg-${tag}`);
    return { source, destination, fgWarehouses: { source: fgSource, destination: fgDestination }, itemRm, itemRm2, itemFg };
}

const FIXTURE_ACTOR = "trf-t-fixture@test.local";
const ITEM_FG_SIZE = 9931;

export async function newTransferItem(type: ItemType, sku: string): Promise<{ id: string; sku: string }> {
    const dto = type === "FG"
        ? await createItem({ type: "FG", data: { sku, name: `TRF-T ${sku}`, category: "TRF-T Kategori", unit: "TRF-T UNIT", size: ITEM_FG_SIZE, gender: "WOMEN" } }, FIXTURE_ACTOR)
        : await createItem({ type: "RM", data: { sku, name: `TRF-T ${sku}`, category: "TRF-T Kategori", unit: "TRF-T UNIT" } }, FIXTURE_ACTOR);
    return { id: dto.id, sku };
}

/** Puts item stock through the item ledger, the only writer of item balances (item-stock SOP 11). */
export async function seedItemStock(item: { id: string }, itemType: ItemType, warehouseId: string, qty: number, condition: StockCondition = "GOOD"): Promise<void> {
    await prisma.$transaction(async (tx) => {
        await lockItemStockWarehouse(tx, warehouseId);
        await lockItemStockItems(tx, [item.id]);
        await postItemStockEntries(tx, [{ item_id: item.id, item_type: itemType, warehouse_id: warehouseId, stock_condition: condition, delta: qty }],
            { posting_group_id: randomUUID(), actor: FIXTURE_ACTOR, reason: "Saldo awal uji" });
    }, { maxWait: 20_000, timeout: 30_000 });
}

/** The live item balance of a key; a missing row reads as zero. */
export async function itemBalance(itemId: string, warehouseId: string, condition: StockCondition = "GOOD"): Promise<{ qty: number; reserved: number }> {
    const row = await prisma.itemStockBalance.findUnique({ where: { item_id_warehouse_id_stock_condition: { item_id: itemId, warehouse_id: warehouseId, stock_condition: condition } } });
    return { qty: Number(row?.qty ?? 0), reserved: Number(row?.reserved_qty ?? 0) };
}

/** Removes every row of this prefix, children before parents (RESTRICT FKs). */
export async function cleanupTransferFixtures(): Promise<void> {
    const where = { OR: [{ source_warehouse: { slug: { startsWith: TRF_PREFIX } } }, { destination_warehouse: { slug: { startsWith: TRF_PREFIX } } }] };
    const ids = (await prisma.stockTransfer.findMany({ where, select: { id: true } })).map((row) => row.id);
    const byTransfer = { transfer_id: { in: ids } };
    // Item movements may point at a transfer (RESTRICT), so they go first. Item rows then go before their Warehouses.
    await prisma.itemStockMovement.deleteMany({ where: { OR: [{ stock_transfer_id: { in: ids } }, { item: { sku: { startsWith: TRF_PREFIX } } }, { warehouse: { slug: { startsWith: TRF_PREFIX } } }] } });
    await prisma.stockTransferEvent.deleteMany({ where: byTransfer });
    await prisma.stockTransferResolution.deleteMany({ where: byTransfer });
    await prisma.stockTransferReceiptItem.deleteMany({ where: { receipt: byTransfer } });
    await prisma.stockTransferReceipt.deleteMany({ where: byTransfer });
    await prisma.stockTransferItem.deleteMany({ where: byTransfer });
    await prisma.stockTransfer.deleteMany({ where: { id: { in: ids } } });
    await prisma.itemStockBalance.deleteMany({ where: { OR: [{ item: { sku: { startsWith: TRF_PREFIX } } }, { warehouse: { slug: { startsWith: TRF_PREFIX } } }] } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: TRF_PREFIX } } });
    const warehouses = (await prisma.warehouse.findMany({ where: { slug: { startsWith: TRF_PREFIX } }, select: { id: true } })).map((row) => row.id);
    await prisma.warehouseSupply.deleteMany({ where: { OR: [{ warehouse_id: { in: warehouses } }, { supplier_warehouse_id: { in: warehouses } }] } });
    await prisma.warehouse.deleteMany({ where: { id: { in: warehouses } } });
}
