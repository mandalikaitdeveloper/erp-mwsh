import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { changeItemStockReservations, lockItemStockItems, lockItemStockWarehouse } from "../../../../lib/item-stock-ledger.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cleanupOpnames } from "../../stock-opname/fixtures.js";
import { cleanupItemStock, newItem, newWarehouse, postStock } from "../stock.fixture.js";

// Fixtures of the disposal "Pemusnahan" (docs/modules/warehouse/item-stock/api.md → S7e delta; README BR70, AC134–AC136, AC139–AC141).
// Real Postgres. Every row has the prefix `ipm-`, so `cleanupDisposals` removes only this file's rows.

export const IPM_PREFIX = "ipm-";
export const GFG_SLUG = `${IPM_PREFIX}gfg-sby`;
export const DISPOSE_KEY = "warehouse:item-stock:fg:dispose";
export const APPROVE_KEY = "warehouse:item-stock:fg:approve-dispose";
export const READ_KEY = "warehouse:item-stock:fg:read";
// The creator of a disposal. The approver is a second user, so a test can show who approved (AC136).
export const CREATOR = { id: TEST_STAFF_ID, email: "disposal-creator@test.local" };
export const APPROVER = { id: TEST_SUPERADMIN_ID, email: "disposal-approver@test.local" };

export type DisposalFixture = { fgId: string; fgTwoId: string; rmId: string; gfgId: string };

export type DisposalBody = {
    location_slug: string;
    occurred_on: string;
    reason: string;
    notes?: string;
    lines: Array<{ item_id: string; qty: number }>;
    idempotency_key: string;
};

// Disposal documents first (lines, movements, and attachments point to them), then the item stock rows of the prefix.
export async function cleanupDisposals(): Promise<void> {
    const inWarehouse = { warehouse: { slug: { startsWith: IPM_PREFIX } } };
    await prisma.itemStockDocumentAttachment.deleteMany({ where: { disposal: inWarehouse } });
    await prisma.itemStockMovement.deleteMany({ where: { disposal_id: { not: null }, ...inWarehouse } });
    await prisma.itemStockDisposalLine.deleteMany({ where: { disposal: inWarehouse } });
    await prisma.itemStockDisposal.deleteMany({ where: inWarehouse });
    await prisma.stockDocumentSequence.deleteMany({ where: { document_type: "IPM" } });
    await cleanupOpnames(IPM_PREFIX);
    await cleanupItemStock(IPM_PREFIX);
}

// A clean start for one test: one live STANDARD Warehouse with GOOD 10 of two FG items, and REJECT 5 of the first FG item.
// The second FG item has no REJECT, so it is not an item option (AC134). One RM item is kept for the item-type refusal.
export async function newDisposalFixture(): Promise<DisposalFixture> {
    await cleanupDisposals();
    const gfgId = await newWarehouse({ slug: GFG_SLUG, name: "IPM Gudang Reject", types: ["FINISH_GOODS"] });
    const fgId = await newItem("FG", `${IPM_PREFIX}fg-a`, "IPM FG A");
    const fgTwoId = await newItem("FG", `${IPM_PREFIX}fg-b`, "IPM FG B");
    const rmId = await newItem("RM", `${IPM_PREFIX}rm-a`, "IPM RM A");
    await postStock(gfgId, [
        { itemId: fgId, itemType: "FG", delta: 10 },
        { itemId: fgTwoId, itemType: "FG", delta: 10 },
    ]);
    await postStock(gfgId, [{ itemId: fgId, itemType: "FG", condition: "REJECT", delta: 5 }]);
    return { fgId, fgTwoId, rmId, gfgId };
}

// A valid disposal body: "Pemusnahan" of 4 of the first FG item. Each test overrides one field.
export function disposalBody(fixture: DisposalFixture, over: Partial<DisposalBody> = {}): DisposalBody {
    return {
        location_slug: GFG_SLUG,
        occurred_on: "2026-12-01",
        reason: "Barang rusak",
        lines: [{ item_id: fixture.fgId, qty: 4 }],
        idempotency_key: randomUUID(),
        ...over,
    };
}

// The REJECT balance of one item at the Warehouse. A key without a row has 0 on hand and 0 reserved.
export async function rejectBalance(itemId: string, slug: string = GFG_SLUG): Promise<{ qty: number; reserved: number }> {
    const row = await prisma.itemStockBalance.findFirst({
        where: { item_id: itemId, stock_condition: "REJECT", warehouse: { slug } },
    });
    return row ? { qty: Number(row.qty), reserved: Number(row.reserved_qty) } : { qty: 0, reserved: 0 };
}

// A reservation of REJECT that is not a disposal: a transfer draft takes the same stock (AC139). It uses the ledger primitive.
export async function reserveReject(warehouseId: string, itemId: string, qty: number): Promise<void> {
    await prisma.$transaction(async (tx) => {
        await lockItemStockWarehouse(tx, warehouseId);
        await lockItemStockItems(tx, [itemId]);
        await changeItemStockReservations(tx, [{ item_id: itemId, item_type: "FG", warehouse_id: warehouseId, stock_condition: "REJECT", reserve_delta: qty }]);
    });
}

// One attachment row of a disposal. The storage is not used here: route tests cover the upload with the S3 spies.
export async function addAttachment(disposalSlug: string): Promise<void> {
    const row = await prisma.itemStockDisposal.findUniqueOrThrow({ where: { slug: disposalSlug }, select: { id: true } });
    await prisma.itemStockDocumentAttachment.create({
        data: {
            slug: `ipa-${randomUUID()}`,
            disposal_id: row.id,
            title: "Berita acara",
            file_key: `test/${randomUUID()}.pdf`,
            original_name: "berita-acara.pdf",
            mime_type: "application/pdf",
            size_bytes: 10,
            uploaded_by: CREATOR.email,
            idempotency_key: randomUUID(),
            request_hash: "0".repeat(64),
        },
    });
}

export const disposalOf = (slug: string) => prisma.itemStockDisposal.findUniqueOrThrow({ where: { slug }, include: { lines: true } });

export const disposalsOf = (slug: string) => prisma.itemStockDisposal.findMany({ where: { warehouse: { slug } } });

// The activity log rows that name one document slug. Each accepted write names its slug (BR74, AC141).
export const logRowsOf = (slug: string) => prisma.loggingActivity.count({ where: { description: { contains: slug } } });
