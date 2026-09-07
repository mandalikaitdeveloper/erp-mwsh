import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { ForbiddenError } from "../../../../../lib/errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse, RequestUser } from "../../../../../types/index.js";
import {
    ResponsePurchaseOrderOpenLineSchema,
    type QueryPurchaseOrderOpenLinesDTO,
    type ResponsePurchaseOrderOpenLineDTO,
} from "./open-lines.schema.js";
import { PURCHASE_ORDER_PERMISSIONS } from "../po.service.js";

type OpenLineRow = {
    po_slug: string;
    po_number: string | null;
    po_date: Date;
    estimated_arrival_date: Date | null;
    status: "ORDERED" | "PARTIALLY_RECEIVED";
    supplier_slug: string;
    supplier_name: string;
    rm_slug: string;
    rm_code: string | null;
    rm_name: string;
    ordered_qty: Prisma.Decimal;
    net_received_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    uom: string | null;
};

type CountRow = { total: bigint };

const toNumber = (value: Prisma.Decimal): number => Number(value.toFixed());

// Raw-SQL searches must not let user `%`/`_` act as wildcards (see the same
// helper in inventory issuance services).
const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (c) => `\\${c}`);

const categoryPredicate = (
    category: QueryPurchaseOrderOpenLinesDTO["category"],
): Prisma.Sql =>
    category === "FRAGRANCE"
        ? Prisma.sql`supplier.is_fragrance = TRUE`
        : category === "IMPORT"
          ? Prisma.sql`supplier.is_fragrance = FALSE AND supplier.source = 'IMPORT'`
          : Prisma.sql`supplier.is_fragrance = FALSE AND supplier.source = 'LOCAL'`;

const eligibleLinesCte = (query: QueryPurchaseOrderOpenLinesDTO): Prisma.Sql => {
    const search = query.search ? `%${escapeLike(query.search)}%` : null;
    const supplierSlug = query.supplier_slug ?? null;
    const poMonth = query.po_month ?? null;
    const poYear = query.po_year ?? null;
    // Resolve matches before materializing items/receipts. Keep the optional
    // search outside SQL OR so PostgreSQL can plan an indexed semijoin.
    const searchPredicate = search === null ? Prisma.empty : Prisma.sql`
        AND poi.id IN (
            SELECT matched_item.id
            FROM raw_materials matched_rm
            JOIN purchase_order_items matched_item ON matched_item.rm_id = matched_rm.id
            WHERE matched_rm.name ILIKE ${search} ESCAPE '\\'
               OR matched_rm.barcode ILIKE ${search} ESCAPE '\\'
            UNION
            SELECT matched_item.id
            FROM purchase_orders matched_po
            JOIN purchase_order_items matched_item ON matched_item.po_id = matched_po.id
            WHERE matched_po.po_number ILIKE ${search} ESCAPE '\\'
        )
    `;
    return Prisma.sql`
        WITH scoped_items AS (
            SELECT poi.id, poi.po_id, poi.rm_id, poi.ordered_qty, poi.cancelled_qty, poi.rm_uom_snapshot
            FROM purchase_order_items poi
            JOIN purchase_orders po ON po.id = poi.po_id
            JOIN suppliers supplier ON supplier.id = po.supplier_id
            WHERE po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')
              AND ${categoryPredicate(query.category)}
              AND (${supplierSlug}::text IS NULL OR supplier.slug = ${supplierSlug})
              AND (${poMonth}::int IS NULL OR EXTRACT(MONTH FROM po.po_date) = ${poMonth})
              AND (${poYear}::int IS NULL OR EXTRACT(YEAR FROM po.po_date) = ${poYear})
              ${searchPredicate}
        ),
        receipt_totals AS (
            SELECT
                pri.po_item_id,
                COALESCE(SUM(
                    CASE
                        WHEN pri.type = 'RECEIPT' THEN pri.qty
                        WHEN pri.type = 'REVERSAL' THEN -pri.qty
                        ELSE 0
                    END
                ), 0) AS net_received_qty,
                COALESCE(SUM(
                    CASE
                        WHEN pri.type = 'RECEIPT' THEN pri.missing_qty
                        WHEN pri.type = 'REVERSAL' THEN -pri.missing_qty
                        ELSE 0
                    END
                ), 0) AS net_missing_qty
            FROM purchase_receipt_items pri
            JOIN scoped_items si ON si.id = pri.po_item_id
            GROUP BY pri.po_item_id
        ),
        eligible_lines AS (
            SELECT
                si.id AS line_id,
                po.slug AS po_slug,
                po.po_number,
                po.po_date,
                po.status,
                supplier.slug AS supplier_slug,
                supplier.name AS supplier_name,
                rm.slug AS rm_slug,
                rm.barcode AS rm_code,
                rm.name AS rm_name,
                si.ordered_qty,
                COALESCE(rt.net_received_qty, 0) AS net_received_qty,
                GREATEST(
                    si.ordered_qty - si.cancelled_qty - COALESCE(rt.net_received_qty, 0)
                    - COALESCE(rt.net_missing_qty, 0),
                    0
                ) AS open_qty,
                si.rm_uom_snapshot AS uom,
                (po.po_date + sm.lead_time) AS estimated_arrival_date
            FROM scoped_items si
            JOIN purchase_orders po ON po.id = si.po_id
            JOIN suppliers supplier ON supplier.id = po.supplier_id
            JOIN raw_materials rm ON rm.id = si.rm_id AND rm.deleted_at IS NULL
            LEFT JOIN supplier_materials sm
                   ON sm.supplier_id = po.supplier_id
                  AND sm.raw_material_id = si.rm_id
            LEFT JOIN receipt_totals rt ON rt.po_item_id = si.id
            WHERE GREATEST(
                    si.ordered_qty - si.cancelled_qty - COALESCE(rt.net_received_qty, 0)
                    - COALESCE(rt.net_missing_qty, 0),
                    0
                ) > 0
        )
    `;
};

const mapRow = (row: OpenLineRow): ResponsePurchaseOrderOpenLineDTO => {
    if (row.po_number === null) {
        throw new Error("Invariant violation: PO aktif tanpa nomor PO");
    }
    return ResponsePurchaseOrderOpenLineSchema.parse({
        po_slug: row.po_slug,
        po_number: row.po_number,
        po_date: row.po_date,
        estimated_arrival_date: row.estimated_arrival_date,
        status: row.status,
        supplier: { slug: row.supplier_slug, name: row.supplier_name },
        rm: { slug: row.rm_slug, code: row.rm_code, name: row.rm_name },
        uom: row.uom,
        ordered_qty: toNumber(row.ordered_qty),
        net_received_qty: toNumber(row.net_received_qty),
        open_qty: toNumber(row.open_qty),
    });
};

export const listOpenLines = async (
    query: QueryPurchaseOrderOpenLinesDTO,
    actor: RequestUser,
): Promise<PaginatedResponse<ResponsePurchaseOrderOpenLineDTO, QueryPurchaseOrderOpenLinesDTO>> => {
    const permission = PURCHASE_ORDER_PERMISSIONS[query.category].read;
    if (!actor.is_system && !actor.perms.includes(permission)) {
        throw new ForbiddenError(`Permission required: ${permission}`);
    }

    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 25));
    const cte = eligibleLinesCte(query);
    const sortColumn = query.sort_by === "po_number" ? Prisma.sql`po_number` : Prisma.sql`po_date`;
    const sortDirection = query.sort_order === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const [rows, counts] = await Promise.all([
        prisma.$queryRaw<OpenLineRow[]>(Prisma.sql`
            ${cte}
            SELECT po_slug, po_number, po_date, estimated_arrival_date, status, supplier_slug, supplier_name,
                   rm_slug, rm_code, rm_name, ordered_qty, net_received_qty, open_qty, uom
            FROM eligible_lines
            ORDER BY ${sortColumn} ${sortDirection}, line_id ASC
            LIMIT ${take} OFFSET ${skip}
        `),
        prisma.$queryRaw<CountRow[]>(Prisma.sql`
            ${cte}
            SELECT COUNT(*) AS total FROM eligible_lines
        `),
    ]);

    return {
        items: rows.map(mapRow),
        total: Number(counts[0]?.total ?? 0n),
        page,
        take,
        query,
    };
};
