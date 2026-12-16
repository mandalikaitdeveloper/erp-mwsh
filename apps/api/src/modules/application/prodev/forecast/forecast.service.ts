import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { runForecastEngine, type ForecastAccuracyMetric } from "../../../../lib/planning/forecast.engine.js";
import {
    leadTimeFactor,
    normalizeEngineForecast,
    resolveMae,
    safetyStockQty,
} from "../../../../lib/planning/forecast.formula.utils.js";
import { lockOpenProjection, projectionNotFound } from "../internal/prodev.lock.shared.js";
import { periodKey, periodsFrom } from "../internal/prodev.period.utils.js";
import type {
    RequestProdevForecastAdjustDTO,
    RequestProdevRunDTO,
    ResponseProdevForecastDTO,
    ResponseProdevRunDTO,
} from "./forecast.schema.js";

type Db = Prisma.TransactionClient;

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
// Same defaults as the General run when the FG has no forecast param row.
const DEFAULT_Z_VALUE = 1.65;
const DEFAULT_LEAD_TIME_DAYS = 30;

const finiteOrZero = (value: number): number => (Number.isFinite(value) ? value : 0);

/**
 * Reads the Prodev forecast of every item member, oldest month first. A member without a run has no model and no months.
 * An old Projection (no item member, BR1) is unknown: NotFoundError (AC28).
 */
const readForecast = async (db: Db, projectionId: string): Promise<ResponseProdevForecastDTO> => {
    const row = await db.prodevProjection.findFirst({
        where: { id: projectionId, members: { some: { item_id: { not: null } } } },
        select: {
            members: {
                where: { item_id: { not: null } },
                orderBy: [{ item: { sku: "asc" } }, { item_id: "asc" }],
                select: {
                    item: { select: { id: true, sku: true, name: true, forecast_params: { select: { forecast_role: true }, take: 1 } } },
                    item_forecasts: { orderBy: [{ year: "asc" }, { month: "asc" }] },
                },
            },
        },
    });
    if (!row) throw projectionNotFound();
    return {
        members: row.members.flatMap((member) => (member.item === null ? [] : [{ ...member, item: member.item }])).map((member) => ({
            item_id: member.item.id,
            sku: member.item.sku,
            name: member.item.name,
            role: member.item.forecast_params[0]?.forecast_role ?? null,
            model_used: member.item_forecasts[0]?.model_used ?? null,
            months: member.item_forecasts.map((forecast) => ({
                year: forecast.year,
                month: forecast.month,
                base_forecast: Number(forecast.base_forecast),
                final_forecast: Number(forecast.final_forecast),
                safety_quantity: Number(forecast.safety_quantity),
                version: forecast.version,
                is_adjusted: forecast.adjusted_at !== null,
                adjusted_by: forecast.adjusted_by,
                adjusted_at: forecast.adjusted_at,
            })),
        })),
    };
};

/** Returns the Prodev forecast of a Projection. Throws NotFoundError for an unknown id. */
export const read = (projectionId: string): Promise<ResponseProdevForecastDTO> => readForecast(prisma, projectionId);

/**
 * Runs the Prodev forecast (BR4, N5): the copied sales are the series, the moved General engine
 * forecasts it, and the safety is Z × MAE × the lead-time factor. A run replaces every row of the
 * Projection, drops manual adjustments, and raises each row version. It never writes `forecasts`.
 * Throws NotFoundError, or ConflictError when the Projection is not OPEN.
 */
export const run = async (projectionId: string, data: RequestProdevRunDTO): Promise<ResponseProdevRunDTO> => {
    const model = data.model_used ?? "AUTO";
    return prisma.$transaction(async (tx) => {
        const projection = await lockOpenProjection(tx, projectionId);
        const setting = await tx.forecastSetting.findUnique({ where: { id: 1 } });
        const selectionMetric: ForecastAccuracyMetric = (setting?.fg_forecast_active ?? true) ? "MAE" : "MAPE";
        const mapeThreshold = setting?.auto_mape_threshold == null ? null : Number(setting.auto_mape_threshold);
        const useLeadTime = setting?.use_lead_time ?? false;

        // Item rows only (BR1): an old `fg_id` row is never read, replaced, or counted.
        const members = (await tx.prodevProjectionMember.findMany({
            where: { projection_id: projectionId, item_id: { not: null } },
            orderBy: { item_id: "asc" },
            select: { item_id: true, item: { select: { forecast_params: { select: { z_value: true, lead_time: true }, take: 1 } } } },
        })).flatMap((member) => (member.item_id === null || member.item === null ? [] : [{ item_id: member.item_id, params: member.item.forecast_params[0] }]));
        const copies = await tx.prodevSalesCopy.findMany({
            where: { projection_id: projectionId, item_id: { not: null } },
            orderBy: [{ item_id: "asc" }, { year: "asc" }, { month: "asc" }],
            select: { item_id: true, qty: true },
        });
        const previous = await tx.prodevForecast.findMany({
            where: { projection_id: projectionId, item_id: { not: null } },
            select: { item_id: true, year: true, month: true, version: true },
        });
        const previousVersion = new Map(previous.map((row) => [`${row.item_id}|${periodKey(row)}`, row.version]));
        const seriesByItem = new Map<string, number[]>();
        for (const copy of copies) {
            if (copy.item_id !== null) seriesByItem.set(copy.item_id, [...(seriesByItem.get(copy.item_id) ?? []), copy.qty]);
        }

        const months = periodsFrom({ year: projection.launch_year, month: projection.launch_month }, projection.horizon);
        const rows = members.flatMap((member) => {
            const rawHistory = seriesByItem.get(member.item_id) ?? [];
            // As the General run: the engine starts at the first month with sales and needs 2 points.
            const firstNonZero = rawHistory.findIndex((qty) => qty > 0);
            const engineHistory = firstNonZero >= 0 ? rawHistory.slice(firstNonZero) : [];
            const result = runForecastEngine(
                model,
                engineHistory.length >= 2 ? engineHistory : [0, 0],
                projection.horizon,
                { selectionMetric, mapeThreshold, metricMode: "ROLLING" },
            );
            const forecasted = result.forecasted.map(normalizeEngineForecast);
            const lastActual = rawHistory[rawHistory.length - 1] ?? 0;
            const mae = resolveMae(result.mae, forecasted[0] ?? 0, lastActual);
            const param = member.params;
            const safety = finiteOrZero(safetyStockQty(
                Number(param?.z_value ?? DEFAULT_Z_VALUE),
                mae,
                leadTimeFactor(useLeadTime, param?.lead_time ?? DEFAULT_LEAD_TIME_DAYS),
            ));
            return months.map((period, index) => {
                const base = finiteOrZero(forecasted[index] ?? 0);
                return {
                    projection_id: projectionId,
                    item_id: member.item_id,
                    year: period.year,
                    month: period.month,
                    model_used: result.modelActuallyUsed,
                    base_forecast: base,
                    final_forecast: base,
                    safety_quantity: safety,
                    // Never repeats inside a Projection (ABA, BR22): an edit that deletes rows lifts the Projection version above them.
                    // The first run of a new Projection (version 1) gives row version 1.
                    version: Math.max(previousVersion.get(`${member.item_id}|${periodKey(period)}`) ?? 0, projection.version - 1) + 1,
                };
            });
        });

        await tx.prodevForecast.deleteMany({ where: { projection_id: projectionId, item_id: { not: null } } });
        await tx.prodevForecast.createMany({ data: rows });
        return { member_count: members.length, row_count: rows.length };
    }, TX_OPTIONS);
};

/**
 * Sets `final_forecast` of one member and month (BR4, BR22). Base and safety stay. The write is
 * guarded by the row version. Throws NotFoundError for a missing row and ConflictError for a stale version.
 */
export const adjust = async (
    projectionId: string,
    data: RequestProdevForecastAdjustDTO,
    actorEmail: string,
): Promise<ResponseProdevForecastDTO> =>
    prisma.$transaction(async (tx) => {
        await lockOpenProjection(tx, projectionId);
        const target = { projection_id: projectionId, year: data.year, month: data.month, item_id: data.item_id };
        const updated = await tx.prodevForecast.updateMany({
            where: { ...target, version: data.version },
            data: { final_forecast: data.final_forecast, adjusted_at: new Date(), adjusted_by: actorEmail, version: { increment: 1 } },
        });
        if (updated.count === 0) {
            const exists = await tx.prodevForecast.findFirst({ where: target, select: { id: true } });
            if (!exists) throw new NotFoundError("Forecast FG untuk bulan ini belum ada. Jalankan forecast lebih dulu.");
            throw new ConflictError("Forecast sudah berubah. Muat ulang lalu coba lagi.", "STALE_VERSION");
        }
        return readForecast(tx, projectionId);
    }, TX_OPTIONS);
