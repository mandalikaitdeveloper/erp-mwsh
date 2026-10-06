import type { Prisma } from "@prisma/client";
import type {
    ForecastHistoryCapturedSettingsDTO,
    ForecastHistorySourceDTO,
} from "@erp/shared/forecast/history/history.schema";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { getForecastRmLive } from "../rm/internal/rm-forecast.read.shared.js";
import type { CaptureHistoryRow } from "./history.capture.types.shared.js";

export type CaptureRmRequest = {
    month: number;
    year: number;
    horizon: number;
    poMonths: number | null;
    settings: ForecastHistoryCapturedSettingsDTO;
    source: ForecastHistorySourceDTO;
    capturedAt: Date;
};

const CAPTURE_PAGE_SIZE = 500;

const buildRmRow = (
    item: ResponseForecastRmDTO,
    entityKey: string,
    ordinal: number,
    request: CaptureRmRequest,
): CaptureHistoryRow => {
    const anchor = item.monthly_data.find(
        (month) => month.month === request.month && month.year === request.year,
    );
    const hidden = item.planning?.hidden_at != null;
    return {
        entity_key: entityKey,
        captured_slug: item.rm_slug,
        captured_code: item.rm_code,
        captured_name: item.rm_name,
        supplier_group: item.planning?.group ?? null,
        hidden,
        ordinal,
        need_quantity: item.need_produce,
        payload: { kind: "RM", forecast: item },
        provenance: {
            source: request.source,
            captured_at: request.capturedAt,
            settings: request.settings,
            stock: {
                current_stock: item.current_stock,
                net_stock: item.net_stock,
                available_stock: item.available_stock,
                open_po_quantity: item.open_po_quantity,
            },
            sales_history: item.sales_history.map((entry) => ({
                month: entry.month,
                year: entry.year,
                actual_sales: entry.actual_sales,
            })),
            ...(anchor
                ? {
                      raw_forecast: {
                          month: anchor.month,
                          year: anchor.year,
                          base_forecast: anchor.base_forecast,
                          final_forecast: anchor.final_forecast ?? 0,
                          need_produce: item.need_produce,
                          system_ratio: anchor.system_ratio,
                          additional_ratio: anchor.additional_ratio,
                          trend: anchor.trend,
                          model_used: anchor.model_used ?? "LINEAR_REGRESSION",
                          status: anchor.status ?? "FINALIZED",
                          is_actionable: anchor.is_actionable,
                      },
                  }
                : {}),
            work_order: item.work_order_status
                ? {
                      status: item.work_order_status,
                      quantity: item.work_order_quantity ?? 0,
                      hidden,
                  }
                : null,
            row_parameters: {
                z_value: item.z_value,
                total_need_horizon: item.total_need_horizon,
                safety_percentage: item.safety_percentage,
                lead_time: item.lead_time,
                moq: item.moq,
            },
        },
    };
};

/**
 * Capture every regular RM, every supplier group and every visibility state,
 * ignoring caller search/pagination/group filters. Reads reuse the live RM list
 * calculation under the caller's transaction snapshot.
 */
export const captureRmRows = async (
    tx: Prisma.TransactionClient,
    request: CaptureRmRequest,
): Promise<CaptureHistoryRow[]> => {
    const items: ResponseForecastRmDTO[] = [];
    let page = 1;
    for (;;) {
        const result = await getForecastRmLive(tx, {
            start_month: request.month,
            start_year: request.year,
            horizon: request.horizon,
            ...(request.poMonths != null ? { po_months: request.poMonths } : {}),
            page,
            take: CAPTURE_PAGE_SIZE,
        });
        items.push(...result.items);
        if (result.items.length === 0 || items.length >= result.total) break;
        page += 1;
    }
    if (items.length === 0) return [];

    const slugs = items.map((item) => item.rm_slug);
    const masters = await tx.rawMaterial.findMany({
        where: { slug: { in: slugs } },
        select: { id: true, slug: true },
    });
    const idBySlug = new Map(masters.map((master) => [master.slug, master.id]));

    return items.map((item, index) =>
        buildRmRow(item, idBySlug.get(item.rm_slug) ?? item.rm_slug, index, request),
    );
};
