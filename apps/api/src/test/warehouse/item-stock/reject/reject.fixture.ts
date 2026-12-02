import { randomUUID } from "node:crypto";
import type { StockCondition } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { ensureSystemWarehouse } from "../../../fixtures/system-warehouse.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cleanupItemStock, newItem, newWarehouse, postStock } from "../stock.fixture.js";

// Fixtures of the FG reject create (docs/modules/warehouse/item-stock/api.md → Request rules, Behavior rules; README AC17,
// AC98). Real Postgres. Each test starts from a clean prefix: `cleanupRejects` removes the documents, the movements, and the
// sequence rows of the reject tests, then the item stock rows of the prefix. The system Warehouse "Dalam Perjalanan" is kept.

export const REJECT_PREFIX = "irj-";
export const REJECT_ACTOR = { id: TEST_STAFF_ID, email: "item-stock-reject@test.local" };
export const OTHER_REJECT_ACTOR = { id: TEST_SUPERADMIN_ID, email: "item-stock-reject-2@test.local" };
export const GFG_SLUG = `${REJECT_PREFIX}gfg-sby`;
export const QC_SLUG = `${REJECT_PREFIX}gudang-qc`;
export const TRASH_SLUG = `${REJECT_PREFIX}trash`;
const FG_SKU = `${REJECT_PREFIX}fg-a`;
const RM_SKU = `${REJECT_PREFIX}rm-a`;

export type RejectFixture = { fgId: string; rmId: string; gfgId: string };

export type RejectBody = {
    item_id: string;
    location_slug: string;
    occurred_on: string;
    qty: number;
    reason: string;
    notes?: string;
    idempotency_key: string;
};

// Reject documents first (movements and attachments point to them), then the item stock rows of the prefix.
export async function cleanupRejects(): Promise<void> {
    await prisma.itemStockDocumentAttachment.deleteMany({ where: { document: { item: { sku: { startsWith: REJECT_PREFIX } } } } });
    await prisma.itemStockMovement.deleteMany({ where: { condition_document_id: { not: null }, item: { sku: { startsWith: REJECT_PREFIX } } } });
    await prisma.itemStockConditionDocument.deleteMany({ where: { reversal_of_id: { not: null }, item: { sku: { startsWith: REJECT_PREFIX } } } });
    await prisma.itemStockConditionDocument.deleteMany({ where: { item: { sku: { startsWith: REJECT_PREFIX } } } });
    await prisma.stockDocumentSequence.deleteMany({ where: { document_type: { in: ["IRJ", "IRR"] } } });
    await cleanupItemStock(REJECT_PREFIX);
}

// A clean start for one test: two Warehouses that refuse a reject, one live STANDARD Warehouse with GOOD 10 of one FG item,
// and one RM item. The item and Warehouse rows are new, so no test reads a row of another test.
export async function newRejectFixture(): Promise<RejectFixture> {
    await cleanupRejects();
    const gfgId = await newWarehouse({ slug: GFG_SLUG, name: "IRJ Gudang FG", types: ["FINISH_GOODS"] });
    // A QC_INCOMING Warehouse must hold RAW_MATERIAL (warehouses_qc_incoming_type_check).
    await newWarehouse({ slug: QC_SLUG, name: "IRJ Gudang QC", types: ["RAW_MATERIAL"], stockRole: "QC_INCOMING" });
    const trashId = await newWarehouse({ slug: TRASH_SLUG, name: "IRJ Gudang Sampah", types: ["FINISH_GOODS"] });
    await prisma.warehouse.update({ where: { id: trashId }, data: { deleted_at: new Date() } });
    await ensureSystemWarehouse();
    const fgId = await newItem("FG", FG_SKU, "IRJ FG A");
    const rmId = await newItem("RM", RM_SKU, "IRJ RM A");
    await postStock(gfgId, [{ itemId: fgId, itemType: "FG", delta: 10 }]);
    return { fgId, rmId, gfgId };
}

// A valid body of AC17 with the document date of AC17 (2026-12-01). Each test overrides only the field it tests.
export function rejectBody(fixture: RejectFixture, over: Partial<RejectBody> = {}): RejectBody {
    return {
        item_id: fixture.fgId,
        location_slug: GFG_SLUG,
        occurred_on: "2026-12-01",
        qty: 4,
        reason: "Kemasan rusak",
        idempotency_key: randomUUID(),
        ...over,
    };
}

// The live balance of one key. A key without a row has no balance: 0.
export async function balanceQty(itemId: string, slug: string, condition: StockCondition = "GOOD"): Promise<number> {
    const row = await prisma.itemStockBalance.findFirst({
        where: { item_id: itemId, stock_condition: condition, warehouse: { slug } },
    });
    return row ? Number(row.qty) : 0;
}

export const documentsOf = (itemId: string) =>
    prisma.itemStockConditionDocument.findMany({ where: { item_id: itemId }, orderBy: { created_at: "asc" } });

// The movements of one document. The posting writes two rows: GOOD out and REJECT in.
export const movementsOf = (documentId: string) =>
    prisma.itemStockMovement.findMany({ where: { condition_document_id: documentId }, orderBy: { id: "asc" } });

// The next value of one monthly sequence. Null when the sequence has no row yet.
export async function sequenceNext(documentType: "IRJ" | "IRR", periodKey: string): Promise<number | null> {
    const row = await prisma.stockDocumentSequence.findUnique({
        where: { document_type_period_key: { document_type: documentType, period_key: periodKey } },
        select: { next_value: true },
    });
    return row ? row.next_value : null;
}

// The database clock before a call (N9). It uses the column expression of `created_at` (naive UTC), so Prisma reads both
// values the same way. A timestamptz read would shift by the session time zone.
export async function dbClock(): Promise<Date> {
    const [row] = await prisma.$queryRaw<Array<{ at: Date }>>`SELECT (clock_timestamp() AT TIME ZONE 'UTC') AS at`;
    return row!.at;
}
