import { Prisma } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import type { PaginatedResponse, RequestUser } from "../../../../types/index.js";
import type {
  QueryPurchaseOrderDiscrepancyDTO,
  ResponsePurchaseOrderDiscrepancyDTO,
} from "@erp/shared/purchase/discrepancy/discrepancy.schema";
import {
  derivePurchaseOrderCategory,
  purchaseOrderCategoriesForAction,
} from "../po/po.service.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { supplierCoverageCtes } from "../internal/purchase.coverage.shared.js";

type DiscrepancyRow = {
  po_item_slug: string;
  po_slug: string;
  po_number: string;
  po_date: Date;
  supplier_slug: string;
  supplier_code: string;
  supplier_name: string;
  supplier_is_fragrance: boolean;
  supplier_source: "LOCAL" | "IMPORT";
  rm_slug: string;
  rm_code_snapshot: string | null;
  rm_name_snapshot: string;
  rm_uom_snapshot: string | null;
  rm_code: string | null;
  rm_name: string;
  rm_uom: string | null;
  warehouse_slug: string | null;
  warehouse_name: string | null;
  ordered_qty: Prisma.Decimal;
  net_received_qty: Prisma.Decimal;
  missing_qty: Prisma.Decimal;
  unit_price: Prisma.Decimal;
  exchange_rate: Prisma.Decimal;
  last_receipt_date: Date;
  total: bigint | number;
};

const categorySql = (category: "FRAGRANCE" | "IMPORT" | "LOCAL") =>
  category === "FRAGRANCE"
    ? Prisma.sql`s.is_fragrance = TRUE`
    : category === "IMPORT"
      ? Prisma.sql`(s.is_fragrance = FALSE AND s.source = 'IMPORT')`
      : Prisma.sql`(s.is_fragrance = FALSE AND s.source = 'LOCAL')`;

export const listPurchaseOrderDiscrepancies = async (
  query: QueryPurchaseOrderDiscrepancyDTO,
  actor: RequestUser,
): Promise<PaginatedResponse<ResponsePurchaseOrderDiscrepancyDTO, QueryPurchaseOrderDiscrepancyDTO>> => {
  const page = Number(query.page ?? 1);
  const take = Number(query.take ?? 25);
  const { skip, take: limit } = GetPagination(page, take);
  const readable = purchaseOrderCategoriesForAction(actor, "read");
  if (readable.length === 0 || (query.category && !readable.includes(query.category))) {
    return { items: [], total: 0, page, take: limit, query };
  }
  const categories = query.category ? [query.category] : readable;
  const categoryPredicate = Prisma.join(categories.map(categorySql), " OR ");
  const filters: Prisma.Sql[] = [
    Prisma.sql`po.status <> 'DRAFT'`,
    Prisma.sql`(${categoryPredicate})`,
  ];
  if (query.search) {
    const pattern = `%${query.search}%`;
    filters.push(Prisma.sql`(
      po.po_number ILIKE ${pattern} OR s.code ILIKE ${pattern} OR s.name ILIKE ${pattern}
      OR COALESCE(i.rm_code_snapshot, rm.barcode, '') ILIKE ${pattern}
      OR i.rm_name_snapshot ILIKE ${pattern} OR rm.name ILIKE ${pattern}
    )`);
  }
  if (query.supplier_slug) filters.push(Prisma.sql`s.slug = ${query.supplier_slug}`);
  if (query.po_year !== undefined) {
    const year = Number(query.po_year);
    const month = query.po_month === undefined ? 0 : Number(query.po_month) - 1;
    const from = new Date(Date.UTC(year, month, 1));
    const to = query.po_month === undefined ? new Date(Date.UTC(year + 1, 0, 1)) : new Date(Date.UTC(year, month + 1, 1));
    filters.push(Prisma.sql`po.po_date >= ${from} AND po.po_date < ${to}`);
  }
  const where = Prisma.join(filters, " AND ");
  const sortColumn = query.sort_by === "receipt_date"
    ? Prisma.sql`last_receipt_date`
    : query.sort_by === "po_date"
      ? Prisma.sql`po_date`
      : Prisma.sql`missing_value_idr`;
  const sortOrder = query.sort_order === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

  // Receipts and count corrections are aggregated per item before the join (shared supplier coverage).
  // missing_qty here is the shortfall against supplier_received; legacy missing stays a discrepancy.
  const filteredCte = Prisma.sql`
    WITH scoped_items AS (
      SELECT i.id, i.ordered_qty, i.cancelled_qty
      FROM purchase_order_items i
      JOIN purchase_orders po ON po.id = i.po_id
      JOIN suppliers s ON s.id = po.supplier_id
      JOIN raw_materials rm ON rm.id = i.rm_id
      WHERE ${where}
    ),
    ${supplierCoverageCtes(Prisma.raw("scoped_items"))},
    receipt_dates AS (
      SELECT ri.po_item_id, MAX(r.receipt_date) AS last_receipt_date
      FROM purchase_receipt_items ri
      JOIN purchase_receipts r ON r.id = ri.receipt_id AND r.po_id = ri.po_id
      WHERE ri.po_item_id IN (SELECT id FROM scoped_items)
      GROUP BY ri.po_item_id
    ),
    aggregated AS (
      SELECT
        i.slug AS po_item_slug, po.slug AS po_slug, COALESCE(po.po_number, po.slug) AS po_number, po.po_date,
        s.slug AS supplier_slug, s.code AS supplier_code, s.name AS supplier_name,
        s.is_fragrance AS supplier_is_fragrance, s.source AS supplier_source,
        COALESCE(i.rm_id, rm.id) AS rm_id, i.rm_code_snapshot, i.rm_name_snapshot,
        i.rm_uom_snapshot, rm.slug AS rm_slug, rm.barcode AS rm_code, rm.name AS rm_name,
        u.name AS rm_uom, w.slug AS warehouse_slug, w.name AS warehouse_name,
        i.ordered_qty, i.cancelled_qty, i.unit_price, po.exchange_rate,
        sc.supplier_received_qty AS net_received_qty,
        rd.last_receipt_date
      FROM scoped_items si
      JOIN purchase_order_items i ON i.id = si.id
      JOIN purchase_orders po ON po.id = i.po_id
      JOIN suppliers s ON s.id = po.supplier_id
      JOIN raw_materials rm ON rm.id = i.rm_id
      LEFT JOIN units u ON u.id = rm.unit_id
      LEFT JOIN warehouses w ON w.id = po.destination_warehouse_id
      JOIN supplier_coverage sc ON sc.po_item_id = si.id
      LEFT JOIN receipt_dates rd ON rd.po_item_id = si.id
    ), calculated AS (
      SELECT *, GREATEST(ordered_qty - cancelled_qty - net_received_qty, 0) AS missing_qty
      FROM aggregated
    ), filtered AS (
      SELECT *, COUNT(*) OVER() AS total
      FROM calculated
      WHERE missing_qty > 0 AND last_receipt_date IS NOT NULL
    )`;

  const rows = await prisma.$queryRaw<DiscrepancyRow[]>(Prisma.sql`
    ${filteredCte}
    SELECT *, (missing_qty * unit_price * exchange_rate) AS missing_value_idr
    FROM filtered
    ORDER BY ${sortColumn} ${sortOrder}, po_item_slug ASC
    LIMIT ${limit} OFFSET ${skip}
  `);

  const total = rows.at(0)
    ? Number(rows[0]!.total)
    : Number((await prisma.$queryRaw<Array<{ total_count: bigint }>>(Prisma.sql`
      ${filteredCte}
      SELECT COUNT(*)::bigint AS total_count FROM filtered
    `)).at(0)?.total_count ?? 0);
  const items = rows.map((row) => ({
    po_item_slug: row.po_item_slug,
    po_slug: row.po_slug,
    po_number: row.po_number,
    po_date: row.po_date,
    category: derivePurchaseOrderCategory({ is_fragrance: row.supplier_is_fragrance, source: row.supplier_source }),
    supplier: { slug: row.supplier_slug, code: row.supplier_code, name: row.supplier_name },
    rm: { slug: row.rm_slug, code: row.rm_code ?? row.rm_code_snapshot, name: row.rm_name_snapshot || row.rm_name, uom: row.rm_uom_snapshot ?? row.rm_uom },
    destination_warehouse: row.warehouse_slug && row.warehouse_name
      ? { slug: row.warehouse_slug, name: row.warehouse_name }
      : null,
    ordered_qty: Number(row.ordered_qty),
    net_received_qty: Number(row.net_received_qty),
    missing_qty: Number(row.missing_qty),
    missing_value_idr: Number(new Prisma.Decimal(row.missing_qty).mul(row.unit_price).mul(row.exchange_rate).toDecimalPlaces(2)),
    last_receipt_date: row.last_receipt_date,
  }));
  return { items, total, page, take: limit, query };
};
