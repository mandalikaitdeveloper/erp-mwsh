import { assertHistoryCaptureSize, HISTORY_CAPTURE_MAX_ROWS } from "./history.capture-limits.shared.js";
import type { Prisma, Forecast } from "@prisma/client";
import type {
    ForecastHistoryCapturedSettingsDTO,
    ForecastHistorySourceDTO,
} from "@erp/shared/forecast/history/history.schema";
import type { ResponseForecastDTO } from "../forecast.schema.js";
import { getForecastLive } from "../internal/forecast.read.shared.js";
import { captureRawForecast } from "./history.capture-provenance.shared.js";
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
    raw: Forecast | undefined,
): CaptureHistoryRow => {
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
            ...(raw ? { raw_forecast: captureRawForecast(raw) } : {}),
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
            HISTORY_CAPTURE_MAX_ROWS,
        );
        assertHistoryCaptureSize(request.scope, result.total, request.horizon);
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


    const ids = masters.map(master => master.id);
    const rawRows = await tx.forecast.findMany({ where: { fg_id: { in: ids }, month: request.month, year: request.year } });
    const rawById = new Map(rawRows.map(row => [row.fg_id, row]));
    return items.map((item, index) => {
        const id = idBySlug.get(item.fg_slug) ?? item.fg_slug;
        const captured = buildFgRow(item, id, index, request, rawById.get(id));
        return captured;
    });
};
