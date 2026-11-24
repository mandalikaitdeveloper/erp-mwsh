import { randomUUID } from "node:crypto";
import prisma from "../../config/prisma.js";

// Every fixture row carries this prefix: groups in `name`, FG in `slug`, channels in `code`.
export const FG_FIXTURE_PREFIX = "itfg";

type Role = "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE";
type Status = "PENDING" | "ACTIVE" | "FAVOURITE" | "DISCONTINUE" | "NEW_LAUNCHING";

export type FgSpec = {
    code: string;
    name?: string;
    slug?: string;
    status?: Status;
    groupId?: string | null;
    role?: Role | null;
    deleted?: boolean;
};

const CHUNK = 2000;

// A seed at or above this size needs fresh planner statistics before the service reads it (BR2).
const SEED_ROWS_NEEDING_ANALYZE = 500;

// BR2: `resetDatabase()` leaves the statistics of empty tables, and autovacuum has not analyzed the
// bulk insert yet. The member read then estimates one live FG and scans every finish_good once per
// group instead of the forecast_group_id index. Measured 2026-11-24 on 25 groups of 500: 906 ms and
// 1,258,257 buffer hits before ANALYZE, 48 ms and 60,774 after. Under the load of the parallel suite
// the slow plan passes the 5 s statement guard of the service.
export async function analyzeForecastGroupFixtures(): Promise<void> {
    await prisma.$executeRaw`ANALYZE finish_goods, finish_good_forecast_params, forecast_groups`;
}

export const createGroup = (name: string) =>
    prisma.forecastGroup.create({ data: { name, name_key: name.toLowerCase() } });

export const createChannel = (code: string) =>
    prisma.issuanceChannel.create({ data: { code: `${FG_FIXTURE_PREFIX}-${code}`, name: code, created_by: "fixture@test.local" } });

// One bulk insert per table (D09). A spec with no group and no role gets no param row.
export async function createFgs(specs: FgSpec[]): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    for (let from = 0; from < specs.length; from += CHUNK) {
        const chunk = specs.slice(from, from + CHUNK);
        const rows = chunk.map((spec) => {
            const id = randomUUID();
            ids.set(spec.code, id);
            return {
                id, code: spec.code, name: spec.name ?? spec.code,
                slug: spec.slug ?? `${FG_FIXTURE_PREFIX}-${spec.code.toLowerCase()}`,
                status: spec.status ?? "ACTIVE",
                deleted_at: spec.deleted ? new Date() : null,
            };
        });
        await prisma.finishGood.createMany({ data: rows });
        const params = chunk
            .filter((spec) => spec.groupId !== undefined || spec.role !== undefined)
            .map((spec) => ({ fg_id: ids.get(spec.code)!, forecast_group_id: spec.groupId ?? null, forecast_role: spec.role ?? null }));
        if (params.length > 0) await prisma.finishGoodForecastParam.createMany({ data: params });
    }
    if (specs.length >= SEED_ROWS_NEEDING_ANALYZE) await analyzeForecastGroupFixtures();
    return ids;
}

export const addIssuance = (fgId: string, channelId: number, year: number, month: number, qty: number) =>
    prisma.fGIssuance.create({ data: { fg_id: fgId, channel_id: channelId, year, month, qty, created_by: "fixture@test.local" } });

export async function cleanupForecastGroupFixtures(): Promise<void> {
    await prisma.prodevProjection.deleteMany({ where: { forecast_group: { name: { startsWith: FG_FIXTURE_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: FG_FIXTURE_PREFIX } } });
    await prisma.forecastGroup.deleteMany({ where: { name: { startsWith: FG_FIXTURE_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: FG_FIXTURE_PREFIX } } });
}
