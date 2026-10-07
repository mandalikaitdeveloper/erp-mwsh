import prisma from "../../../config/prisma.js";

export const HIST_FG_PREFIX = "HIST-FG-";
export const HIST_OTHERS_FG_PREFIX = "HIST-OG-";
export const HIST_RM_PREFIX = "HIST-RM-";
export const HIST_RM_OTHERS_PREFIX = "HIST-RO-";
export const HIST_ACTOR = "history-test@test.local";
export const HIST_YEAR = 2098;
export const HIST_MONTH = 10;

export async function cleanupHistoryFixtures(): Promise<void> {
    await prisma.forecastArchive.deleteMany({ where: { year: HIST_YEAR } });
    await prisma.forecastPeriodGate.deleteMany({ where: { year: HIST_YEAR } });
    await prisma.forecast.deleteMany({
        where: { fg: { code: { startsWith: HIST_FG_PREFIX } } },
    });
    await prisma.forecast.deleteMany({
        where: { fg: { code: { startsWith: HIST_OTHERS_FG_PREFIX } } },
    });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: HIST_FG_PREFIX } } } });
    await prisma.fGIssuance.deleteMany({
        where: { fg: { code: { startsWith: HIST_FG_PREFIX } } },
    });
    await prisma.finishGoodForecastParam.deleteMany({
        where: { fg: { code: { startsWith: HIST_FG_PREFIX } } },
    });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: HIST_FG_PREFIX } } });
    await prisma.finishGood.deleteMany({
        where: { code: { startsWith: HIST_OTHERS_FG_PREFIX } },
    });
    await prisma.rMForecast.deleteMany({
        where: { rm: { slug: { startsWith: HIST_RM_PREFIX.toLowerCase() } } },
    });
    await prisma.rMNeedOverride.deleteMany({
        where: { rm: { slug: { startsWith: HIST_RM_PREFIX.toLowerCase() } } },
    });
    await prisma.rawMaterialForecastParam.deleteMany({
        where: { rm: { slug: { startsWith: HIST_RM_PREFIX.toLowerCase() } } },
    });
    await prisma.rawMaterial.deleteMany({
        where: { slug: { startsWith: HIST_RM_PREFIX.toLowerCase() } },
    });
    await prisma.rawMaterial.deleteMany({
        where: { slug: { startsWith: HIST_RM_OTHERS_PREFIX.toLowerCase() } },
    });
}

export async function ensureForecastSetting(): Promise<void> {
    await prisma.forecastSetting.upsert({
        where: { id: 1 },
        update: {},
        create: { id: 1 },
    });
}

export async function seedGeneralFg(
    suffix: string,
): Promise<{ id: string; code: string; slug: string }> {
    return prisma.finishGood.create({
        data: {
            code: `${HIST_FG_PREFIX}${suffix}`,
            slug: `${HIST_FG_PREFIX}${suffix}`.toLowerCase(),
            name: `History FG ${suffix}`,
            status: "ACTIVE",
            updated_by: HIST_ACTOR,
        },
    });
}

export async function seedOthersFg(
    suffix: string,
): Promise<{ id: string; code: string; slug: string }> {
    return prisma.finishGood.create({
        data: {
            code: `${HIST_OTHERS_FG_PREFIX}${suffix}`,
            slug: `${HIST_OTHERS_FG_PREFIX}${suffix}`.toLowerCase(),
            name: `History Others ${suffix}`,
            status: "ACTIVE",
            is_others: true,
            updated_by: HIST_ACTOR,
        },
    });
}

export async function seedForecastRow(
    fg_id: string,
    year: number,
    month: number,
    need_produce: number,
): Promise<void> {
    await prisma.forecast.create({
        data: {
            fg_id,
            year,
            month,
            base_forecast: need_produce,
            final_forecast: need_produce,
            need_produce,
            status: "DRAFT",
            forecast_for: new Date(Date.UTC(year, month - 1, 1)),
            generated_in: new Date(Date.UTC(year, month - 2, 1)),
        },
    });
}

export async function seedRegularRm(
    suffix: string,
): Promise<{ id: string; slug: string; name: string }> {
    return prisma.rawMaterial.create({
        data: {
            slug: `${HIST_RM_PREFIX}${suffix}`.toLowerCase(),
            name: `History RM ${suffix}`,
            is_others: false,
            updated_by: HIST_ACTOR,
        },
    });
}

export async function seedOthersRm(
    suffix: string,
): Promise<{ id: string; slug: string; name: string }> {
    return prisma.rawMaterial.create({
        data: {
            slug: `${HIST_RM_OTHERS_PREFIX}${suffix}`.toLowerCase(),
            name: `History Others RM ${suffix}`,
            is_others: true,
            updated_by: HIST_ACTOR,
        },
    });
}
