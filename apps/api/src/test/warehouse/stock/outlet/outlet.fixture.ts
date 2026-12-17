import { randomUUID } from "node:crypto";
import type { StockCondition } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { lockItemStockItems, lockItemStockOutlets, postItemStockEntries } from "../../../../lib/item-stock-ledger.js";
import { ACTOR } from "../stock.fixture.js";

// Fixtures of the outlet item stock tests (docs/modules/warehouse/item-stock/api.md → S7f delta; ADR 0028). Stock enters through
// the item ledger with an outlet key, the same path as the service, so a test never writes a balance row by hand (BR4).
// Each test file owns one prefix: it names the items and the outlets that the cleanup removes.

const TX = { maxWait: 20_000, timeout: 30_000 };

export type OutletFixture = { id: string; slug: string; name: string };

// A live RETAIL outlet. The slug and the name carry the prefix, so the cleanup finds the row.
export async function newOutlet(prefix: string, tag: string, over: { trashed?: boolean } = {}): Promise<OutletFixture> {
    const slug = `${prefix}${tag}`;
    const row = await prisma.outlet.create({
        data: {
            slug,
            code: slug.toUpperCase().slice(0, 50),
            name: `${prefix}Outlet ${tag}`,
            type: "RETAIL",
            deleted_at: over.trashed ? new Date() : null,
        },
    });
    return { id: row.id, slug: row.slug, name: row.name };
}

export type OutletStockLine = { itemId: string; condition?: StockCondition; delta: number };

// One posting at one outlet: the ledger lock order is the outlet FOR SHARE, then the items FOR UPDATE (flow.md → S7f Lock order).
export async function postOutletStock(outletId: string, lines: OutletStockLine[]): Promise<void> {
    await prisma.$transaction(async (tx) => {
        await lockItemStockOutlets(tx, [outletId]);
        await lockItemStockItems(tx, lines.map((line) => line.itemId));
        await postItemStockEntries(
            tx,
            lines.map((line) => ({
                item_id: line.itemId,
                item_type: "FG" as const,
                outlet_id: outletId,
                stock_condition: line.condition ?? "GOOD",
                delta: line.delta,
            })),
            { posting_group_id: randomUUID(), actor: ACTOR, reason: "Saldo awal uji" },
        );
    }, TX);
}

// Sets the reservation (Dipesan) of one RETURN key at an outlet. The read tests need the value that a Retur draft would reserve
// (BR78); the reservation writers have their own tests. The key must already hold a balance row.
export async function setOutletReserved(itemId: string, outletId: string, qty: number): Promise<void> {
    await prisma.itemStockBalance.updateMany({
        where: { item_id: itemId, outlet_id: outletId, stock_condition: "RETURN" },
        data: { reserved_qty: qty },
    });
}

// An integration client that manages the outlet (BR84): the outlet stays listed and writable in item stock.
// S11 (BR16): it also refuses the ERP item writers. The code carries a random tail, so one test can assign several outlets.
export async function assignIntegrationClient(prefix: string, outletId: string): Promise<string> {
    const client = await prisma.integrationClient.create({
        data: { code: `${prefix}client-${randomUUID().slice(0, 8)}`.toUpperCase().slice(0, 40), name: `${prefix}Client`, created_by: ACTOR },
    });
    await prisma.integrationStockLocation.create({ data: { client_id: client.id, outlet_id: outletId, created_by: ACTOR } });
    return client.id;
}

// Children before parents (Restrict): movements, condition documents (reversals first), balances, items, the integration rows, outlets.
export async function cleanupOutletStock(prefix: string): Promise<void> {
    const owned = { OR: [{ item: { sku: { startsWith: prefix } } }, { outlet: { slug: { startsWith: prefix } } }] };
    await prisma.itemStockMovement.deleteMany({ where: owned });
    await prisma.itemStockConditionDocument.deleteMany({ where: { reversal_of_id: { not: null }, ...owned } });
    await prisma.itemStockConditionDocument.deleteMany({ where: owned });
    await prisma.itemStockBalance.deleteMany({ where: owned });
    await prisma.item.deleteMany({ where: { sku: { startsWith: prefix } } });
    await prisma.integrationStockLocation.deleteMany({ where: { outlet: { slug: { startsWith: prefix } } } });
    await prisma.integrationClient.deleteMany({ where: { name: { startsWith: prefix } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: prefix } } });
}
