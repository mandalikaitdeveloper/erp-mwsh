import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { ensureQcWarehouse } from "../../../fixtures/qc-warehouse.js";
import { cleanupOpnames } from "../../stock-opname/fixtures.js";
import { cleanupItemStock, newItem, newWarehouse, postStock } from "../stock.fixture.js";

// Fixtures of the RM disposal at the QC Warehouse Q (S4-2c T11: README BR47, AC61; api.md → RM disposal contract).
// Real Postgres. Q is the one QC_INCOMING Warehouse (BR35); its rows are removed by role, the other rows by the prefix.

export const RM_PREFIX = "irm-";
export const RM_DISPOSE_KEY = "warehouse:item-stock:rm:dispose";
export const RM_APPROVE_KEY = "warehouse:item-stock:rm:approve-dispose";
export const RM_READ_KEY = "warehouse:item-stock:rm:read";
export const RM_BASE = "/api/app/warehouse/stock/rm/disposal";

export type RmDisposalFixture = {
    qcId: string;
    qcSlug: string;
    shrId: string;
    kaId: string;
    fgId: string;
    standardId: string;
    standardSlug: string;
};

export type RmDisposalBody = {
    location_slug: string;
    occurred_on: string;
    reason: string;
    notes?: string;
    lines: Array<{ item_id: string; qty: number }>;
    idempotency_key: string;
};

// Disposal documents first (lines, movements, and attachments point to them), then the item stock rows of the prefix.
export async function cleanupRmDisposals(): Promise<void> {
    const atQc = { warehouse: { OR: [{ stock_role: "QC_INCOMING" as const }, { slug: { startsWith: RM_PREFIX } }] } };
    await prisma.itemStockDocumentAttachment.deleteMany({ where: { disposal: atQc } });
    await prisma.itemStockMovement.deleteMany({ where: { disposal_id: { not: null }, ...atQc } });
    await prisma.itemStockDisposalLine.deleteMany({ where: { disposal: atQc } });
    await prisma.itemStockDisposal.deleteMany({ where: atQc });
    await prisma.stockDocumentSequence.deleteMany({ where: { document_type: "IPM" } });
    await cleanupOpnames(RM_PREFIX);
    await cleanupItemStock(RM_PREFIX);
}

// A clean start: Q holds REJECT 100 of `SHR-10` and REJECT 2.5 of `KA-0.6MM` (AC61), GOOD 3 of `SHR-10`, and an FG item with
// REJECT 4. A STANDARD Warehouse W1 holds REJECT 7 of `SHR-10`, so the refusal of an RM disposal there reads real stock.
export async function newRmDisposalFixture(): Promise<RmDisposalFixture> {
    await cleanupRmDisposals();
    const qc = await ensureQcWarehouse();
    await prisma.warehouse.update({ where: { id: qc.id }, data: { deleted_at: null, stock_role: "QC_INCOMING" } });
    const standardSlug = `${RM_PREFIX}w1`;
    const standardId = await newWarehouse({ slug: standardSlug, name: "IRM W1", types: ["RAW_MATERIAL"] });
    const shrId = await newItem("RM", `${RM_PREFIX}shr-10`, "IRM SHR-10");
    const kaId = await newItem("RM", `${RM_PREFIX}ka-0.6mm`, "IRM KA-0.6MM");
    const fgId = await newItem("FG", `${RM_PREFIX}fg`, "IRM FG");
    await postStock(qc.id, [{ itemId: shrId, itemType: "RM", delta: 3 }]);
    await postStock(qc.id, [
        { itemId: shrId, itemType: "RM", condition: "REJECT", delta: 100 },
        { itemId: kaId, itemType: "RM", condition: "REJECT", delta: 2.5 },
        { itemId: fgId, itemType: "FG", condition: "REJECT", delta: 4 },
    ]);
    await postStock(standardId, [{ itemId: shrId, itemType: "RM", condition: "REJECT", delta: 7 }]);
    return { qcId: qc.id, qcSlug: qc.slug, shrId, kaId, fgId, standardId, standardSlug };
}

// A valid RM disposal body: "Pemusnahan" of 100 of `SHR-10` at Q. Each test overrides one field.
export function rmDisposalBody(fixture: RmDisposalFixture, over: Partial<RmDisposalBody> = {}): RmDisposalBody {
    return {
        location_slug: fixture.qcSlug,
        occurred_on: "2026-12-01",
        reason: "Barang reject QC",
        lines: [{ item_id: fixture.shrId, qty: 100 }],
        idempotency_key: randomUUID(),
        ...over,
    };
}

// The REJECT balance of one item at one Warehouse. A key without a row has 0 on hand and 0 reserved.
export async function rejectAt(itemId: string, warehouseId: string): Promise<{ qty: number; reserved: number }> {
    const row = await prisma.itemStockBalance.findFirst({ where: { item_id: itemId, stock_condition: "REJECT", warehouse_id: warehouseId } });
    return row ? { qty: Number(row.qty), reserved: Number(row.reserved_qty) } : { qty: 0, reserved: 0 };
}
