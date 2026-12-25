import { Prisma, type ItemType, type PurchaseOrderStatus } from "@prisma/client";
import type { RecommendationBlockingPoDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { loadSupplierCoverageForItems } from "../../../../lib/purchase-coverage/coverage.js";
import { changeRowUnitIdentityOf } from "../internal/sign-off/recommendation-unit-identity.shared.js";
import type { SignOffUnit } from "../internal/sign-off/sign-off-content.shared.js";
import { chunked } from "./recommendation.read.shared.js";

/**
 * The steps of the revise that need the PO side (recommendation-approval flow.md → Lock order, row Revise; → Revise and the
 * open quantity check). The service runs them in this order, after the unit lock (2): `lockLinkedPurchaseOrders` takes the
 * supplier rows (3) and then the PO rows (4), both `FOR SHARE` in ascending id; `loadBlockingPos` reads the open quantity after
 * those locks; the WO rows (7) come from `lockWorkOrderRows` of the bulk helpers.
 */

type LinkedLine = { po_id: string; po_item_id: string; supplier_id: number };

/** The PO lines that hold an allocation of a WO of the unit, with the PO and the supplier of each. One read, no lock. */
export const findLinkedLines = async (tx: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<LinkedLine[]> => {
    const rows: LinkedLine[] = [];
    for (const part of chunked([...workOrderIds])) {
        rows.push(...await tx.$queryRaw<LinkedLine[]>(Prisma.sql`
            SELECT DISTINCT poi.po_id, poi.id AS po_item_id, po.supplier_id
            FROM "po_work_order_allocations" a
            JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
            JOIN "purchase_orders" po ON po.id = poi.po_id
            WHERE a.work_order_id = ANY(${part}::int[])`));
    }
    return rows;
};

/**
 * Locks 3 and 4: the supplier rows of the linked POs `FOR SHARE` in ascending id, in their own statement, then the PO rows
 * `FOR SHARE` in ascending id. A writer that holds the PO row and asks for the supplier row would deadlock with this order, so
 * every PO writer takes the supplier row first (T32). Receipts and cancels take the PO row `FOR UPDATE`, so they wait for the read.
 */
export const lockLinkedPurchaseOrders = async (tx: Prisma.TransactionClient, lines: readonly LinkedLine[]): Promise<void> => {
    const supplierIds = [...new Set(lines.map((line) => line.supplier_id))].sort((left, right) => left - right);
    const poIds = [...new Set(lines.map((line) => line.po_id))].sort();
    if (supplierIds.length > 0) {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "suppliers" WHERE id = ANY(${supplierIds}::int[]) ORDER BY id FOR SHARE`);
    }
    for (const part of chunked(poIds)) {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "purchase_orders" WHERE id = ANY(${part}::text[]) ORDER BY id FOR SHARE`);
    }
};

type PoHeaderRow = { id: string; slug: string; po_number: string | null; status: PurchaseOrderStatus; supplier_name: string };
type LineFactRow = { id: string; item_sku: string | null; unit_name: string | null };

const wireQuantity = (value: Prisma.Decimal): number => Number(value.toFixed(2)) + 0;

/**
 * The PO lines that block a revise (BR15): a line of a PO that is not CANCELLED and has open quantity. The refusal lists each
 * PO line with its own `open_qty` in the unit of that line (flow.md → Revise and the open quantity check; C3-R1-F4). Two
 * lines of one PO in different units (10 kg and 3 PCS) are two entries, never a sum of 13. It reads after the PO locks, so a
 * receipt or a cancel that committed while the revise waited counts. Sorted by PO slug, then by line id.
 */
export const loadBlockingPos = async (tx: Prisma.TransactionClient, lines: readonly LinkedLine[]): Promise<RecommendationBlockingPoDTO[]> => {
    if (lines.length === 0) return [];
    const coverage = await loadSupplierCoverageForItems(tx, [...new Set(lines.map((line) => line.po_item_id))]);
    const openLines = coverage.filter((row) => row.open_qty.greaterThan(0));
    if (openLines.length === 0) return [];
    const headers = await tx.$queryRaw<PoHeaderRow[]>(Prisma.sql`
        SELECT po.id, po.slug, po.po_number, po.status, supplier.name AS supplier_name
        FROM "purchase_orders" po JOIN "suppliers" supplier ON supplier.id = po.supplier_id
        WHERE po.id = ANY(${[...new Set(openLines.map((row) => row.po_id))]}::text[]) AND po.status <> 'CANCELLED'`);
    const headerById = new Map(headers.map((header) => [header.id, header]));
    // D2, R2-F1: the SKU and the unit of each open line come from the line snapshots, like the PO detail; the master values
    // answer only when a snapshot is empty. A field is null only when its snapshot is empty and the master value is missing.
    const lineFacts = await tx.$queryRaw<LineFactRow[]>(Prisma.sql`
        SELECT poi.id, COALESCE(NULLIF(poi.rm_code_snapshot, ''), item.sku) AS item_sku, COALESCE(NULLIF(poi.rm_uom_snapshot, ''), unit.name) AS unit_name
        FROM "purchase_order_items" poi
        LEFT JOIN "items" item ON item.id = poi.item_id
        LEFT JOIN "units" unit ON unit.id = poi.unit_id
        WHERE poi.id = ANY(${openLines.map((row) => row.po_item_id)}::text[])`);
    const factsById = new Map(lineFacts.map((fact) => [fact.id, fact]));
    return openLines
        .flatMap((row) => { const header = headerById.get(row.po_id); return header ? [{ header, line: row }] : []; })
        .sort((left, right) => left.header.slug.localeCompare(right.header.slug) || left.line.po_item_id.localeCompare(right.line.po_item_id))
        .map(({ header, line }) => ({
            po_slug: header.slug,
            po_number: header.po_number,
            supplier_name: header.supplier_name,
            status: header.status,
            open_qty: wireQuantity(line.open_qty),
            item_sku: factsById.get(line.po_item_id)?.item_sku ?? null,
            unit_name: factsById.get(line.po_item_id)?.unit_name ?? null,
        }));
};

type LockedOrderRow = { id: number; item_id: string; item_type: ItemType; month: number; year: number; quantity: Prisma.Decimal; status: "DRAFT" | "APPROVED"; version: number };

/**
 * Sets the APPROVED WOs of the unit back to DRAFT and writes one `RESET` change row for each WO it changed (BR16, R37). A DRAFT WO
 * gets no row. The approval columns and the rate snapshot go to null, as the quantity demotion does (PN4). The allocations stay.
 * The caller holds the WO rows (7). Returns the count of the WOs it changed.
 */
export const resetApprovedWorkOrders = async (
    tx: Prisma.TransactionClient,
    unit: SignOffUnit,
    workOrderIds: readonly number[],
    actorEmail: string,
): Promise<number> => {
    if (workOrderIds.length === 0) return 0;
    const approved = (await tx.$queryRaw<LockedOrderRow[]>(Prisma.sql`
        SELECT id, item_id, item_type, month, year, quantity, status, version FROM "rm_work_orders"
        WHERE id = ANY(${[...workOrderIds]}::int[]) AND status = 'APPROVED' ORDER BY id`));
    if (approved.length === 0) return 0;
    const updated = await tx.rMWorkOrder.updateManyAndReturn({
        where: { id: { in: approved.map((order) => order.id) }, status: "APPROVED" },
        data: {
            status: "DRAFT", approved_by: null, approved_at: null, approved_by_name: null, approved_signature_id: null,
            exchange_rate_history_id: null, version: { increment: 1 }, updated_by: actorEmail,
        },
        select: { id: true, version: true },
    });
    const versionById = new Map(updated.map((order) => [order.id, order.version]));
    const identity = changeRowUnitIdentityOf(unit);
    await tx.rMWorkOrderChange.createMany({
        data: approved.map((order) => ({
            item_id: order.item_id, item_type: order.item_type, month: order.month, year: order.year, work_order_id: order.id, ...identity,
            type: "RESET" as const,
            before: { quantity: order.quantity.toNumber(), status: order.status, version: order.version },
            after: { quantity: order.quantity.toNumber(), status: "DRAFT", version: versionById.get(order.id) as number },
            created_by: actorEmail,
        })),
    });
    return updated.length;
};
