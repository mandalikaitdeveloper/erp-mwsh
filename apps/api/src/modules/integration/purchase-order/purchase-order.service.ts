import { Prisma } from "@prisma/client";
import { purchaseOrderCategoriesOfScopes } from "@erp/shared/integration/scope";
import prisma from "../../../config/prisma.js";
import { NotFoundError } from "../../../lib/errors.js";
import { nextPage } from "../../../lib/integration-catalog.js";
// Read-only reuse of Purchase helpers; their owner is modules/application/purchase. One category rule
// and one open-quantity rule for the ERP PO detail and this projection (module README → SOP A02, BR3, BR7).
import { derivePurchaseOrderCategory, supplierCategoryWhere, toNumber } from "../../application/purchase/internal/purchase-order.shared.js";
import { supplierCoverageCtes } from "../../application/purchase/internal/purchase.coverage.shared.js";
import { deriveSupplierCoverage } from "../../application/purchase/internal/purchase.coverage.utils.js";
import {
    INTEGRATION_PURCHASE_ORDER_OPEN_STATUSES, INTEGRATION_PURCHASE_ORDER_STATUSES,
    type IntegrationCatalogPage, type QueryIntegrationPurchaseOrderDTO, type ResponseIntegrationPurchaseOrderDTO,
} from "./purchase-order.schema.js";

const PO_SELECT = {
    id: true, slug: true, po_number: true, status: true, version: true, po_date: true, expected_delivery_date: true, ordered_at: true, updated_at: true,
    supplier: { select: { code: true, name: true, source: true, is_fragrance: true } },
    destination_warehouse: { select: { slug: true, name: true } },
    items: {
        select: {
            id: true, slug: true, ordered_qty: true, cancelled_qty: true, expected_delivery_date: true,
            rm_code_snapshot: true, rm_name_snapshot: true, rm_uom_snapshot: true,
            rm: { select: { slug: true, barcode: true, unit: { select: { name: true } }, raw_mat_category: { select: { name: true } } } },
        },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
    },
} satisfies Prisma.PurchaseOrderSelect;
type PurchaseOrderRow = Prisma.PurchaseOrderGetPayload<{ select: typeof PO_SELECT }>;
type NumberedStatus = (typeof INTEGRATION_PURCHASE_ORDER_STATUSES)[number];
type NumberedPurchaseOrderRow = PurchaseOrderRow & { po_number: string; status: NumberedStatus };

type CoverageRow = { po_item_id: string; net_receipt_qty: Prisma.Decimal; net_missing_qty: Prisma.Decimal; net_correction_qty: Prisma.Decimal };

const NUMBERED_STATUSES: readonly string[] = INTEGRATION_PURCHASE_ORDER_STATUSES;
// Both queries filter on a number and a numbered status; the guard only narrows the row type.
const isNumbered = (row: PurchaseOrderRow): row is NumberedPurchaseOrderRow =>
    row.po_number !== null && NUMBERED_STATUSES.includes(row.status);

const COVERAGE_ITEMS = Prisma.raw("integration_po_items");

// One set-based coverage read for every line of a page: receipts, reversals, count corrections, and legacy missing (BR7).
async function loadCoverage(itemIds: readonly string[]): Promise<Map<string, CoverageRow>> {
    if (itemIds.length === 0) return new Map();
    const rows = await prisma.$queryRaw<CoverageRow[]>(Prisma.sql`
        WITH integration_po_items AS (
            SELECT poi.id, poi.ordered_qty, poi.cancelled_qty
            FROM purchase_order_items poi
            WHERE poi.id IN (${Prisma.join([...itemIds])})
        ),
        ${supplierCoverageCtes(COVERAGE_ITEMS)}
        SELECT sc.po_item_id, sc.net_receipt_qty, sc.net_missing_qty, sc.net_correction_qty
        FROM supplier_coverage sc
    `);
    return new Map(rows.map((row) => [row.po_item_id, row]));
}

const ZERO = new Prisma.Decimal(0);

const toDTO = (row: NumberedPurchaseOrderRow, coverage: ReadonlyMap<string, CoverageRow>): ResponseIntegrationPurchaseOrderDTO => ({
    slug: row.slug,
    po_number: row.po_number,
    status: row.status,
    category: derivePurchaseOrderCategory(row.supplier),
    version: row.version,
    po_date: row.po_date,
    expected_delivery_date: row.expected_delivery_date,
    ordered_at: row.ordered_at,
    updated_at: row.updated_at,
    supplier: { code: row.supplier.code, name: row.supplier.name, source: row.supplier.source },
    destination_warehouse: row.destination_warehouse ? { slug: row.destination_warehouse.slug, name: row.destination_warehouse.name } : null,
    items: row.items.map((item) => {
        const line = coverage.get(item.id);
        // Same rule and same fields as the ERP PO detail (purchase/po/po.service.ts → detail).
        const quantities = deriveSupplierCoverage({
            ordered: item.ordered_qty,
            cancelled: item.cancelled_qty,
            netReceipts: line?.net_receipt_qty ?? ZERO,
            netCorrections: line?.net_correction_qty ?? ZERO,
            legacyMissing: line?.net_missing_qty ?? ZERO,
        });
        return {
            slug: item.slug,
            rm: {
                slug: item.rm.slug,
                code: item.rm_code_snapshot ?? item.rm.barcode,
                name: item.rm_name_snapshot,
                uom: item.rm_uom_snapshot ?? item.rm.unit?.name ?? null,
                category: item.rm.raw_mat_category?.name ?? null,
            },
            ordered_qty: toNumber(item.ordered_qty),
            cancelled_qty: toNumber(item.cancelled_qty),
            received_qty: toNumber(quantities.supplierReceived),
            missing_qty: toNumber(quantities.legacySettledMissing),
            open_qty: toNumber(quantities.open),
            expected_delivery_date: item.expected_delivery_date,
        };
    }),
});

/** Open numbered POs of the client's categories, keyset by slug (BR4). */
export const list = async (
    query: QueryIntegrationPurchaseOrderDTO,
    scopes: readonly string[],
): Promise<IntegrationCatalogPage<ResponseIntegrationPurchaseOrderDTO>> => {
    // Read before the query, like the catalog pages.
    const serverTime = new Date();
    const rows = await prisma.purchaseOrder.findMany({
        where: {
            status: { in: [...INTEGRATION_PURCHASE_ORDER_OPEN_STATUSES] },
            po_number: { not: null },
            supplier: supplierCategoryWhere(purchaseOrderCategoriesOfScopes(scopes)),
            ...(query.cursor ? { slug: { gt: query.cursor.slug } } : {}),
        },
        orderBy: { slug: "asc" },
        take: query.take + 1,
        select: PO_SELECT,
    });
    const numbered = rows.filter(isNumbered);
    const coverage = await loadCoverage(numbered.slice(0, query.take).flatMap((row) => row.items.map((item) => item.id)));
    return nextPage(numbered, query.take, (row) => toDTO(row, coverage), "full", serverTime);
};

/** One numbered PO of the client's categories. An unknown number and another category get the same 404 (BR5, S05). */
export const detail = async (poNumber: string, scopes: readonly string[]): Promise<ResponseIntegrationPurchaseOrderDTO> => {
    const row = await prisma.purchaseOrder.findFirst({
        where: {
            status: { in: [...INTEGRATION_PURCHASE_ORDER_STATUSES] },
            supplier: supplierCategoryWhere(purchaseOrderCategoriesOfScopes(scopes)),
            // BR11 (AC23): a client that still holds a replaced number keeps working; the answer carries
            // the current number. A retired number of another category fails the same category filter.
            OR: [{ po_number: poNumber }, { numbers: { some: { po_number: poNumber } } }],
        },
        select: PO_SELECT,
    });
    if (!row || !isNumbered(row)) throw new NotFoundError("Purchase order tidak ditemukan");
    return toDTO(row, await loadCoverage(row.items.map((item) => item.id)));
};
