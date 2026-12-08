import { randomUUID } from "node:crypto";
import prisma from "../../config/prisma.js";

// Every fixture row carries this prefix: groups in `name`, FG items in `sku`, channels in `code`.
export const FG_FIXTURE_PREFIX = "itfg";

type Role = "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE";
type Status = "ACTIVE" | "DISCONTINUE" | "NEW_LAUNCHING";

// `code` is the item SKU. The slug of a member is built by the service from `name` (BR14).
export type FgSpec = {
    code: string;
    name?: string;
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
    await prisma.$executeRaw`ANALYZE items, finish_goods, finish_good_forecast_params, forecast_groups`;
}

// One category, unit, and size for every fixture item (items.category_id, unit_id, and size_id are required for FG).
async function itemRefs(): Promise<{ category_id: number; unit_id: number; size_id: number }> {
    const [category, unit, size] = await Promise.all([
        prisma.itemCategory.upsert({
            where: { slug: `${FG_FIXTURE_PREFIX}-kategori` }, create: { slug: `${FG_FIXTURE_PREFIX}-kategori`, name: `${FG_FIXTURE_PREFIX} kategori` }, update: {},
        }),
        prisma.unit.upsert({
            where: { slug: `${FG_FIXTURE_PREFIX}-unit` }, create: { slug: `${FG_FIXTURE_PREFIX}-unit`, name: `${FG_FIXTURE_PREFIX} unit` }, update: {},
        }),
        prisma.finishGoodSize.upsert({ where: { size: 9902 }, create: { size: 9902 }, update: {} }),
    ]);
    return { category_id: category.id, unit_id: unit.id, size_id: size.id };
};

export const createGroup = (name: string) =>
    prisma.forecastGroup.create({ data: { name, name_key: name.toLowerCase() } });

export const createChannel = (code: string) =>
    prisma.issuanceChannel.create({ data: { code: `${FG_FIXTURE_PREFIX}-${code}`, name: code, created_by: "fixture@test.local" } });

// One bulk insert per table (D09). Each spec is an FG item. A spec with no group and no role gets no param row.
export async function createFgs(specs: FgSpec[]): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    const refs = await itemRefs();
    for (let from = 0; from < specs.length; from += CHUNK) {
        const chunk = specs.slice(from, from + CHUNK);
        const rows = chunk.map((spec) => {
            const id = randomUUID();
            ids.set(spec.code, id);
            return {
                id, sku: spec.code, type: "FG" as const, name: spec.name ?? spec.code, ...refs, gender: "WOMEN" as const,
                status: spec.status ?? "ACTIVE", deleted_at: spec.deleted ? new Date() : null, updated_by: "fixture@test.local",
            };
        });
        await prisma.item.createMany({ data: rows });
        const params = chunk
            .filter((spec) => spec.groupId !== undefined || spec.role !== undefined)
            .map((spec) => ({
                item_id: ids.get(spec.code)!, item_type: "FG" as const, forecast_group_id: spec.groupId ?? null, forecast_role: spec.role ?? null,
            }));
        if (params.length > 0) await prisma.finishGoodForecastParam.createMany({ data: params });
    }
    if (specs.length >= SEED_ROWS_NEEDING_ANALYZE) await analyzeForecastGroupFixtures();
    return ids;
}

/** An old FG member: a param row with `fg_id` and a group, no `item_id` (AC20c). Cleanup removes it with its FG. */
export async function createOldFgMember(code: string, groupId: string): Promise<void> {
    const fg = await prisma.finishGood.create({ data: { code, name: code, slug: `${FG_FIXTURE_PREFIX}-old-${code.toLowerCase()}` } });
    await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, forecast_group_id: groupId, forecast_role: "MAIN_BOTTLE" } });
}

export const addIssuance = (fgId: string, channelId: number, year: number, month: number, qty: number) =>
    prisma.itemIssuance.create({ data: { item_id: fgId, item_type: "FG", channel_id: channelId, year, month, qty, created_by: "fixture@test.local" } });

export async function cleanupForecastGroupFixtures(): Promise<void> {
    await prisma.prodevProjection.deleteMany({ where: { forecast_group: { name: { startsWith: FG_FIXTURE_PREFIX } } } });
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: FG_FIXTURE_PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: FG_FIXTURE_PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: FG_FIXTURE_PREFIX } } });
    await prisma.forecastGroup.deleteMany({ where: { name: { startsWith: FG_FIXTURE_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: FG_FIXTURE_PREFIX } } });
}
