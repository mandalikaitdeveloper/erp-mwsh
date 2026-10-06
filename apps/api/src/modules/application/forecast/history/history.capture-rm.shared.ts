import { assertHistoryCaptureSize } from "./history.capture-limits.shared.js";
import type { Prisma, RMForecast } from "@prisma/client";
import type {
    ForecastHistoryCapturedSettingsDTO,
    ForecastHistorySourceDTO,
} from "@erp/shared/forecast/history/history.schema";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { getForecastRmLive } from "../rm/internal/rm-forecast.read.shared.js";
import { captureRawForecast, captureRmRecipeProvenance, captureRmPoProvenance } from "./history.capture-provenance.shared.js";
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
    raw: RMForecast | undefined,
): CaptureHistoryRow => {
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
            ...(raw ? { raw_forecast: captureRawForecast(raw) } : {}),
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
        assertHistoryCaptureSize("RM", result.total, request.horizon);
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


    const ids = masters.map(master => master.id);
    const rawRows = await tx.rMForecast.findMany({ where: { rm_id: { in: ids }, month: request.month, year: request.year } });
    const rawById = new Map(rawRows.map(row => [row.rm_id, row]));
    const [recipes, pos] = await Promise.all([
        captureRmRecipeProvenance(tx, ids, request.month, request.year, Math.max(request.horizon, 2)),
        captureRmPoProvenance(tx, ids),
    ]);
    return items.map((item, index) => {
        const id = idBySlug.get(item.rm_slug) ?? item.rm_slug;
        const captured = buildRmRow(item, id, index, request, rawById.get(id));
        const recipe = recipes.get(id);
        const recipeLines = request.source === "FG_BOM" ? recipe?.recipe_lines ?? [] : (recipe?.recipe_lines ?? []).map(({ monthly: _monthly, safety_stock: _safety, ...line }) => line);
        Object.assign(captured.provenance, { recipe_lines: recipeLines, ...(request.source === "FG_BOM" ? { rm_contributions: recipe?.rm_contributions ?? [] } : {}), po_details: pos.get(id) ?? [] });
        return captured;
    });
};
