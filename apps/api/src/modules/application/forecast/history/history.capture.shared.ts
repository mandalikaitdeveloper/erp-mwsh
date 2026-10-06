import { Prisma } from "@prisma/client";
import type {
    ForecastArchiveScopeDTO,
    ForecastHistoryCapturedSettingsDTO,
    ForecastHistoryCompleteContextDTO,
    ForecastHistoryGrowthDTO,
    ForecastHistorySourceDTO,
} from "@erp/shared/forecast/history/history.schema";
import {
    ForecastArchivePayloadSchema,
    ForecastArchiveProvenanceSchema,
    ForecastHistoryCompleteContextSchema,
} from "@erp/shared/forecast/history/history.schema";
import { ConflictError } from "../../../../lib/errors.js";
import type { ForecastHistoryDb } from "./history.db.shared.js";
import {
    assertHistoryWritable,
    withHistoryTransaction,
    type HistoryPeriodKey,
} from "./history.transaction.shared.js";
import { captureForecastRows } from "./history.capture-fg.shared.js";
import { captureRmRows } from "./history.capture-rm.shared.js";
import type { CaptureHistoryRow } from "./history.capture.types.shared.js";

export const HISTORY_SCHEMA_VERSION = 1;
export const HISTORY_CALCULATION_VERSION = "forecast-history-v1";

export type { CaptureHistoryRow } from "./history.capture.types.shared.js";

export type FinalizeHistoryRequest = {
    scope: ForecastArchiveScopeDTO;
    month: number;
    year: number;
    horizon: number;
    poMonths?: number;
};

export type FinalizeHistoryResult = {
    count: number;
    context: ForecastHistoryCompleteContextDTO;
    reused: boolean;
};

/** JSON-safe boundary: JSON round-trip guarantees a Prisma InputJsonValue. */
export const toInputJson = (value: unknown): Prisma.InputJsonValue => {
    const roundTrip: unknown = JSON.parse(JSON.stringify(value));
    // reason: the JSON round-trip already guarantees a JSON-safe value.
    return roundTrip as Prisma.InputJsonValue;
};

export const readCapturedSettings = async (
    tx: Prisma.TransactionClient,
): Promise<ForecastHistoryCapturedSettingsDTO> => {
    const setting = await tx.forecastSetting.findUnique({ where: { id: 1 } });
    return {
        forecast_method: setting?.forecast_method ?? null,
        use_lead_time: setting?.use_lead_time ?? null,
        sales_history_months: setting?.sales_history_months ?? null,
        safety_window_months: setting?.safety_window_months ?? null,
        auto_selection_metric: setting?.auto_selection_metric ?? null,
        auto_mape_threshold:
            setting?.auto_mape_threshold != null ? Number(setting.auto_mape_threshold) : null,
        use_size_calc_default: setting?.use_size_calc_default ?? null,
        fg_forecast_active: setting?.fg_forecast_active ?? null,
    };
};

const readCapturedGrowth = async (
    tx: Prisma.TransactionClient,
    month: number,
    year: number,
    horizon: number,
): Promise<ForecastHistoryGrowthDTO[]> => {
    const periods = Array.from({ length: horizon }, (_, index) => {
        const zeroBased = month - 1 + index;
        return { year: year + Math.floor(zeroBased / 12), month: (zeroBased % 12) + 1 };
    });
    const rows = await tx.forecastPercentage.findMany({
        where: { OR: periods.map((period) => ({ year: period.year, month: period.month })) },
        orderBy: [{ year: "asc" }, { month: "asc" }],
    });
    return rows.map((row) => ({ month: row.month, year: row.year, value: Number(row.value) }));
};

const resolveSource = (
    scope: ForecastArchiveScopeDTO,
    settings: ForecastHistoryCapturedSettingsDTO,
): ForecastHistorySourceDTO => {
    if (scope === "RM") return settings.fg_forecast_active === false ? "RM_ENGINE" : "FG_BOM";
    return settings.forecast_method === "PERCENTAGE" ? "FG_PERCENTAGE" : "FG_MODEL";
};

const existingContext = (
    context: Prisma.JsonValue,
): ForecastHistoryCompleteContextDTO | null => {
    const parsed = ForecastHistoryCompleteContextSchema.safeParse(context);
    return parsed.success ? parsed.data : null;
};

/**
 * Publish one immutable archive for the requested scope/anchor inside the
 * serialized period gate. Reuses an existing compatible complete archive
 * (idempotent) and rejects incompatible or legacy/complete collisions.
 */
export const finalizeHistory = async (
    db: ForecastHistoryDb,
    request: FinalizeHistoryRequest,
    actorEmail: string,
): Promise<FinalizeHistoryResult> => {
    const key: HistoryPeriodKey = {
        scope: request.scope,
        year: request.year,
        month: request.month,
    };
    const poMonths = request.poMonths ?? null;

    return withHistoryTransaction(db, [key], async (tx) => {
        const existing = await tx.forecastArchive.findUnique({
            where: {
                scope_year_month: {
                    scope: request.scope,
                    year: request.year,
                    month: request.month,
                },
            },
        });
        if (existing) {
            const context = existingContext(existing.context);
            if (
                context &&
                existing.horizon === request.horizon &&
                (existing.po_months ?? null) === poMonths
            ) {
                const count = await tx.forecastArchiveRow.count({
                    where: { archive_id: existing.id },
                });
                return { count, context, reused: true };
            }
            throw new ConflictError("Periode sudah difinalisasi", "FORECAST_PERIOD_FINALIZED");
        }

        const settings = await readCapturedSettings(tx);
        const source = resolveSource(request.scope, settings);
        const capturedAt = new Date();
        const rows =
            request.scope === "RM"
                ? await captureRmRows(tx, { ...request, poMonths, settings, source, capturedAt })
                : await captureForecastRows(tx, {
                      ...request,
                      scope: request.scope,
                      settings,
                      source,
                      capturedAt,
                  });
        if (rows.length === 0) {
            throw new ConflictError(
                "Tidak ada data untuk difinalisasi pada periode ini",
                "FORECAST_HISTORY_EMPTY",
            );
        }

        await assertHistoryWritable(tx, [key]);

        const archiveId = crypto.randomUUID();
        const context: ForecastHistoryCompleteContextDTO = {
            state: "COMPLETE",
            scope: request.scope,
            month: request.month,
            year: request.year,
            archive_id: archiveId,
            horizon: request.horizon,
            po_months: poMonths,
            source,
            captured_settings: settings,
            growth: await readCapturedGrowth(tx, request.month, request.year, request.horizon),
            finalized_at: capturedAt,
            finalized_by: actorEmail,
            schema_version: HISTORY_SCHEMA_VERSION,
            calculation_version: HISTORY_CALCULATION_VERSION,
        };

        await tx.forecastArchive.create({
            data: {
                id: archiveId,
                scope: request.scope,
                year: request.year,
                month: request.month,
                completeness: "COMPLETE",
                horizon: request.horizon,
                po_months: poMonths,
                schema_version: HISTORY_SCHEMA_VERSION,
                calculation_version: HISTORY_CALCULATION_VERSION,
                context: toInputJson(context),
                finalized_at: capturedAt,
                finalized_by: actorEmail,
            },
        });

        await tx.forecastArchiveRow.createMany({
            data: rows.map((row) => ({
                archive_id: archiveId,
                entity_key: row.entity_key,
                captured_slug: row.captured_slug,
                captured_code: row.captured_code,
                captured_name: row.captured_name,
                supplier_group: row.supplier_group,
                hidden: row.hidden,
                ordinal: row.ordinal,
                need_quantity: row.need_quantity,
                payload: toInputJson(ForecastArchivePayloadSchema.parse(row.payload)),
                provenance: toInputJson(ForecastArchiveProvenanceSchema.parse(row.provenance)),
            })),
        });

        await markAnchorFinalized(tx, request, actorEmail);

        return { count: rows.length, context, reused: false };
    });
};

const markAnchorFinalized = async (
    tx: Prisma.TransactionClient,
    request: FinalizeHistoryRequest,
    actorEmail: string,
): Promise<void> => {
    if (request.scope === "RM") {
        // Only mark existing engine rows; never fabricate RMForecast rows for
        // FG_BOM mode.
        await tx.rMForecast.updateMany({
            where: {
                month: request.month,
                year: request.year,
                status: { in: ["DRAFT", "ADJUSTED"] },
                rm: { is_others: false, deleted_at: null },
            },
            data: { status: "FINALIZED", updated_by: actorEmail },
        });
        return;
    }
    await tx.forecast.updateMany({
        where: {
            month: request.month,
            year: request.year,
            status: { in: ["DRAFT", "ADJUSTED"] },
            fg: {
                is_others: request.scope === "FG_OTHERS",
                deleted_at: null,
                status: { in: ["ACTIVE", "FAVOURITE"] },
            },
        },
        data: { status: "FINALIZED", updated_by: actorEmail },
    });
};
