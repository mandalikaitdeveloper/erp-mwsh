import { findHistoryHeader, parseHistoryContext } from "../history/history.read.shared.js";
import { exportCsv as exportHistoryCsv } from "../history/history.service.js";
import { guardHistoryPeriods } from "../history/history.transaction.shared.js";
import { finalizeHistory } from "../history/history.capture.shared.js";
import type { RequestForecastHistoryDTO } from "@erp/shared/forecast/history/history.schema";
import prisma from "../../../../config/prisma.js";
import { withRmPlanningSnapshot } from "./internal/rm-planning.snapshot.shared.js";
import { Prisma } from "@prisma/client";
import type {
    RequestForecastRmDTO,
    QueryForecastRmDTO,
    ResponseForecastRmDTO,
    ResponseForecastRmRunDTO,
    ResponseForecastRmResetDTO,
    ResponseForecastRmCountDTO,
    ResponseForecastRmMutationDTO,
    ResponseForecastRmWorkOrderDTO,
    ForecastRmWorkOrderQueryDTO,
    ResponseForecastRmWorkOrderListItemDTO,
    QueryForecastRmOpenPoDTO,
    ResponseForecastRmOpenPoDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { PaginatedResponse } from "../../../../types/index.js";
import { runRmForecast } from "./internal/rm-forecast.run.shared.js";
import {
    getForecastRm,
    getForecastRmDetail,
    getForecastRmOpenPo,
} from "./internal/rm-forecast.read.shared.js";
import {
    updateManualRmForecast,
    updateSafetyRatioRm,
    upsertTotalNeedHorizonRm,
    upsertSafetyPercentageRm,
} from "./internal/rm-forecast.mutation.shared.js";
import {
    deleteForecastRmByPeriod,
    resetForecastRmByRm,
    bulkResetForecastRm,
} from "./internal/rm-forecast.reset.shared.js";
import {
    resetPlanningOverride as resetPlanningOverrideShared,
    savePlanningOverride as savePlanningOverrideShared,
    setPlanningHorizon as setPlanningHorizonShared,
    setPlanningVisibility as setPlanningVisibilityShared,
} from "./internal/rm-planning.mutation.shared.js";
import type { RequestRmPlanningDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { RmPlanningColumnDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import {
    buildRmPlanningTableCsv,
    DEFAULT_RM_PLANNING_COLUMNS,
    getRmPlanningReport,
} from "./internal/rm-planning.report.shared.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaNotFoundError } from "../../../../lib/prisma-errors.js";

const DEFAULT_FORECAST_HORIZON = 4;
const EXPORT_MAX_ROWS = 50_000;
const EXPORT_PAGE_SIZE = 500;

const csvEscape = (value: unknown): string => {
    const text = value == null ? "" : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const toCsv = (headers: string[], rows: Record<string, unknown>[]): Buffer => {
    const lines = [headers.map(csvEscape).join(",")];
    for (const row of rows) lines.push(headers.map((header) => csvEscape(row[header])).join(","));
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};

export const run = async (
    body: Pick<RequestForecastRmDTO, "rm_slug" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>,
    actorEmail: string,
): Promise<ResponseForecastRmRunDTO> => runRmForecast(prisma, body, actorEmail);

export const get = async (
    query: QueryForecastRmDTO,
): Promise<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>> =>
    withRmPlanningSnapshot(prisma, (db) => getForecastRm(db, query));

export const exportCsv = async (query: QueryForecastRmDTO): Promise<Buffer> => {
    const current = new Date();
    const archived = await findHistoryHeader(prisma, "RM", query.start_year ?? current.getUTCFullYear(), query.start_month ?? current.getUTCMonth() + 1);
    if (archived) {
        const context = parseHistoryContext(archived);
        if (context.state !== "COMPLETE") throw new ConflictError("Snapshot lengkap untuk periode ini tidak tersedia", "FORECAST_HISTORY_INCOMPLETE");
        return exportHistoryCsv(archived.id, {
            search: query.search, group: query.group, visibility: query.visibility,
            sortBy: query.sortBy, sortOrder: query.sortOrder, export_columns: query.export_columns,
        }, query.selected_rm_slugs?.split(","));
    }
    // Explicit table mode: honor filters, selection and exported columns. The
    // legacy request (no export_mode) keeps its original row-per-month shape.
    if (query.export_mode === "table") {
        const columns = query.export_columns
            ? (query.export_columns.split(",") as RmPlanningColumnDTO[])
            : DEFAULT_RM_PLANNING_COLUMNS;
        const reportRows = await withRmPlanningSnapshot(prisma, (db) => getRmPlanningReport(db, query), 120_000);
        return buildRmPlanningTableCsv(reportRows, columns, query);
    }
    const horizon = query.horizon ?? DEFAULT_FORECAST_HORIZON;
    const rows = await withRmPlanningSnapshot(prisma, async (db) => {
        const items: ResponseForecastRmDTO[] = [];
        let page = 1;
        let total = 0;
        do {
            const result = await getForecastRm(db, { ...query, page, take: EXPORT_PAGE_SIZE });
            total = result.total;
            if (total * horizon > EXPORT_MAX_ROWS) {
                throw new BadRequestError("Export melebihi batas 50.000 baris");
            }
            items.push(...result.items);
            page += 1;
            if (result.items.length === 0) break;
        } while (items.length < total);
        return items;
    }, 120_000);
    const headers = ["RM_SLUG", "RM_CODE", "RM_NAME", "MONTH", "YEAR", "BASE_FORECAST", "FINAL_FORECAST", "STATUS", "NEED_BUY", "NEED_PURCHASE", "CURRENT_STOCK", "OPEN_PO_QUANTITY", "RECOMMENDATION_QUANTITY"];
    return toCsv(headers, rows.flatMap((row) => {
        const needPurchase = row.monthly_data[0]
            ? (row.monthly_data[0].final_forecast ?? row.monthly_data[0].base_forecast) - row.current_stock
            : row.recommendation_quantity;
        return row.monthly_data.map((month) => ({
            RM_SLUG: row.rm_slug, RM_CODE: row.rm_code, RM_NAME: row.rm_name,
            MONTH: month.month, YEAR: month.year, BASE_FORECAST: month.base_forecast,
            FINAL_FORECAST: month.final_forecast, STATUS: month.status, NEED_BUY: month.need_buy, NEED_PURCHASE: needPurchase,
            CURRENT_STOCK: row.current_stock, OPEN_PO_QUANTITY: row.open_po_quantity,
            RECOMMENDATION_QUANTITY: row.recommendation_quantity,
        }));
    }));
};

export const detail = async (
    rm_slug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastRmDTO> =>
    withRmPlanningSnapshot(prisma, (db) => getForecastRmDetail(db, rm_slug, month, year, horizon));

export const planningReport = async (
    query: QueryForecastRmDTO,
): Promise<ResponseForecastRmDTO[]> => withRmPlanningSnapshot(prisma, (db) => getRmPlanningReport(db, query), 120_000);

export const listOpenPo = async (
    rm_slug: string,
    query: QueryForecastRmOpenPoDTO,
): Promise<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>> =>
    getForecastRmOpenPo(prisma, rm_slug, query);

export const updateManual = async (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">> &
        Pick<RequestForecastRmDTO, "final_forecast" | "additional_ratio">,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    updateManualRmForecast(prisma, body, actorEmail);

export const upsertSafetyRatio = async (
    body: Required<
        Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">
    >,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    updateSafetyRatioRm(prisma, body, actorEmail);

export const finalize = async (
    data: Pick<RequestForecastHistoryDTO, "month" | "year"> & Partial<Pick<RequestForecastHistoryDTO, "horizon" | "po_months">>,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> => {
    const result = await finalizeHistory(prisma, { scope: "RM", month: data.month, year: data.year, horizon: data.horizon ?? 4, poMonths: data.po_months ?? 3 }, actorEmail);
    return { count: result.finalizedCount, history: result.context };
};

export const deleteByPeriod = async (
    data: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> =>
    deleteForecastRmByPeriod(prisma, data, actorEmail);

export const resetByRm = async (
    rm_slug: string,
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> =>
    resetForecastRmByRm(prisma, rm_slug, month, year, actorEmail);

export const bulkReset = async (
    rm_slugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> =>
    bulkResetForecastRm(prisma, rm_slugs, month, year, actorEmail);

export const upsertTotalNeedHorizon = async (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "total_need_horizon">>,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    upsertTotalNeedHorizonRm(prisma, body, actorEmail);

export const upsertSafetyPercentage = async (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "safety_percentage">>,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    upsertSafetyPercentageRm(prisma, body, actorEmail);

export const setPlanningHorizon = async (
    body: Required<Pick<RequestRmPlanningDTO, "rm_slugs" | "total_need_horizon">>,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> =>
    setPlanningHorizonShared(prisma, body, actorEmail);

export const savePlanningOverride = async (
    body: Required<Pick<RequestRmPlanningDTO, "rm_slug" | "month" | "year" | "quantity">>,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    savePlanningOverrideShared(prisma, body, actorEmail);

export const resetPlanningOverride = async (
    body: Required<Pick<RequestRmPlanningDTO, "rm_slug" | "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    resetPlanningOverrideShared(prisma, body, actorEmail);

export const setPlanningVisibility = async (
    body: Required<Pick<RequestRmPlanningDTO, "rm_slugs" | "month" | "year" | "hidden">>,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> =>
    setPlanningVisibilityShared(prisma, body, actorEmail);

type WorkOrderKey = { rm_slug: string; month: number; year: number };
type WorkOrderSaveInput = WorkOrderKey & { work_order_quantity: number };

const findWorkOrderRm = async (rm_slug: string): Promise<{ id: string }> => {
    const rm = await prisma.rawMaterial.findFirst({
        where: { slug: rm_slug, deleted_at: null, is_others: false },
        select: { id: true },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan");
    return rm;
};

const mapWorkOrder = (row: { status: "DRAFT" | "APPROVED"; quantity: { toNumber(): number } }): ResponseForecastRmWorkOrderDTO => ({
    status: row.status,
    quantity: row.quantity.toNumber(),
});

export const saveWorkOrder = async (
    body: WorkOrderSaveInput,
    actorEmail: string,
): Promise<ResponseForecastRmWorkOrderDTO> => {
    const rm = await findWorkOrderRm(body.rm_slug);
    return prisma.$transaction(async (tx) => {
    await guardHistoryPeriods(tx, [{ scope: "RM", month: body.month, year: body.year }]);
    const [row] = await tx.$queryRaw<
        Array<{ status: "DRAFT" | "APPROVED"; quantity: { toNumber(): number } }>
    >`
        INSERT INTO "rm_work_orders" (
            rm_id, month, year, quantity, status, created_by, updated_by, created_at, updated_at
        ) VALUES (
            ${rm.id}, ${body.month}, ${body.year}, ${body.work_order_quantity},
            'DRAFT'::"RMWorkOrderStatus", ${actorEmail}, ${actorEmail}, now(), now()
        )
        ON CONFLICT (rm_id, month, year) DO UPDATE SET
            quantity = EXCLUDED.quantity,
            updated_by = EXCLUDED.updated_by,
            updated_at = now()
        WHERE "rm_work_orders".status = 'DRAFT'
        RETURNING status, quantity
    `;
    if (!row) {
        throw new BadRequestError("Workorder APPROVED harus direset sebelum diubah");
    }
    return mapWorkOrder(row);
    });
};

export const approveWorkOrder = async (
    body: WorkOrderKey,
    actorEmail: string,
): Promise<ResponseForecastRmWorkOrderDTO> => {
    const rm = await findWorkOrderRm(body.rm_slug);
    try {
        return await prisma.$transaction(async (tx) => {
        await guardHistoryPeriods(tx, [{ scope: "RM", month: body.month, year: body.year }]);
        const row = await tx.rMWorkOrder.update({
            where: { rm_id_month_year: { rm_id: rm.id, month: body.month, year: body.year } },
            data: { status: "APPROVED", approved_by: actorEmail, approved_at: new Date(), updated_by: actorEmail },
        });
        return mapWorkOrder(row);
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Workorder tidak ditemukan");
        throw err;
    }
};

export const resetWorkOrder = async (
    rm_slug: string,
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastRmWorkOrderDTO> => {
    const rm = await findWorkOrderRm(rm_slug);

    return prisma.$transaction(async (tx) => {
        await guardHistoryPeriods(tx, [{ scope: "RM", month, year }]);
        const locked = await tx.$queryRaw<
            Array<{
                id: number;
                rm_id: string;
                month: number;
                year: number;
                quantity: Prisma.Decimal;
                status: "DRAFT" | "APPROVED";
            }>
        >`
            SELECT id, rm_id, month, year, quantity, status
            FROM "rm_work_orders"
            WHERE rm_id = ${rm.id} AND month = ${month} AND year = ${year}
            FOR UPDATE
        `;
        const row = locked[0];
        if (!row) throw new NotFoundError("Workorder tidak ditemukan");

        const allocations = await tx.pOWorkOrderAllocation.findMany({
            where: { work_order_id: row.id },
            select: {
                po_item: {
                    select: {
                        po: { select: { slug: true, po_number: true, status: true } },
                    },
                },
            },
        });

        if (allocations.length > 0) {
            const references = allocations.map((allocation) => {
                const po = allocation.po_item.po;
                return po.po_number ? `${po.status}:${po.po_number}` : `DRAFT:${po.slug}`;
            });
            throw new ConflictError(
                `Workorder tidak dapat direset karena digunakan Purchase Order: ${references.join(", ")}`,
                "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS",
            );
        }

        await tx.rMWorkOrder.delete({ where: { id: row.id } });
        return mapWorkOrder(row);
    });
};

type WorkOrderCoverageRow = {
    work_order_id: number;
    draft_reserved_qty: Prisma.Decimal;
    ordered_covered_qty: Prisma.Decimal;
};

export const listWorkOrders = async (
    query: ForecastRmWorkOrderQueryDTO,
): Promise<
    PaginatedResponse<
        ResponseForecastRmWorkOrderListItemDTO,
        ForecastRmWorkOrderQueryDTO
    >
> => {
    const page = Number(query.page ?? 1);
    const take = Number(query.take ?? 25);

    const where: Prisma.RMWorkOrderWhereInput = {
        ...(query.status ? { status: query.status } : {}),
        ...(query.month ? { month: query.month } : {}),
        ...(query.year ? { year: query.year } : {}),
        ...(query.rm_slug ? { rm: { slug: query.rm_slug } } : {}),
        ...(query.search
            ? {
                  OR: [
                      { rm: { name: { contains: query.search, mode: "insensitive" as const } } },
                      { rm: { barcode: { contains: query.search, mode: "insensitive" as const } } },
                  ],
              }
            : {}),
    };

    const rows = await prisma.rMWorkOrder.findMany({
        where,
        include: {
            rm: {
                include: {
                    unit: true,
                    supplier_materials: {
                        where: { is_preferred: true },
                        include: { supplier: true },
                        take: 1,
                    },
                },
            },
        },
        orderBy: { id: "asc" },
    });

    const allItems = await mapWorkOrderCoverage(rows);
    const coverageFiltered =
        query.coverage === undefined
            ? allItems
            : allItems.filter((item) => item.coverage === query.coverage);
    const total = coverageFiltered.length;
    const items = coverageFiltered.slice((page - 1) * take, (page - 1) * take + take);

    return { items, total, page, take, query };
};

async function mapWorkOrderCoverage(
    rows: Array<{
        id: number;
        rm_id: string;
        month: number;
        year: number;
        quantity: Prisma.Decimal;
        status: "DRAFT" | "APPROVED";
        rm: {
            slug: string;
            barcode: string | null;
            name: string;
            unit: { name: string } | null;
            supplier_materials: Array<{
                unit_price: Prisma.Decimal;
                min_buy: Prisma.Decimal | null;
                lead_time: number | null;
                supplier: {
                    slug: string;
                    code: string;
                    name: string;
                    currency: "IDR" | "USD" | "CNY" | "EUR" | "JPY";
                };
            }>;
        };
    }>,
): Promise<ResponseForecastRmWorkOrderListItemDTO[]> {
    if (rows.length === 0) return [];

    const coverageRows = await prisma.$queryRaw<WorkOrderCoverageRow[]>`
        SELECT
            a.work_order_id,
            COALESCE(SUM(
                CASE WHEN po.status = 'DRAFT'
                    THEN a.allocated_qty - a.cancelled_qty
                    ELSE 0
                END
            ), 0) AS draft_reserved_qty,
            COALESCE(SUM(
                CASE WHEN po.status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')
                    THEN a.allocated_qty - a.cancelled_qty
                    ELSE 0
                END
            ), 0) AS ordered_covered_qty
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id IN (${Prisma.join(rows.map((row) => row.id))})
          AND po.status <> 'CANCELLED'
        GROUP BY a.work_order_id
    `;
    const coverageMap = new Map(
        coverageRows.map((row) => [row.work_order_id, row]),
    );

    return rows.map((row) => {
        const coverage = coverageMap.get(row.id);
        const approvedQty = row.quantity.toNumber();
        const draftReservedQty = Number(coverage?.draft_reserved_qty ?? 0);
        const orderedCoveredQty = Number(coverage?.ordered_covered_qty ?? 0);
        const reservedQty = draftReservedQty + orderedCoveredQty;
        const remainingQty = Math.max(approvedQty - reservedQty, 0);
        const preferred = row.rm.supplier_materials[0];

        return {
            work_order_id: row.id,
            rm_slug: row.rm.slug,
            rm_code: row.rm.barcode,
            rm_name: row.rm.name,
            uom: row.rm.unit?.name ?? null,
            month: row.month,
            year: row.year,
            status: row.status,
            approved_qty: approvedQty,
            draft_reserved_qty: draftReservedQty,
            ordered_covered_qty: orderedCoveredQty,
            reserved_qty: reservedQty,
            remaining_qty: remainingQty,
            coverage:
                orderedCoveredQty >= approvedQty
                    ? "COVERED"
                    : draftReservedQty > 0
                      ? "RESERVED"
                      : "OPEN",
            preferred_supplier: preferred
                ? {
                      slug: preferred.supplier.slug,
                      code: preferred.supplier.code,
                      name: preferred.supplier.name,
                      currency: preferred.supplier.currency,
                      unit_price: preferred.unit_price.toNumber(),
                      min_buy: preferred.min_buy?.toNumber() ?? null,
                      lead_time: preferred.lead_time ?? null,
                  }
                : null,
        };
    });
}
