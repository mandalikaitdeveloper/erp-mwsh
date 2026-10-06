import type { Prisma } from "@prisma/client";
import type {
    ForecastHistoryCapturedSettingsDTO,
    ForecastHistorySourceDTO,
} from "@erp/shared/forecast/history/history.schema";
import type { ResponseForecastDTO } from "../forecast.schema.js";
import { getForecastLive } from "../internal/forecast.read.shared.js";
import type { CaptureHistoryRow } from "./history.capture.types.shared.js";

export type CaptureFgRequest = {
    scope: "FG_GENERAL" | "FG_OTHERS";
    month: number;
    year: number;
    horizon: number;
    settings: ForecastHistoryCapturedSettingsDTO;
    source: ForecastHistorySourceDTO;
    capturedAt: Date;
};

const CAPTURE_PAGE_SIZE = 500;

const buildFgRow = (
    item: ResponseForecastDTO,
    entityKey: string,
    ordinal: number,
    request: CaptureFgRequest,
): CaptureHistoryRow => {
    const anchor = item.monthly_data.find(
        (month) => month.month === request.month && month.year === request.year,
    );
    return {
        entity_key: entityKey,
        captured_slug: item.fg_slug,
        captured_code: item.fg_code,
        captured_name: item.fg_name,
        supplier_group: null,
        hidden: false,
        ordinal,
        need_quantity: item.need_produce,
        payload: { kind: "FG", forecast: item },
        provenance: {
            source: request.source,
            captured_at: request.capturedAt,
            settings: request.settings,
            stock: {
                current_stock: item.current_stock,
                net_stock: null,
                available_stock: null,
                open_po_quantity: null,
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
            row_parameters: {
                z_value: item.z_value,
                total_need_horizon: null,
                safety_percentage: item.safety_percentage,
                lead_time: item.lead_time,
                moq: null,
            },
        },
    };
};

/**
 * Capture every eligible FG in the requested scope, ignoring caller search,
 * pagination and group selection. Reads reuse the live list calculation under
 * the caller's transaction snapshot — no second calculation is performed.
 */
export const captureForecastRows = async (
    tx: Prisma.TransactionClient,
    request: CaptureFgRequest,
): Promise<CaptureHistoryRow[]> => {
    const items: ResponseForecastDTO[] = [];
    let page = 1;
    for (;;) {
        const result = await getForecastLive(
            tx,
            {
                start_month: request.month,
                start_year: request.year,
                horizon: request.horizon,
                is_others: request.scope === "FG_OTHERS",
                page,
                take: CAPTURE_PAGE_SIZE,
            },
            undefined,
        );
        items.push(...result.items);
        if (result.items.length === 0 || items.length >= result.total) break;
        page += 1;
    }
    if (items.length === 0) return [];

    const slugs = items.map((item) => item.fg_slug);
    const masters = await tx.finishGood.findMany({
        where: { slug: { in: slugs } },
        select: { id: true, slug: true },
    });
    const idBySlug = new Map(masters.map((master) => [master.slug, master.id]));

    return items.map((item, index) =>
        buildFgRow(item, idBySlug.get(item.fg_slug) ?? item.fg_slug, index, request),
    );
};
