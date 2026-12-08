import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
    FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
    WAREHOUSE_SAFETY_DEFAULTS,
    type WarehouseSafetyDTO,
} from "@erp/shared/forecast/settings/settings.schema";
import prisma from "../../../config/prisma.js";
import {
    confirmBootstrap,
    createGroup,
    deleteGroup,
    getGlobalSettings,
    getGroup,
    getPercentages,
    listItemOptions,
    listGroups,
    listHistory,
    previewBootstrap,
    updateForecastHorizon,
    updateGlobalSettings,
    updateGroup,
    updatePercentages,
    clearHistory,
} from "../../../modules/application/forecast/settings/settings.service.js";

import { concurrentPercentageSaves } from "./settings.race-fixture.js";

const PREFIX = "FG-SET-SVC-";
const OTHER_GROUP = "FG-SET-OTHER-GROUP";
const ACTOR = "forecast-settings-service@test.local";
const ALL_PERMISSIONS = {
    canManageStructure: true,
    canManageAcuan: true,
    canManageEdar: true,
};
const createdSizeIds = new Set<number>();
const createdCategoryIds = new Set<number>();

async function cleanup(): Promise<void> {
    await prisma.forecastConfigHistory.deleteMany({ where: { actor_email: ACTOR } });
    await prisma.forecastPercentage.deleteMany({ where: { year: { in: [2096, 2097, 2098] } } });
    await prisma.finishGoodForecastParam.updateMany({
        where: { item: { sku: { startsWith: PREFIX } } },
        data: { forecast_group_id: null, forecast_role: null },
    });
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: PREFIX } } });
    await prisma.forecastGroup.deleteMany({ where: { name_key: OTHER_GROUP.toLowerCase() } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: "fg-set-svc-" } } });
    if (createdCategoryIds.size > 0) {
        await prisma.itemCategory.deleteMany({
            where: { id: { in: [...createdCategoryIds] } },
        });
        createdCategoryIds.clear();
    }
    if (createdSizeIds.size > 0) {
        await prisma.finishGoodSize.deleteMany({
            where: { id: { in: [...createdSizeIds] } },
        });
        createdSizeIds.clear();
    }
    // The RM run tests of the same worker read the margin: restore the migration default (BR8).
    await prisma.forecastSetting.updateMany({
        where: { id: 1 },
        data: {
            auto_switch_margin: FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
            // The scope tests change the six columns: restore the deploy defaults (data.md → Changed table).
            warehouse_safety_top6_percentage: WAREHOUSE_SAFETY_DEFAULTS.top6.percentage,
            warehouse_safety_top6_sales_window_months: WAREHOUSE_SAFETY_DEFAULTS.top6.sales_window_months,
            warehouse_safety_top6_application_months: WAREHOUSE_SAFETY_DEFAULTS.top6.application_months,
            warehouse_safety_others_percentage: WAREHOUSE_SAFETY_DEFAULTS.others.percentage,
            warehouse_safety_others_sales_window_months: WAREHOUSE_SAFETY_DEFAULTS.others.sales_window_months,
            warehouse_safety_others_application_months: WAREHOUSE_SAFETY_DEFAULTS.others.application_months,
        },
    });
}

// An FG item with its parameter row keyed by item_id (S8). A group member is an FG item, never an old FG.
async function createFg(
    suffix: string,
    options: {
        edar?: number;
        acuan?: number | null;
        status?: "ACTIVE" | "NEW_LAUNCHING" | "DISCONTINUE";
        deleted?: boolean;
        isOthers?: boolean;
        category?: string;
        size?: number;
    } = {},
) {
    const categorySlug = `fg-set-svc-${options.category ?? suffix.toLowerCase()}`;
    const existingCategory = await prisma.itemCategory.findUnique({
        where: { slug: categorySlug },
        select: { id: true },
    });
    const category = await prisma.itemCategory.upsert({
        where: { slug: categorySlug },
        create: { slug: categorySlug, name: options.category ?? "EDP" },
        update: {},
    });
    if (!existingCategory) createdCategoryIds.add(category.id);
    const unit = await prisma.unit.upsert({
        where: { slug: "fg-set-svc-unit" },
        create: { slug: "fg-set-svc-unit", name: "FG SET SVC UNIT" },
        update: {},
    });
    const sizeValue = options.size ?? 9700 + suffix.charCodeAt(0);
    const existingSize = await prisma.finishGoodSize.findUnique({
        where: { size: sizeValue },
        select: { id: true },
    });
    const size = await prisma.finishGoodSize.upsert({
        where: { size: sizeValue },
        create: { size: sizeValue },
        update: {},
    });
    if (!existingSize) createdSizeIds.add(size.id);
    const item = await prisma.item.create({
        data: {
            sku: `${PREFIX}${suffix}`,
            type: "FG",
            name: `${PREFIX}${suffix} 100`,
            status: options.status ?? "ACTIVE",
            deleted_at: options.deleted ? new Date() : null,
            is_others: options.isOthers ?? false,
            category_id: category.id,
            unit_id: unit.id,
            size_id: size.id,
            gender: "WOMEN",
            updated_by: ACTOR,
        },
    });
    await prisma.finishGoodForecastParam.create({
        data: {
            item_id: item.id,
            item_type: "FG",
            distribution_percentage: options.edar ?? 40,
            reference_distribution_percentage: options.acuan,
            safety_percentage: 25,
            z_value: 1.8,
            lead_time: 17,
        },
    });
    return item;
}

beforeEach(cleanup);
afterEach(cleanup);

describe("forecast settings global service", () => {
    test("keeps concurrent singleton first writes complete", async () => {
        await prisma.forecastConfigHistory.deleteMany({
            where: { actor_email: ACTOR, entity_type: "SETTINGS" },
        });
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });

        const first = {
            forecast_method: "MODEL" as const,
            use_lead_time: true,
            sales_history_months: 2,
            safety_window_months: 3,
        };
        const second = {
            forecast_method: "MODEL" as const,
            use_lead_time: false,
            sales_history_months: 7,
            safety_window_months: 8,
        };

        const results = await Promise.allSettled([
            updateGlobalSettings({ ...first, warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS }, ACTOR),
            updateGlobalSettings({ ...second, warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS }, ACTOR),
        ]);

        expect(results.every((result) => result.status === "fulfilled")).toBe(true);
        const persisted = await getGlobalSettings();
        expect(persisted.forecast_method).toBe("MODEL");
        expect([first, second]).toContainEqual({
            forecast_method: "MODEL",
            use_lead_time: persisted.use_lead_time,
            sales_history_months: persisted.sales_history_months,
            safety_window_months: persisted.safety_window_months,
        });
        expect(await prisma.forecastSetting.count({ where: { id: 1 } })).toBe(1);
        expect(await prisma.forecastConfigHistory.count({
            where: { actor_email: ACTOR, entity_type: "SETTINGS" },
        })).toBe(2);
    });

    test("persists every global field and writes typed history atomically", async () => {
        const current = await getGlobalSettings();
        const salesHistory = current.sales_history_months === 8 ? 7 : 8;
        const safetyWindow = current.safety_window_months === 9 ? 10 : 9;
        const updated = await updateGlobalSettings(
            {
                forecast_method: "MODEL",
                use_lead_time: true,
                sales_history_months: salesHistory,
                safety_window_months: safetyWindow,
                warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS,
            },
            ACTOR,
        );

        expect(updated).toMatchObject({
            forecast_method: "MODEL",
            use_lead_time: true,
            sales_history_months: salesHistory,
            safety_window_months: safetyWindow,
            updated_by: ACTOR,
        });
        expect(await getGlobalSettings()).toMatchObject(updated);
        const history = await prisma.forecastConfigHistory.findFirst({
            where: { actor_email: ACTOR, entity_type: "SETTINGS" },
        });
        expect(history?.action).toBe("UPDATE");
        expect(history?.after).toMatchObject({ kind: "SETTINGS", sales_history_months: salesHistory });
    });

    test("applies schema defaults when direct service call omits auto metric fields", async () => {
        const updated = await updateGlobalSettings(
            {
                forecast_method: "MODEL",
                use_lead_time: false,
                sales_history_months: 5,
                safety_window_months: 6,
                warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS,
            },
            ACTOR,
        );

        expect(updated).toMatchObject({
            fg_forecast_active: true,
            auto_selection_metric: "MAE",
            auto_mape_threshold: null,
        });
        expect(await getGlobalSettings()).toMatchObject({
            fg_forecast_active: true,
            auto_selection_metric: "MAE",
            auto_mape_threshold: null,
        });
    });

    test("derives auto metric and threshold persistence from fg forecast active state", async () => {
        const withThreshold = await updateGlobalSettings(
            {
                forecast_method: "MODEL",
                use_lead_time: true,
                sales_history_months: 3,
                safety_window_months: 4,
                fg_forecast_active: false,
                auto_selection_metric: "MAE",
                auto_mape_threshold: 15.5,
                warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS,
            },
            ACTOR,
        );
        expect(withThreshold.fg_forecast_active).toBe(false);
        expect(withThreshold.auto_selection_metric).toBe("MAPE");
        expect(withThreshold.auto_mape_threshold).toBe(15.5);

        const history = await prisma.forecastConfigHistory.findFirst({
            where: { actor_email: ACTOR, entity_type: "SETTINGS" },
            orderBy: { id: "desc" },
        });
        expect(history?.after).toMatchObject({
            kind: "SETTINGS",
            fg_forecast_active: false,
            auto_selection_metric: "MAPE",
            auto_mape_threshold: 15.5,
        });

        const cleared = await updateGlobalSettings(
            {
                forecast_method: "MODEL",
                use_lead_time: true,
                sales_history_months: 3,
                safety_window_months: 4,
                fg_forecast_active: true,
                auto_selection_metric: "MAPE",
                auto_mape_threshold: null,
                warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS,
            },
            ACTOR,
        );
        expect(cleared.fg_forecast_active).toBe(true);
        expect(cleared.auto_selection_metric).toBe("MAE");
        expect(cleared.auto_mape_threshold).toBeNull();
        expect(await getGlobalSettings()).toMatchObject(cleared);

        const activeHistory = await prisma.forecastConfigHistory.findFirst({
            where: { actor_email: ACTOR, entity_type: "SETTINGS" },
            orderBy: { id: "desc" },
        });
        expect(activeHistory?.after).toMatchObject({
            kind: "SETTINGS",
            fg_forecast_active: true,
            auto_selection_metric: "MAE",
            auto_mape_threshold: null,
        });
    });
});

describe("forecast settings warehouse safety scopes (BR10, D14)", () => {
    const base = {
        forecast_method: "MODEL" as const,
        use_lead_time: false,
        sales_history_months: 3,
        safety_window_months: 4,
    };
    const scopes = (top6: Partial<WarehouseSafetyDTO["top6"]> = {}, others: Partial<WarehouseSafetyDTO["others"]> = {}): WarehouseSafetyDTO => ({
        top6: { ...WAREHOUSE_SAFETY_DEFAULTS.top6, ...top6 },
        others: { ...WAREHOUSE_SAFETY_DEFAULTS.others, ...others },
    });
    const settingsHistory = () =>
        prisma.forecastConfigHistory.findMany({
            where: { actor_email: ACTOR, entity_type: "SETTINGS" },
            orderBy: { id: "desc" },
        });
    const warehouseSafetyOf = (snapshot: unknown) => (snapshot as { warehouse_safety?: WarehouseSafetyDTO } | null)?.warehouse_safety;
    const othersPercentageOf = (snapshot: unknown) => warehouseSafetyOf(snapshot)?.others.percentage;

    test("writes the six scope columns, fills both response fields, and keeps the old column untouched", async () => {
        const sent = scopes({ percentage: 10, sales_window_months: 2, application_months: 5 }, { percentage: 30, sales_window_months: 4, application_months: 2 });

        const result = await updateGlobalSettings({ ...base, warehouse_safety: sent }, ACTOR);

        expect(result.warehouse_safety).toEqual(sent);
        expect(result).not.toHaveProperty("warehouse_safety_stock_percentage");
        const row = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
        expect(row).toMatchObject({
            warehouse_safety_top6_percentage: 10,
            warehouse_safety_top6_sales_window_months: 2,
            warehouse_safety_top6_application_months: 5,
            warehouse_safety_others_percentage: 30,
            warehouse_safety_others_sales_window_months: 4,
            warehouse_safety_others_application_months: 2,
        });
        const history = await settingsHistory();
        expect(history).toHaveLength(1);
        expect(warehouseSafetyOf(history[0]?.before)).toEqual(WAREHOUSE_SAFETY_DEFAULTS);
        expect(warehouseSafetyOf(history[0]?.after)).toEqual(sent);
    });

    test("AB3: a body without warehouse_safety throws and the stored scopes stay", async () => {
        const stored = scopes({ percentage: 30 }, { percentage: 20 });
        await updateGlobalSettings({ ...base, warehouse_safety: stored }, ACTOR);
        const history = (await settingsHistory()).length;
        const oldClientBody = { ...base, use_lead_time: true, warehouse_safety_stock_percentage: 60 };

        // The old field is not part of the type any more: the cast stands for an old client body.
        await expect(updateGlobalSettings(oldClientBody as unknown as Parameters<typeof updateGlobalSettings>[0], ACTOR)).rejects.toThrow();

        const row = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
        expect(row.warehouse_safety_top6_percentage).toBe(30);
        expect(row.warehouse_safety_others_percentage).toBe(20);
        expect(row.use_lead_time).toBe(false);
        expect(await settingsHistory()).toHaveLength(history);
    });

    test("a no-op save writes no history row (AC21)", async () => {
        const same = { ...base, warehouse_safety: scopes({ percentage: 40 }, { percentage: 20 }) };
        await updateGlobalSettings(same, ACTOR);
        const before = await settingsHistory();

        await updateGlobalSettings(same, ACTOR);

        expect(await settingsHistory()).toHaveLength(before.length);
    });

    // The route test carries the AC22 label and the full case (horizon 6).
    test("a horizon save keeps the six columns and returns warehouse_safety", async () => {
        const stored = scopes({ percentage: 30 }, { percentage: 20 });
        await updateGlobalSettings({ ...base, warehouse_safety: stored }, ACTOR);

        const result = await updateForecastHorizon({ fg_horizon_months: 7 }, ACTOR);

        expect(result.fg_horizon_months).toBe(7);
        expect(result.warehouse_safety).toEqual(stored);
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_horizon_months: 4 } });
    });

    test("two parallel saves on an empty table give defaults → x → y with both saves applied (AC28)", async () => {
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });

        const results = await Promise.allSettled([
            updateGlobalSettings({ ...base, warehouse_safety: scopes({}, { percentage: 30 }) }, ACTOR),
            updateGlobalSettings({ ...base, warehouse_safety: scopes({}, { percentage: 40 }) }, ACTOR),
        ]);

        expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        expect(await prisma.forecastSetting.count()).toBe(1);
        const history = await settingsHistory();
        expect(history).toHaveLength(2);
        const [newer, older] = history;
        expect(warehouseSafetyOf(older?.before)).toEqual(WAREHOUSE_SAFETY_DEFAULTS);
        expect(warehouseSafetyOf(newer?.before)).toEqual(warehouseSafetyOf(older?.after));
        expect([othersPercentageOf(older?.after), othersPercentageOf(newer?.after)].sort((a, b) => Number(a) - Number(b))).toEqual([30, 40]);
        const row = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
        expect(row.warehouse_safety_others_percentage).toBe(Number(othersPercentageOf(newer?.after)));
    });

    test("a GET and a PUT on an empty table both succeed while another writer inserts the row (D12, D14)", async () => {
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        let release = () => {};
        let ready = () => {};
        const released = new Promise<void>((resolve) => { release = resolve; });
        const inserted = new Promise<void>((resolve) => { ready = resolve; });
        // The barrier holds an uncommitted singleton insert. Both readers see an empty table first,
        // then wait on the unique index; the commit makes the old get-or-create hit P2002.
        const barrier = prisma.$transaction(async (tx) => {
            await tx.$executeRaw`INSERT INTO "forecast_settings" ("id", "updated_at") VALUES (1, NOW() AT TIME ZONE 'UTC')`;
            ready();
            await released;
        }, { timeout: 10000 });
        let pending: Promise<PromiseSettledResult<unknown>[]> = Promise.resolve([]);
        let results: PromiseSettledResult<unknown>[] = [];
        try {
            await Promise.race([inserted, barrier.then(() => { throw new Error("barrier ended before the insert"); })]);
            // The promises start here and stay outside the assertions: the finally below always awaits them (T06, T07).
            pending = Promise.allSettled([
                getGlobalSettings(),
                updateGlobalSettings({ ...base, warehouse_safety: scopes({}, { percentage: 30 }) }, ACTOR),
            ]);
            const deadline = Date.now() + 3000;
            let waiting = 0;
            while (Date.now() < deadline && waiting < 2) {
                const rows = await prisma.$queryRaw<Array<{ count: number }>>`
                    SELECT COUNT(*)::int AS count FROM pg_stat_activity
                    WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%forecast_settings%'
                `;
                waiting = rows[0]?.count ?? 0;
                if (waiting < 2) await Bun.sleep(5);
            }
            expect(waiting).toBe(2);
            release();
            await barrier;
            results = await pending;
        } finally {
            // Release the barrier and settle both operations before afterEach restores the fixture.
            release();
            await barrier.catch(() => undefined);
            await pending;
        }

        expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        expect(await prisma.forecastSetting.count()).toBe(1);
        const row = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
        expect(row.warehouse_safety_others_percentage).toBe(30);
    });

    test("lists the history by id, newest insert first, also when created_at disagrees", async () => {
        const first = await prisma.forecastConfigHistory.create({
            data: { entity_type: "SETTINGS", entity_id: "1", action: "UPDATE", actor_email: ACTOR, created_at: new Date("2095-06-01T12:00:00Z") },
        });
        const second = await prisma.forecastConfigHistory.create({
            data: { entity_type: "SETTINGS", entity_id: "1", action: "UPDATE", actor_email: ACTOR, created_at: new Date("2095-06-01T11:00:00Z") },
        });

        const page = await listHistory({ entity_type: "SETTINGS", actor: ACTOR, page: 1, take: 10 });

        expect(page.items.map((row) => row.id)).toEqual([second.id, first.id]);
    });
});

describe("forecast settings auto switch margin (BR8)", () => {
    // RM mode: the margin applies to the Auto pick when FG Forecast is inactive.
    const rmModeBody = {
        forecast_method: "MODEL" as const,
        use_lead_time: false,
        sales_history_months: 3,
        safety_window_months: 4,
        fg_forecast_active: false,
        warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS,
    };
    const storedMargin = async (): Promise<number> => {
        const row = await prisma.forecastSetting.findUniqueOrThrow({
            where: { id: 1 },
            select: { auto_switch_margin: true },
        });
        return Number(row.auto_switch_margin);
    };

    test("saves the margin and returns it as a number", async () => {
        const saved = await updateGlobalSettings({ ...rmModeBody, auto_switch_margin: 7.25 }, ACTOR);

        expect(saved.auto_switch_margin).toBe(7.25);
        expect(await storedMargin()).toBe(7.25);
        expect((await getGlobalSettings()).auto_switch_margin).toBe(7.25);
    });

    test("AC25: keeps the stored margin when the request has no auto_switch_margin", async () => {
        await updateGlobalSettings({ ...rmModeBody, auto_switch_margin: 7 }, ACTOR);

        const saved = await updateGlobalSettings({ ...rmModeBody, use_lead_time: true }, ACTOR);

        expect(saved.auto_switch_margin).toBe(7);
        expect(await storedMargin()).toBe(7);
        const history = await prisma.forecastConfigHistory.findFirst({
            where: { actor_email: ACTOR, entity_type: "SETTINGS" },
            orderBy: { id: "desc" },
        });
        expect(history?.before).toMatchObject({ kind: "SETTINGS", use_lead_time: false, auto_switch_margin: 7 });
        expect(history?.after).toMatchObject({ kind: "SETTINGS", use_lead_time: true, auto_switch_margin: 7 });
    });

    test("AC26: records a margin-only change in the history snapshot, before and after", async () => {
        await updateGlobalSettings({ ...rmModeBody, auto_switch_margin: 2 }, ACTOR);
        await prisma.forecastConfigHistory.deleteMany({ where: { actor_email: ACTOR } });

        await updateGlobalSettings({ ...rmModeBody, auto_switch_margin: 3 }, ACTOR);

        const history = await prisma.forecastConfigHistory.findMany({
            where: { actor_email: ACTOR, entity_type: "SETTINGS" },
        });
        expect(history).toHaveLength(1);
        expect(history[0]?.before).toMatchObject({ kind: "SETTINGS", auto_switch_margin: 2 });
        expect(history[0]?.after).toMatchObject({ kind: "SETTINGS", auto_switch_margin: 3 });
    });

    test("leaves the internal model_decisions_since out of the PUT and GET responses", async () => {
        const saved = await updateGlobalSettings(rmModeBody, ACTOR);
        const read = await getGlobalSettings();

        expect(saved).not.toHaveProperty("model_decisions_since");
        expect(read).not.toHaveProperty("model_decisions_since");
    });
});

describe("forecast settings group aggregate", () => {
    test("initializes only null ACUAN, enforces persisted-diff permissions, and retains parameters on delete", async () => {
        const nullAcuan = await createFg("GROUP-A", { edar: 45, acuan: null });
        const zeroAcuan = await createFg("GROUP-B", { edar: 55, acuan: 0 });
        const data = {
            name: `${PREFIX}GROUP`,
            members: [
                {
                    item_id: nullAcuan.id,
                    role: "MAIN_BOTTLE" as const,
                 reference_distribution_percentage: 35,
                    distribution_percentage: 45,
                    safety_percentage: 25,
                },
                {
                    item_id: zeroAcuan.id,
                    role: "SINGLE" as const,
                    reference_distribution_percentage: 0,
                    distribution_percentage: 55,
                    safety_percentage: 25,
                },
            ],
        };

        await expect(
            createGroup(
                data,
                { ...ALL_PERMISSIONS, canManageAcuan: false },
                ACTOR,
            ),
        ).rejects.toMatchObject({ statusCode: 403 });
        expect((await prisma.forecastGroup.count({ where: { name_key: { startsWith: PREFIX } } }))).toBe(0);

        const group = await createGroup(data, ALL_PERMISSIONS, ACTOR);
        // Member order is not part of the contract: compare by FG.
        const referenceOf = (itemId: string) => group.members.find((member) => member.item_id === itemId)?.reference_distribution_percentage;
        expect([referenceOf(nullAcuan.id), referenceOf(zeroAcuan.id)]).toEqual([35, 0]);
        expect(group.members).toHaveLength(2);
        // #137: a group from another test file can sort first; this one is newer and outside PREFIX.
        await prisma.forecastGroup.create({
            data: { name: OTHER_GROUP, name_key: OTHER_GROUP.toLowerCase(), updated_at: new Date(Date.now() + 60_000) },
        });
        expect((await listGroups({ page: 1, take: 25, search: PREFIX })).items[0]).toMatchObject({
            id: group.id,
            member_count: 2,
             totals: { edar: 100, acuan: 35 },
        });

        const edited = await updateGroup(
            group.id,
            {
                ...data,
                version: group.version,
                members: data.members.map((member) =>
                    member.item_id === nullAcuan.id
                        ? {
                              ...member,
                              reference_distribution_percentage: 35,
                              distribution_percentage: 50,
                          }
                        : member,
                ),
            },
            ALL_PERMISSIONS,
            ACTOR,
        );
        expect(
            edited.members.find((member) => member.item_id === nullAcuan.id),
        ).toMatchObject({
            reference_distribution_percentage: 35,
            distribution_percentage: 50,
        });

        await expect(
            updateGroup(
                edited.id,
                { ...data, version: edited.version, name: `${PREFIX}RENAMED` },
                { ...ALL_PERMISSIONS, canManageStructure: false },
                ACTOR,
            ),
        ).rejects.toMatchObject({ statusCode: 403 });

        await deleteGroup(edited.id, ACTOR);
        const retained = await prisma.finishGoodForecastParam.findUniqueOrThrow({
            where: { item_id: nullAcuan.id },
        });
        expect(retained).toMatchObject({
            forecast_group_id: null,
            forecast_role: null,
            lead_time: 17,
        });
        expect(Number(retained.distribution_percentage)).toBe(50);
        expect(Number(retained.reference_distribution_percentage)).toBe(35);
        expect(Number(retained.safety_percentage)).toBe(25);
        expect(Number(retained.z_value)).toBe(1.8);
    });

    test("rejects stale aggregate versions", async () => {
        const first = await createFg("STALE-A", { edar: 50, acuan: 50 });
        const second = await createFg("STALE-B", { edar: 50, acuan: 50 });
        const group = await createGroup(
            {
                name: `${PREFIX}STALE`,
                members: [
                    { item_id: first.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20 },
                    { item_id: second.id, role: "VIAL", reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20 },
                ],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );
        await expect(
            updateGroup(
                group.id,
                {
                    name: group.name,
                    version: group.version - 1,
                    members: group.members.map((member) => ({
                        item_id: member.item_id,
                        role: member.role,
                        reference_distribution_percentage: member.reference_distribution_percentage,
                        distribution_percentage: member.distribution_percentage,
                        safety_percentage: member.safety_percentage,
                    })),
                },
                ALL_PERMISSIONS,
                ACTOR,
            ),
        ).rejects.toMatchObject({ statusCode: 409 });

        expect((await getGroup(group.id)).version).toBe(group.version);
    });

    test("allows exactly one concurrent update for the same aggregate version", async () => {
        const fg = await createFg("VERSION-RACE", { edar: 100, acuan: 100 });
        const group = await createGroup(
            {
                name: `${PREFIX}VERSION-RACE`,
                members: [{ item_id: fg.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );
        const update = (name: string) => updateGroup(
            group.id,
            {
                name,
                version: group.version,
                members: group.members.map((member) => ({
                    item_id: member.item_id,
                    role: member.role,
                    reference_distribution_percentage: member.reference_distribution_percentage,
                    distribution_percentage: member.distribution_percentage,
                    safety_percentage: member.safety_percentage,
                })),
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        const results = await Promise.allSettled([
            update(`${PREFIX}VERSION-RACE-A`),
            update(`${PREFIX}VERSION-RACE-B`),
        ]);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((result) => result.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]?.reason).toMatchObject({ statusCode: 409 });
        expect((await getGroup(group.id)).version).toBe(group.version + 1);
        expect(await prisma.forecastConfigHistory.count({
            where: { actor_email: ACTOR, group_id: group.id, action: "UPDATE" },
        })).toBe(1);
    });

    test("maps concurrent delete disappearance to canonical 404", async () => {
        const fg = await createFg("DELETE-RACE", { edar: 100, acuan: 100 });
        const group = await createGroup(
            {
                name: `${PREFIX}DELETE-RACE`,
                members: [{ item_id: fg.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        const results = await Promise.allSettled([
            deleteGroup(group.id, ACTOR),
            deleteGroup(group.id, ACTOR),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((result) => result.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]?.reason).toMatchObject({ statusCode: 404 });
        expect(await prisma.forecastConfigHistory.count({
            where: { actor_email: ACTOR, group_id: group.id, action: "DELETE" },
        })).toBe(1);
    });

    test("allows field-only edits without structure permission", async () => {
        const anchor = await createFg("FIELD-A", { edar: 60, acuan: 60 });
        const vial = await createFg("FIELD-B", { edar: 40, acuan: 40 });
        const group = await createGroup(
            {
                name: `${PREFIX}FIELD`,
                members: [
                    { item_id: anchor.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 60, distribution_percentage: 60, safety_percentage: 20 },
                    { item_id: vial.id, role: "VIAL", reference_distribution_percentage: 40, distribution_percentage: 40, safety_percentage: 20 },
                ],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        const updated = await updateGroup(
            group.id,
            {
                name: group.name,
                version: group.version,
                members: group.members.map((member) => ({
                    item_id: member.item_id,
                    role: member.role,
                    reference_distribution_percentage:
                        member.item_id === vial.id
                            ? 35
                            : member.reference_distribution_percentage,
                    distribution_percentage: member.distribution_percentage,
                    safety_percentage: member.safety_percentage,
                })),
            },
            {
                canManageStructure: false,
                canManageAcuan: true,
                canManageEdar: false,
            },
            ACTOR,
        );

        expect(updated.members.find((member) => member.item_id === vial.id)).toMatchObject({
            role: "VIAL",
            reference_distribution_percentage: 35,
        });
        const history = await prisma.forecastConfigHistory.findFirstOrThrow({
            where: { actor_email: ACTOR, group_id: group.id, action: "UPDATE" },
            orderBy: { id: "desc" },
        });
        expect(history.before).toMatchObject({
            kind: "GROUP",
            members: expect.arrayContaining([
                expect.objectContaining({
                    item_id: vial.id,
                    role: "VIAL",
                    reference_distribution_percentage: 40,
                }),
            ]),
        });
    });

    test("keeps a Main Bottle and Vial group warning-free in detail and list", async () => {
        const anchor = await createFg("PARITY-VALID-A", { edar: 100, acuan: 100 });
        const vial = await createFg("PARITY-VALID-B", { edar: 100, acuan: 100 });
        const group = await createGroup(
            {
                name: `${PREFIX}PARITY-VALID`,
                members: [
                    { item_id: anchor.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 60, distribution_percentage: 100, safety_percentage: 20 },
                    { item_id: vial.id, role: "VIAL", reference_distribution_percentage: 40, distribution_percentage: 100, safety_percentage: 20 },
                ],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        const detail = await getGroup(group.id);
        const summary = (await listGroups({ page: 1, take: 25 })).items.find(
            (item) => item.id === group.id,
        );
        expect(detail.diagnostics).toEqual([]);
        expect(summary?.warning_count).toBe(detail.diagnostics.length);
    });

    test("treats a regular and an Others FG item as warning-free for both group types", async () => {
        const groups = [];
        for (const [suffix, isOthers] of [
            ["NULL-CATEGORY-REGULAR", false],
            ["NULL-CATEGORY-OTHERS", true],
        ] as const) {
            const fg = await createFg(suffix, {
                edar: 100,
                acuan: 100,
                isOthers,
            });
            groups.push(
                await createGroup(
                    {
                        name: `${PREFIX}${suffix}`,
                        members: [{ item_id: fg.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
                    },
                    ALL_PERMISSIONS,
                    ACTOR,
                ),
            );
        }

        const summaries = await listGroups({ page: 1, take: 25 });
        for (const group of groups) {
            const detail = await getGroup(group.id);
            expect(detail.diagnostics.map((item) => item.code)).toEqual([]);
            expect(summaries.items.find((item) => item.id === group.id)?.warning_count).toBe(0);
        }
    });

    test("treats whitespace category as warning-free in detail and list", async () => {
        const fg = await createFg("WHITESPACE-CATEGORY", {
            edar: 100,
            acuan: 100,
        });
        await prisma.itemCategory.update({
            where: { id: fg.category_id! },
            data: { slug: " ".repeat(20 + fg.id.charCodeAt(0)) },
        });
        const group = await createGroup(
            {
                name: `${PREFIX}WHITESPACE-CATEGORY`,
                members: [{ item_id: fg.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        const detail = await getGroup(group.id);
        const summary = (await listGroups({ page: 1, take: 25 })).items.find(
            (item) => item.id === group.id,
        );
        expect(detail.diagnostics.map((item) => item.code)).toEqual([]);
        expect(summary?.warning_count).toBe(detail.diagnostics.length);
    });

    test("treats tab and newline category as warning-free in detail and list", async () => {
        const fg = await createFg("CONTROL-WHITESPACE-CATEGORY", {
            edar: 100,
            acuan: 100,
        });
        await prisma.itemCategory.update({
            where: { id: fg.category_id! },
            data: { slug: "\t\n\r\f\v" },
        });
        const group = await createGroup(
            {
                name: `${PREFIX}CONTROL-WHITESPACE-CATEGORY`,
                members: [{ item_id: fg.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        const detail = await getGroup(group.id);
        const summary = (await listGroups({ page: 1, take: 25 })).items.find(
            (item) => item.id === group.id,
        );
        expect(detail.diagnostics.map((item) => item.code)).toEqual([]);
        expect(summary?.warning_count).toBe(detail.diagnostics.length);
    });

    test("restores exact bootstrap size fixture state during cleanup", async () => {
        const exactSizes = [2, 100, 110];
        const before = await prisma.finishGoodSize.findMany({
            where: { size: { in: exactSizes } },
            select: { id: true, size: true },
            orderBy: { size: "asc" },
        });
        await Promise.all(
            exactSizes.map((size) =>
                createFg(`CLEANUP-SIZE-${size}`, { size }),
            ),
        );

        await cleanup();

        expect(
            await prisma.finishGoodSize.findMany({
                where: { size: { in: exactSizes } },
                select: { id: true, size: true },
                orderBy: { size: "asc" },
            }),
        ).toEqual(before);
    });

    test("maps normalized-name and membership races without partial writes", async () => {
        const first = await createFg("RACE-A", { edar: 100, acuan: 100 });
        const second = await createFg("RACE-B", { edar: 100, acuan: 100 });
        const candidate = (name: string, itemId: string) => ({
            name,
            members: [{ item_id: itemId, role: "MAIN_BOTTLE" as const, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
        });
        const nameRace = await Promise.allSettled([
            createGroup(candidate(`${PREFIX}RACE`, first.id), ALL_PERMISSIONS, ACTOR),
            createGroup(candidate(`hampers ${PREFIX.toLowerCase()}race 100`, second.id), ALL_PERMISSIONS, ACTOR),
        ]);
        expect(nameRace.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejectedName = nameRace.filter((result) => result.status === "rejected");
        expect(rejectedName).toHaveLength(1);
        expect(rejectedName[0]?.reason).toMatchObject({ statusCode: 400 });

        const ungrouped = first.id === (nameRace.find((result) => result.status === "fulfilled")?.value.members[0]?.item_id) ? second : first;
        const membershipRace = await Promise.allSettled([
            createGroup(candidate(`${PREFIX}OWNER-A`, ungrouped.id), ALL_PERMISSIONS, ACTOR),
            createGroup(candidate(`${PREFIX}OWNER-B`, ungrouped.id), ALL_PERMISSIONS, ACTOR),
        ]);
        expect(membershipRace.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejectedMembership = membershipRace.filter((result) => result.status === "rejected");
        expect(rejectedMembership).toHaveLength(1);
        expect(rejectedMembership[0]?.reason).toMatchObject({ statusCode: 409 });
        expect(await prisma.forecastGroup.count({
            where: { name_key: { in: [`${PREFIX}OWNER-A`, `${PREFIX}OWNER-B`] } },
        })).toBe(1);
    });

    test("accepts a Vial without any mirror source and reports no mirror warning", async () => {
        const member = await createFg("STAGED", { edar: 100, acuan: 100 });

        const group = await createGroup(
            {
                name: `${PREFIX}STAGED`,
                members: [
                    {
                        item_id: member.id,
                        role: "VIAL",
                        reference_distribution_percentage: 100,
                        distribution_percentage: 100,
                        safety_percentage: 20,
                    },
                ],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        // Vials own their pool in the PERCENTAGE engine; the only warning left
        // is the missing Main Bottle, and the list summary must agree.
        expect(group.diagnostics.map((item) => item.code)).toEqual(["NO_ANCHOR"]);
        const summary = (await listGroups({ page: 1, take: 25 })).items.find(
            (item) => item.id === group.id,
        );
        expect(summary?.warning_count).toBe(1);
    });

    test("rejects inactive or deleted FG on manual group create", async () => {
        const inactive = await createFg("CREATE-INACTIVE", {
            status: "NEW_LAUNCHING",
            edar: 100,
            acuan: 100,
        });
        const deleted = await createFg("CREATE-DELETED", {
            deleted: true,
            edar: 100,
            acuan: 100,
        });

        // A live item that is not ACTIVE is not eligible (400); an item in Trash is no live FG item (422, AC9).
        for (const [fg, statusCode] of [[inactive, 400], [deleted, 422]] as const) {
            await expect(
                createGroup(
                    {
                        name: `${PREFIX}${fg.sku.replace(PREFIX, "")}`,
                        members: [
                            {
                                item_id: fg.id,
                                role: "MAIN_BOTTLE",
                                reference_distribution_percentage: 100,
                                distribution_percentage: 100,
                                safety_percentage: 20,
                            },
                        ],
                    },
                    ALL_PERMISSIONS,
                    ACTOR,
                ),
            ).rejects.toMatchObject({ statusCode });
        }

        expect(
            await prisma.forecastGroup.count({
                where: { name_key: { startsWith: PREFIX } },
            }),
        ).toBe(0);
    });

    test("keeps persisted inactive members editable as diagnostics", async () => {
        const inactive = await createFg("INACTIVE", { edar: 60, acuan: 60 });
        const active = await createFg("ACTIVE", { edar: 40, acuan: 40 });
        const group = await createGroup(
            {
                name: `${PREFIX}INELIGIBLE`,
                members: [
                    { item_id: inactive.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 60, distribution_percentage: 60, safety_percentage: 20 },
                    { item_id: active.id, role: "SINGLE", reference_distribution_percentage: 40, distribution_percentage: 40, safety_percentage: 20 },
                ],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        await prisma.item.update({
            where: { id: inactive.id },
            data: { status: "NEW_LAUNCHING" },
        });

        const updated = await updateGroup(
            group.id,
            {
                name: group.name,
                version: group.version,
                members: group.members.map((member) => ({
                    item_id: member.item_id,
                    role: member.role,
                    reference_distribution_percentage: member.item_id === active.id ? 45 : member.reference_distribution_percentage,
                    distribution_percentage: member.distribution_percentage,
                    safety_percentage: member.safety_percentage,
                })),
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        expect(updated.members.find((member) => member.item_id === inactive.id)?.is_forecast_eligible).toBe(false);
        expect(updated.diagnostics).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ code: "FG_NOT_ELIGIBLE", item_id: inactive.id }),
            ]),
        );
    });
});

describe("forecast settings bootstrap and options", () => {
    test("filters preview/options and confirms all reviewed groups atomically", async () => {
        const eligible = await createFg("BOOT-A", { edar: 100, acuan: null, category: "edp", size: 100 });
        await createFg("BOOT-PENDING", { status: "NEW_LAUNCHING", category: "edp", size: 110 });
        const before = await prisma.forecastGroup.count();
        const preview = await previewBootstrap({ search: eligible.sku });
        expect(preview.groups.flatMap((group) => group.members).map((member) => member.item_id)).toEqual([eligible.id]);
        expect(await prisma.forecastGroup.count()).toBe(before);
        expect((await listItemOptions({ search: eligible.sku, page: 1, take: 25 })).items).toHaveLength(1);

        const confirmed = await confirmBootstrap(
            { groups: preview.groups, reason: "initial setup" },
            ALL_PERMISSIONS,
            ACTOR,
        );
        expect(confirmed.groups).toHaveLength(1);
        expect(await prisma.forecastConfigHistory.count({
            where: { actor_email: ACTOR, entity_type: "BOOTSTRAP", action: "CONFIRM" },
        })).toBe(1);
    });

    test("confirms multiple reviewed groups and members atomically", async () => {
        const anchor = await createFg("MULTI-ANCHOR", { edar: 60, acuan: null, category: "edp", size: 100 });
        const vial = await createFg("MULTI-VIAL", { edar: 40, acuan: null, category: "edp", size: 2 });
        const solo = await createFg("MULTI-SOLO", { edar: 100, acuan: null, category: "parfum", size: 100 });

        const confirmed = await confirmBootstrap(
            {
                groups: [
                    {
                        name: `${PREFIX}MULTI-ONE`,
                        members: [
                            { item_id: anchor.id, role: "MAIN_BOTTLE", reference_distribution_percentage: null, distribution_percentage: 60, safety_percentage: 20 },
                            { item_id: vial.id, role: "VIAL", reference_distribution_percentage: null, distribution_percentage: 40, safety_percentage: 20 },
                        ],
                    },
                    {
                        name: `${PREFIX}MULTI-TWO`,
                        members: [
                            { item_id: solo.id, role: "MAIN_BOTTLE", reference_distribution_percentage: null, distribution_percentage: 100, safety_percentage: 20 },
                        ],
                    },
                ],
                reason: "multi setup",
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        expect(confirmed.groups).toHaveLength(2);
        const vialMember = confirmed.groups.flatMap((group) => group.members).find((member) => member.item_id === vial.id);
        expect(vialMember).toMatchObject({ role: "VIAL" });
        // null ACUAN initialized from active EDAR on first grouping
        expect(confirmed.groups.flatMap((group) => group.members).map((member) => Number(member.reference_distribution_percentage)).sort((a, b) => a - b)).toEqual([40, 60, 100]);
        expect(await prisma.forecastConfigHistory.count({
            where: { actor_email: ACTOR, entity_type: "BOOTSTRAP", action: "CONFIRM" },
        })).toBe(1);
        expect(await prisma.finishGoodForecastParam.count({
            where: { item: { sku: { startsWith: PREFIX } }, forecast_group_id: { not: null } },
        })).toBe(3);
    });

    test("rejects duplicate group name_key across bootstrap candidates atomically", async () => {
        const first = await createFg("DUP-KEY-A", { edar: 100, acuan: 100, category: "edp", size: 100 });
        const second = await createFg("DUP-KEY-B", { edar: 100, acuan: 100, category: "edp", size: 100 });
        const beforeGroups = await prisma.forecastGroup.count();

        await expect(
            confirmBootstrap(
                {
                    groups: [
                        { name: `${PREFIX}DUP`, members: [{ item_id: first.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }] },
                        { name: `hampers ${PREFIX.toLowerCase()}dup 100`, members: [{ item_id: second.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }] },
                    ],
                },
                ALL_PERMISSIONS,
                ACTOR,
            ),
        ).rejects.toMatchObject({ statusCode: 400 });
        expect(await prisma.forecastGroup.count()).toBe(beforeGroups);
        expect(await prisma.forecastConfigHistory.count({ where: { actor_email: ACTOR, entity_type: "BOOTSTRAP" } })).toBe(0);
    });

    test("rejects stale bootstrap without partial groups or history", async () => {
        const stale = await createFg("BOOT-STALE", { edar: 100, acuan: 100, category: "edp", size: 100 });
        const preview = await previewBootstrap({ search: stale.sku });
        await createGroup(
            {
                name: `${PREFIX}BOOT-OWNER`,
                members: [{ item_id: stale.id, role: "MAIN_BOTTLE", reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );
        const beforeGroups = await prisma.forecastGroup.count();

        await expect(
            confirmBootstrap({ groups: preview.groups }, ALL_PERMISSIONS, ACTOR),
        ).rejects.toMatchObject({ statusCode: 409 });
        expect(await prisma.forecastGroup.count()).toBe(beforeGroups);
        expect(await prisma.forecastConfigHistory.count({
            where: { actor_email: ACTOR, entity_type: "BOOTSTRAP" },
        })).toBe(0);
    });
});

describe("forecast settings percentages and history", () => {
    test("returns 12 slots and preserves zero, null deletion, and no-op history semantics", async () => {
        expect(await getPercentages({ year: 2097 })).toHaveLength(12);
        await updatePercentages({ year: 2097, values: [{ month: 1, value: 0 }] }, ACTOR);
        expect((await getPercentages({ year: 2097 }))[0]?.value).toBe(0);
        const historyCount = await prisma.forecastConfigHistory.count({
            where: { actor_email: ACTOR, entity_type: "PERCENTAGE" },
        });
        await updatePercentages({ year: 2097, values: [{ month: 1, value: 0 }] }, ACTOR);
        expect(await prisma.forecastConfigHistory.count({
            where: { actor_email: ACTOR, entity_type: "PERCENTAGE" },
        })).toBe(historyCount);
        await updatePercentages({ year: 2097, values: [{ month: 1, value: null }] }, ACTOR);
        expect((await getPercentages({ year: 2097 }))[0]?.value).toBeNull();
    });

    test("keeps concurrent percentage upsert as one final row", async () => {
        const results = await Promise.allSettled([
            updatePercentages({ year: 2096, values: [{ month: 1, value: 11 }] }, ACTOR),
            updatePercentages({ year: 2096, values: [{ month: 1, value: 22 }] }, ACTOR),
        ]);

        expect(results.every((result) => result.status === "fulfilled")).toBe(true);
        const rows = await prisma.forecastPercentage.findMany({
            where: { year: 2096, month: 1 },
        });
        expect(rows).toHaveLength(1);
        expect([11, 22]).toContain(Number(rows[0]?.value));
    });

    test("rolls back all percentage periods and history for the losing multi-period race", async () => {
        await prisma.forecastPercentage.createMany({
            data: [
                { year: 2096, month: 2, value: 10, updated_by: ACTOR },
                { year: 2096, month: 3, value: 20, updated_by: ACTOR },
            ],
        });
        const firstPayload = {
            year: 2096,
            values: [
                { month: 2, value: 15 },
                { month: 3, value: 25 },
            ],
        };
        const secondPayload = {
            year: 2096,
            values: [
                { month: 2, value: 16 },
                { month: 3, value: 26 },
            ],
        };

        const results = await concurrentPercentageSaves([firstPayload, secondPayload], ACTOR);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((result) => result.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]?.reason).toMatchObject({ statusCode: 409 });
        const rows = await prisma.forecastPercentage.findMany({
            where: { year: 2096, month: { in: [2, 3] } },
            orderBy: { month: "asc" },
        });
        expect([
            [15, 25],
            [16, 26],
        ]).toContainEqual(rows.map((row) => Number(row.value)));
        expect(await prisma.forecastConfigHistory.count({
            where: { actor_email: ACTOR, entity_type: "PERCENTAGE", entity_id: { in: ["2096-02", "2096-03"] } },
        })).toBe(2);
        // The losing transaction must release its advisory lock on rollback.
        await updatePercentages({ year: 2096, values: [{ month: 2, value: 30 }] }, ACTOR);
        expect(Number((await prisma.forecastPercentage.findUniqueOrThrow({
            where: { year_month: { year: 2096, month: 2 } },
        })).value)).toBe(30);
    });

    test("returns typed, filtered, deterministic paginated history", async () => {
        await updatePercentages({ year: 2098, values: [{ month: 2, value: 12.5 }], reason: "growth" }, ACTOR);
        const result = await listHistory({
            entity_type: "PERCENTAGE",
            actor: ACTOR,
            start_date: "2000-01-01",
            end_date: "2100-12-31",
            page: 1,
            take: 1,
        });
        expect(result).toMatchObject({ total: 1, page: 1, take: 1 });
        expect(result.items[0]).toMatchObject({
            entity_type: "PERCENTAGE",
            actor_email: ACTOR,
            reason: "growth",
        });
    });
});

describe("forecast settings clearHistory", () => {
    test("olderThan deletes only rows past the cutoff and returns the deleted count", async () => {
        const now = new Date();
        const old = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);
        const recent = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
        await prisma.forecastConfigHistory.createMany({
            data: [
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: old },
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: old },
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: recent },
            ],
        });

        const result = await clearHistory({ mode: "olderThan", days: 30 });
        expect(result.count).toBe(2);
        expect(await prisma.forecastConfigHistory.count({ where: { actor_email: ACTOR } })).toBe(1);
    });

    test("all deletes every row and returns the deleted count", async () => {
        await prisma.forecastConfigHistory.createMany({
            data: [
                { entity_type: "GROUP", action: "CREATE", actor_email: ACTOR },
                { entity_type: "PERCENTAGE", action: "UPDATE", actor_email: ACTOR },
            ],
        });

        const result = await clearHistory({ mode: "all" });
        expect(result.count).toBeGreaterThanOrEqual(2);
        expect(await prisma.forecastConfigHistory.count()).toBe(0);
    });
});
