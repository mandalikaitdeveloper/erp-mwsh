import prisma from "../../../config/prisma.js";
import { Prisma } from "@prisma/client";
import { BadRequestError, NotFoundError, ConflictError } from "../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../lib/prisma-errors.js";
import type {
    QueryForecastDTO,
    ResponseForecastDTO,
    FinalizeForecastRequestDTO,
    DeleteForecastByPeriodQueryDTO,
    UpdateManualForecastRequestDTO,
    UpsertSafetyRatioRequestDTO,
    ForecastSettingRequestDTO,
    ForecastSettingResponseDTO,
    RunForecastRequestDTO,
} from "./forecast.schema.js";
import type { PaginatedResponse } from "../../../types/index.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import { runForecastEngine, type ForecastModelKey } from "./forecast.engine.js";

const FG_SELECT = {
    id: true,
    code: true,
    name: true,
    forecast_param: { select: { z_value: true, lead_time: true } },
} as const;

type SelectedFG = Prisma.FinishGoodGetPayload<{ select: typeof FG_SELECT }>;

const monthDate = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

const shiftMonth = (year: number, month: number, delta: number) => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1));
    return { month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
};

const trend = (forecast: number, input: number): "UP" | "DOWN" | "STABLE" => {
    if (forecast > input) return "UP";
    if (forecast < input) return "DOWN";
    return "STABLE";
};

const getSetting = async () => {
    const setting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    return setting ?? { use_lead_time: false };
};

export const run = async (body: RunForecastRequestDTO, actorEmail: string) => {
    const fg_id = body.fg_id;
    const start_year = Number(body.start_year);
    const start_month = Number(body.start_month);
    const horizon = Number(body.horizon ?? 12);
    const model_used = (body.model_used ?? "AUTO") as ForecastModelKey;

    const anchor = shiftMonth(start_year, start_month, -1);
    const monthsRange = Array.from({ length: horizon }, (_, i: number) => shiftMonth(start_year, start_month, i));

    const fgs: SelectedFG[] = fg_id
        ? await prisma.finishGood.findMany({ where: { id: fg_id, deleted_at: null }, select: FG_SELECT })
        : await prisma.finishGood.findMany({ where: { deleted_at: null }, select: FG_SELECT });

    if (fgs.length === 0) throw new NotFoundError("FG tidak ditemukan / tidak aktif");
    const fgIds = fgs.map((f) => f.id);

    const histMonths = 14;
    const histPeriods = Array.from({ length: histMonths }, (_, i) => shiftMonth(anchor.year, anchor.month, -(histMonths - 1) + i));

    const [issuanceRows, currentStockRows, existingForecasts, setting] = await Promise.all([
        prisma.fGIssuance.groupBy({
            by: ["fg_id", "year", "month"] as ["fg_id", "year", "month"],
            _sum: { qty: true },
            where: { fg_id: { in: fgIds }, OR: histPeriods.map((p) => ({ year: p.year, month: p.month })) },
        }),
        prisma.fGStock.groupBy({
            by: ["fg_id"] as ["fg_id"],
            _sum: { qty: true },
            where: { fg_id: { in: fgIds }, period_month: monthDate(start_year, start_month) },
        }),
        prisma.forecast.findMany({
            where: { fg_id: { in: fgIds }, OR: monthsRange.map((m) => ({ year: m.year, month: m.month })), is_latest: true },
            select: { fg_id: true, month: true, year: true, additional_ratio: true },
        }),
        getSetting(),
    ]);

    const issuanceMap = new Map<string, number>();
    for (const row of issuanceRows) {
        issuanceMap.set(`${row.fg_id}|${row.year}|${row.month}`, Number(row._sum.qty ?? 0));
    }
    const stockMap = new Map<string, number>(currentStockRows.map((r) => [r.fg_id, Number(r._sum.qty ?? 0)] as [string, number]));
    const addRatioMap = new Map<string, number>();
    for (const f of existingForecasts) {
        addRatioMap.set(`${f.fg_id}|${f.month}|${f.year}`, Number(f.additional_ratio ?? 0));
    }

    type BatchRow = {
        fg_id: string; month: number; year: number; base_forecast: number; final_forecast: number;
        trend: "UP" | "DOWN" | "STABLE"; model_used: ForecastModelKey; system_ratio: number;
        additional_ratio: number; is_actionable: boolean; absolute_error: number; need_produce: number;
    };
    type SafetyStockRow = {
        fg_id: string; mae: number; ss_qty: number; ss_ratio: number; z_value: number;
        lead_time_used: number; total_forecast: number; avg_forecast: number; need_produce: number;
    };

    const batch: BatchRow[] = [];
    const ssBatch: SafetyStockRow[] = [];
    let skippedCount = 0;

    for (const fg of fgs) {
        const rawHistory = histPeriods.map((p) => issuanceMap.get(`${fg.id}|${p.year}|${p.month}`) ?? 0);
        if (rawHistory.filter((v) => v > 0).length < 1) {
            skippedCount += 1;
            continue;
        }

        const firstNonZero = rawHistory.findIndex((v) => v > 0);
        const engineHistory = firstNonZero >= 0 ? rawHistory.slice(firstNonZero) : [];
        const lastActual = rawHistory[rawHistory.length - 1] ?? 0;

        const { forecasted, modelActuallyUsed, mae: engineMae } = runForecastEngine(
            model_used,
            engineHistory.length >= 2 ? engineHistory : [0, 0],
            horizon,
        );

        const firstForecastVal = forecasted[0] ?? 0;
        const deviation = Math.abs(firstForecastVal - lastActual);
        const mae = engineMae > 0 ? engineMae : deviation;

        const zValue = Number(fg.forecast_param?.z_value ?? 1.65);
        const leadTimeDays = fg.forecast_param?.lead_time ?? 30;
        const leadTimeFactor = setting.use_lead_time ? Math.sqrt(leadTimeDays / 30) : 1;
        const ssQty = zValue * mae * leadTimeFactor;
        const totalFc = forecasted.reduce((a, b) => a + b, 0);
        const ssRatio = firstForecastVal > 0 ? (ssQty / firstForecastVal) * 100 : 0;
        const systemRatio = lastActual > 0 ? (firstForecastVal - lastActual) / lastActual : 0;
        const currentStockVal = stockMap.get(fg.id) ?? 0;

        for (let i = 0; i < monthsRange.length; i++) {
            const m = monthsRange[i]!;
            const projected = Number.isFinite(forecasted[i]) ? forecasted[i]! : 0;
            const existingAddRatio = addRatioMap.get(`${fg.id}|${m.month}|${m.year}`) ?? 0;
            const isActionable = i === 0;
            const effectiveRatio = isActionable ? ssRatio + existingAddRatio : existingAddRatio;
            const finalForecast = projected * (1 + effectiveRatio / 100);
            const needProduce = isActionable ? Math.max(0, finalForecast - currentStockVal) : 0;

            batch.push({
                fg_id: fg.id, month: m.month, year: m.year,
                base_forecast: projected,
                final_forecast: Number.isFinite(finalForecast) ? finalForecast : projected,
                trend: trend(projected, lastActual),
                model_used: modelActuallyUsed,
                system_ratio: Number.isFinite(systemRatio) ? systemRatio : 0,
                additional_ratio: existingAddRatio,
                is_actionable: isActionable,
                absolute_error: Number.isFinite(mae) ? mae : 0,
                need_produce: needProduce,
            });
        }

        const m1Final = batch[batch.length - monthsRange.length]?.final_forecast ?? 0;
        ssBatch.push({
            fg_id: fg.id, mae: Number.isFinite(mae) ? mae : 0,
            ss_qty: Number.isFinite(ssQty) ? ssQty : 0,
            ss_ratio: Number.isFinite(ssRatio) ? ssRatio : 0,
            z_value: zValue, lead_time_used: leadTimeDays,
            total_forecast: totalFc, avg_forecast: firstForecastVal,
            need_produce: Math.max(0, m1Final - currentStockVal),
        });
    }

    if (batch.length === 0) {
        throw new BadRequestError(`Tidak ada data issuance pada bulan anchor ${anchor.month}/${anchor.year}`);
    }

    const generatedIn = new Date();
    generatedIn.setUTCHours(0, 0, 0, 0);
    const generatedInStr = generatedIn.toISOString().slice(0, 10);

    let actualCount = 0;

    await prisma.$transaction(async (tx) => {
        const forecastValues = batch.map((r) => Prisma.sql`(
            ${r.fg_id}, ${r.month}, ${r.year},
            ${r.trend}::"ForecastTrend", 'DRAFT'::"ForecastStatus",
            ${r.base_forecast}, ${r.final_forecast},
            ${r.model_used}::"ForecastModel", ${r.system_ratio}, ${r.additional_ratio},
            ${monthDate(r.year, r.month)}::date, ${generatedInStr}::date,
            ${r.is_actionable}, ${r.absolute_error}, ${r.need_produce}, ${actorEmail}, now(), now()
        )`);
        const result = await tx.$queryRaw<Array<{ fg_id: string; month: number; year: number }>>`
            INSERT INTO "forecasts" (
                fg_id, month, year, trend, status,
                base_forecast, final_forecast,
                model_used, system_ratio, additional_ratio,
                forecast_for, generated_in,
                is_actionable, absolute_error, need_produce, updated_by, created_at, updated_at
            ) VALUES ${Prisma.join(forecastValues)}
            ON CONFLICT (fg_id, month, year) DO UPDATE SET
                trend            = EXCLUDED.trend,
                base_forecast    = EXCLUDED.base_forecast,
                final_forecast   = EXCLUDED.final_forecast,
                version          = "forecasts".version + 1,
                is_latest        = true,
                model_used       = EXCLUDED.model_used,
                system_ratio     = EXCLUDED.system_ratio,
                forecast_for     = EXCLUDED.forecast_for,
                generated_in     = EXCLUDED.generated_in,
                is_actionable    = EXCLUDED.is_actionable,
                absolute_error   = EXCLUDED.absolute_error,
                need_produce     = EXCLUDED.need_produce,
                updated_by       = EXCLUDED.updated_by,
                updated_at       = now()
            WHERE "forecasts".status <> 'FINALIZED'
            RETURNING fg_id, month, year
        `;

        const affected = new Set(result.map((r) => `${r.fg_id}|${r.month}|${r.year}`));
        actualCount = affected.size;
        const ssValues = ssBatch
            .filter((r) => affected.has(`${r.fg_id}|${start_month}|${start_year}`))
            .map((r) => Prisma.sql`(
            ${r.fg_id}, ${start_month}, ${start_year},
            ${r.mae}, ${r.ss_qty}, ${r.ss_ratio}, ${r.z_value}, ${r.lead_time_used},
            ${r.avg_forecast}, ${r.total_forecast}, ${r.need_produce}, 0, now(), now()
        )`);
        if (ssValues.length > 0) {
            await tx.$executeRaw`
                INSERT INTO "fg_safety_stocks" (
                    fg_id, month, year, mean_absolute_error, safety_stock_quantity,
                    safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
                    total_forecast, need_produce, additional_ratio, created_at, updated_at
                ) VALUES ${Prisma.join(ssValues)}
                ON CONFLICT (fg_id, month, year) DO UPDATE SET
                    mean_absolute_error   = EXCLUDED.mean_absolute_error,
                    safety_stock_quantity = EXCLUDED.safety_stock_quantity,
                    safety_stock_ratio    = EXCLUDED.safety_stock_ratio,
                    z_value_used          = EXCLUDED.z_value_used,
                    lead_time_used        = EXCLUDED.lead_time_used,
                    avg_forecast          = EXCLUDED.avg_forecast,
                    total_forecast        = EXCLUDED.total_forecast,
                    need_produce          = EXCLUDED.need_produce,
                    updated_at            = now()
            `;
        }
    });

    return { message: `Forecast berhasil disimpan: ${batch.length} record.`, processed_records: actualCount, skipped_fgs: skippedCount };
};

const buildFGSearchWhere = (query: QueryForecastDTO): Prisma.FinishGoodWhereInput => ({
    deleted_at: null,
    ...(query.search && { OR: [
        { name: { contains: query.search, mode: "insensitive" as const } },
        { code: { contains: query.search, mode: "insensitive" as const } },
    ] }),
});

export const get = async (
    query: QueryForecastDTO,
): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> => {
    const now = new Date();
    const anchorMonth = query.start_month !== undefined ? Number(query.start_month) : now.getUTCMonth() + 1;
    const anchorYear = query.start_year !== undefined ? Number(query.start_year) : now.getUTCFullYear();
    const horizon = Number(query.horizon ?? 12);
    const monthsWindow = Array.from({ length: horizon }, (_, i) => shiftMonth(anchorYear, anchorMonth, i));
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const page = Number(query.page ?? 1);
    const fgWhere = buildFGSearchWhere(query);

    let fgIds: string[];
    let total: number;

    if (query.sortBy === "need_produce") {
        const forecastWhere: Prisma.ForecastWhereInput = {
            year: anchorYear, month: anchorMonth, is_latest: true,
            ...(query.status && { status: query.status }),
            fg: fgWhere,
        };
        total = await prisma.forecast.count({ where: forecastWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const forecastPage = await prisma.forecast.findMany({
            where: forecastWhere, skip, take,
            orderBy: { need_produce: query.sortOrder ?? "asc" },
            select: { fg_id: true },
        });
        fgIds = forecastPage.map((p) => p.fg_id);
    } else {
        total = await prisma.finishGood.count({ where: fgWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const fgPage = await prisma.finishGood.findMany({
            where: fgWhere, skip, take,
            orderBy: { [query.sortBy ?? "code"]: query.sortOrder ?? "asc" },
            select: { id: true },
        });
        fgIds = fgPage.map((p) => p.id);
    }

    const fgs = await prisma.finishGood.findMany({ where: { id: { in: fgIds } }, select: { ...FG_SELECT } });
    const fgById = new Map(fgs.map((f) => [f.id, f]));
    const orderedFgs = fgIds.map((id) => fgById.get(id)).filter((f): f is SelectedFG => f !== undefined);

    const [forecasts, safetyStocks, currentStockRows] = await Promise.all([
        prisma.forecast.findMany({
            where: {
                fg_id: { in: fgIds }, is_latest: true,
                ...(query.status && { status: query.status }),
                OR: monthsWindow.map((m) => ({ year: m.year, month: m.month })),
            },
        }),
        prisma.fGSafetyStock.findMany({ where: { fg_id: { in: fgIds }, month: anchorMonth, year: anchorYear } }),
        prisma.fGStock.groupBy({
            by: ["fg_id"] as ["fg_id"], _sum: { qty: true },
            where: { fg_id: { in: fgIds }, period_month: monthDate(anchorYear, anchorMonth) },
        }),
    ]);

    const forecastsByFg = new Map<string, typeof forecasts>();
    for (const f of forecasts) {
        const arr = forecastsByFg.get(f.fg_id) ?? [];
        arr.push(f);
        forecastsByFg.set(f.fg_id, arr);
    }
    const ssByFg = new Map(safetyStocks.map((s) => [s.fg_id, s]));
    const stockByFg = new Map<string, number>(currentStockRows.map((r) => [r.fg_id, Number(r._sum.qty ?? 0)] as [string, number]));

    const items: ResponseForecastDTO[] = orderedFgs.map((fg) =>
        buildForecastResponse(fg, monthsWindow, forecastsByFg.get(fg.id) ?? [], ssByFg.get(fg.id) ?? null, stockByFg.get(fg.id) ?? 0),
    );

    return { items, total, page, take, query };
};

type ForecastRow = Awaited<ReturnType<typeof prisma.forecast.findMany>>[number];
type SafetyStockRow = Awaited<ReturnType<typeof prisma.fGSafetyStock.findFirst>>;

function buildForecastResponse(
    fg: SelectedFG,
    monthsWindow: { month: number; year: number }[],
    fgForecasts: ForecastRow[],
    ss: SafetyStockRow,
    currentStock: number,
): ResponseForecastDTO {
    const monthly_data = monthsWindow.map((m) => {
        const f = fgForecasts.find((x) => x.month === m.month && x.year === m.year);
        const baseFc = Number(f?.base_forecast ?? 0);
        const perMonthAddRatio = Number(f?.additional_ratio ?? 0);
        const isActionable = f?.is_actionable ?? false;
        const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
        const finalFc = isActionable
            ? baseFc * (1 + (ssRatio + perMonthAddRatio) / 100)
            : baseFc * (1 + perMonthAddRatio / 100);
        return {
            month: m.month, year: m.year, base_forecast: baseFc, final_forecast: finalFc,
            trend: f?.trend ?? "STABLE", status: f?.status ?? null, is_actionable: isActionable,
            additional_ratio: perMonthAddRatio, system_ratio: Number(f?.system_ratio ?? 0),
            model_used: f?.model_used ?? null, actual_sales: null,
        };
    });

    const totalForecast = monthly_data.reduce((sum, m) => sum + m.final_forecast, 0);
    const safetyStockQty = ss ? Number(ss.safety_stock_quantity) : 0;

    return {
        fg_id: fg.id, fg_code: fg.code, fg_name: fg.name,
        z_value: Number(fg.forecast_param?.z_value ?? 1.65),
        lead_time: fg.forecast_param?.lead_time ?? 30,
        current_stock: currentStock,
        need_produce: ss ? Number(ss.need_produce) : 0,
        total_forecast: totalForecast,
        safety_stock: safetyStockQty,
        total_demand: totalForecast + safetyStockQty,
        monthly_data,
        safety_stock_summary: ss ? {
            safety_stock_quantity: Number(ss.safety_stock_quantity),
            safety_stock_ratio: Number(ss.safety_stock_ratio),
            mean_absolute_error: Number(ss.mean_absolute_error),
            last_updated: ss.updated_at,
        } : null,
    };
}

export const detail = async (
    fg_id: string, month: number, year: number, horizon = 12,
): Promise<ResponseForecastDTO> => {
    const fg = await prisma.finishGood.findUnique({ where: { id: fg_id }, select: { ...FG_SELECT } });
    if (!fg) throw new NotFoundError("FG tidak ditemukan / tidak aktif");

    const anchorForecast = await prisma.forecast.findFirst({ where: { fg_id, month, year, is_latest: true } });
    if (!anchorForecast) throw new NotFoundError("Forecast untuk periode ini belum di-run");

    const monthsWindow = Array.from({ length: horizon }, (_, i) => shiftMonth(year, month, i));
    const [forecasts, ss, currentStockRows] = await Promise.all([
        prisma.forecast.findMany({
            where: { fg_id, is_latest: true, OR: monthsWindow.map((m) => ({ year: m.year, month: m.month })) },
        }),
        prisma.fGSafetyStock.findFirst({ where: { fg_id, month, year } }),
        prisma.fGStock.groupBy({
            by: ["fg_id"] as ["fg_id"], _sum: { qty: true },
            where: { fg_id, period_month: monthDate(year, month) },
        }),
    ]);

    return buildForecastResponse(fg, monthsWindow, forecasts, ss, Number(currentStockRows[0]?._sum.qty ?? 0));
};

export const updateManual = async (body: UpdateManualForecastRequestDTO, actorEmail: string) => {
    const fg_id = body.fg_id;
    const month = Number(body.month);
    const year = Number(body.year);
    const final_forecast = body.final_forecast !== undefined ? Number(body.final_forecast) : undefined;
    const additional_ratio = body.additional_ratio !== undefined ? Number(body.additional_ratio) : undefined;

    const existing = await prisma.forecast.findFirst({ where: { fg_id, month, year, is_latest: true } });
    if (!existing) throw new NotFoundError("Forecast untuk periode ini belum di-run");
    const ss = await prisma.fGSafetyStock.findFirst({ where: { fg_id, month, year } });

    const resolvedBase = final_forecast ?? Number(existing.base_forecast);
    const resolvedRatio = additional_ratio ?? Number(existing.additional_ratio ?? 0);
    const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
    const resolvedFinal = existing.is_actionable
        ? resolvedBase * (1 + (ssRatio + resolvedRatio) / 100)
        : resolvedBase * (1 + resolvedRatio / 100);

    try {
        await prisma.$transaction(async (tx) => {
            const result = await tx.forecast.updateMany({
                where: { fg_id, month, year, is_latest: true, status: { not: "FINALIZED" } },
                data: {
                    base_forecast: resolvedBase, final_forecast: resolvedFinal,
                    additional_ratio: resolvedRatio, status: "ADJUSTED",
                    trend: trend(resolvedFinal, resolvedBase), adjusted_at: new Date(),
                    updated_by: actorEmail,
                },
            });
            if (result.count === 0) throw new ConflictError(`Periode ${month}/${year} sudah di-finalize, reopen dulu`);

            if (existing.is_actionable) {
                await tx.fGSafetyStock.upsert({
                    where: { fg_id_month_year: { fg_id, month, year } },
                    create: {
                        fg_id, month, year, mean_absolute_error: 0, safety_stock_quantity: 0,
                        safety_stock_ratio: 0, z_value_used: 1.65, additional_ratio: resolvedRatio,
                        need_produce: 0,
                    },
                    update: { additional_ratio: resolvedRatio },
                });
            }
        });
    } catch (err) {
        if (err instanceof ConflictError) throw err;
        if (isPrismaUniqueError(err)) throw new ConflictError("Safety stock periode ini sedang diproses request lain, coba lagi");
        throw err;
    }

    return { message: "Forecast berhasil diperbarui secara manual." };
};

export const upsertSafetyRatio = async (body: UpsertSafetyRatioRequestDTO, actorEmail: string) => {
    const fg_id = body.fg_id;
    const month = Number(body.month);
    const year = Number(body.year);
    const add_ss_ratio = Number(body.add_ss_ratio);

    const existing = await prisma.forecast.findFirst({ where: { fg_id, month, year, is_latest: true } });
    if (!existing) throw new NotFoundError("Forecast untuk periode ini belum di-run");
    const resolvedBase = Number(existing.base_forecast);

    try {
        await prisma.$transaction(async (tx) => {
            const ss = await tx.fGSafetyStock.upsert({
                where: { fg_id_month_year: { fg_id, month, year } },
                create: {
                    fg_id, month, year, mean_absolute_error: 0, safety_stock_quantity: 0,
                    safety_stock_ratio: 0, z_value_used: 1.65, additional_ratio: add_ss_ratio, need_produce: 0,
                },
                update: { additional_ratio: add_ss_ratio },
            });
            const ssRatio = Number(ss.safety_stock_ratio);
            const resolvedFinal = resolvedBase * (1 + (ssRatio + add_ss_ratio) / 100);

            const result = await tx.forecast.updateMany({
                where: { fg_id, month, year, is_latest: true, status: { not: "FINALIZED" } },
                data: { additional_ratio: add_ss_ratio, final_forecast: resolvedFinal, status: "ADJUSTED", updated_by: actorEmail },
            });
            if (result.count === 0) throw new ConflictError(`Periode ${month}/${year} sudah di-finalize, reopen dulu`);
        });
    } catch (err) {
        if (err instanceof ConflictError) throw err;
        if (isPrismaUniqueError(err)) throw new ConflictError("Safety stock periode ini sedang diproses request lain, coba lagi");
        throw err;
    }

    return { message: "Safety ratio berhasil diperbarui." };
};

export const finalize = async (data: FinalizeForecastRequestDTO, actorEmail: string) => {
    const month = Number(data.month);
    const year = Number(data.year);
    const result = await prisma.forecast.updateMany({
        where: { month, year, status: { in: ["DRAFT", "ADJUSTED"] }, is_latest: true },
        data: { status: "FINALIZED", updated_by: actorEmail },
    });
    return { count: result.count };
};

export const deleteByPeriod = async (data: DeleteForecastByPeriodQueryDTO) => {
    const month = Number(data.month);
    const year = Number(data.year);
    const result = await prisma.forecast.deleteMany({ where: { month, year } });
    return { count: result.count };
};

export const resetByFg = async (fg_id: string) => {
    const [forecastResult, safetyStockResult] = await prisma.$transaction([
        prisma.forecast.deleteMany({ where: { fg_id } }),
        prisma.fGSafetyStock.deleteMany({ where: { fg_id } }),
    ]);
    return { forecast: forecastResult.count, safety_stock: safetyStockResult.count };
};

export const getSettingResponse = async (): Promise<ForecastSettingResponseDTO> => {
    const setting = await prisma.$transaction(async (tx) => {
        try {
            return await tx.forecastSetting.upsert({
                where: { id: 1 }, create: { id: 1, use_lead_time: false }, update: {},
            });
        } catch (err) {
            if (isPrismaUniqueError(err)) {
                return await tx.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
            }
            throw err;
        }
    });
    return { use_lead_time: setting.use_lead_time, updated_by: setting.updated_by, updated_at: setting.updated_at };
};

export const updateSetting = async (
    body: ForecastSettingRequestDTO,
    actorEmail: string,
): Promise<ForecastSettingResponseDTO> => {
    const setting = await prisma.$transaction(async (tx) => {
        try {
            return await tx.forecastSetting.upsert({
                where: { id: 1 },
                create: { id: 1, use_lead_time: body.use_lead_time, updated_by: actorEmail },
                update: { use_lead_time: body.use_lead_time, updated_by: actorEmail },
            });
        } catch (err) {
            if (isPrismaUniqueError(err)) {
                return await tx.forecastSetting.update({
                    where: { id: 1 }, data: { use_lead_time: body.use_lead_time, updated_by: actorEmail },
                });
            }
            throw err;
        }
    });
    return { use_lead_time: setting.use_lead_time, updated_by: setting.updated_by, updated_at: setting.updated_at };
};
