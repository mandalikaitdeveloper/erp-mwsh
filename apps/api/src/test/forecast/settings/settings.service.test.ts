import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    confirmBootstrap,
    createGroup,
    deleteGroup,
    getGlobalSettings,
    getGroup,
    getPercentages,
    listFgOptions,
    listGroups,
    listHistory,
    previewBootstrap,
    updateGlobalSettings,
    updateGroup,
    updatePercentages,
    clearHistory,
} from "../../../modules/application/forecast/settings/settings.service.js";

const PREFIX = "FG-SET-SVC-";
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
        where: { fg: { code: { startsWith: PREFIX } } },
        data: { forecast_group_id: null, forecast_role: null, mirror_source_fg_id: null },
    });
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: PREFIX } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.finishGoodCategory.deleteMany({ where: { slug: { startsWith: "fg-set-svc-" } } });
    if (createdCategoryIds.size > 0) {
        await prisma.finishGoodCategory.deleteMany({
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
}

async function createFg(
    suffix: string,
    options: {
        edar?: number;
        acuan?: number | null;
        status?: "ACTIVE" | "FAVOURITE" | "PENDING";
        deleted?: boolean;
        category?: string | null;
        size?: number;
    } = {},
) {
    const categorySlug = `fg-set-svc-${options.category ?? suffix.toLowerCase()}`;
    const existingCategory = options.category === null
        ? null
        : await prisma.finishGoodCategory.findUnique({
              where: { slug: categorySlug },
              select: { id: true },
          });
    const category = options.category === null
        ? null
        : await prisma.finishGoodCategory.upsert({
              where: { slug: categorySlug },
              create: { slug: categorySlug, name: options.category ?? "EDP" },
              update: {},
          });
    if (category && !existingCategory) createdCategoryIds.add(category.id);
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
    const fg = await prisma.finishGood.create({
        data: {
            code: `${PREFIX}${suffix}`,
            slug: `${PREFIX}${suffix}`.toLowerCase(),
            name: `${PREFIX}${suffix} 100`,
            status: options.status ?? "ACTIVE",
            deleted_at: options.deleted ? new Date() : null,
            category_id: category?.id ?? null,
            size_id: size.id,
        },
    });
    await prisma.finishGoodForecastParam.create({
        data: {
            fg_id: fg.id,
            distribution_percentage: options.edar ?? 40,
            reference_distribution_percentage: options.acuan,
            safety_percentage: 25,
            z_value: 1.8,
            lead_time: 17,
        },
    });
    return fg;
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
            updateGlobalSettings(first, ACTOR),
            updateGlobalSettings(second, ACTOR),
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

    test("persists fg_forecast_active, auto_selection_metric, and auto_mape_threshold, including clearing the threshold back to null", async () => {
        const withThreshold = await updateGlobalSettings(
            {
                forecast_method: "MODEL",
                use_lead_time: true,
                sales_history_months: 3,
                safety_window_months: 4,
                fg_forecast_active: false,
                auto_selection_metric: "MAPE",
                auto_mape_threshold: 15.5,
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
                auto_selection_metric: "MAE",
                auto_mape_threshold: null,
            },
            ACTOR,
        );
        expect(cleared.fg_forecast_active).toBe(true);
        expect(cleared.auto_selection_metric).toBe("MAE");
        expect(cleared.auto_mape_threshold).toBeNull();
        expect(await getGlobalSettings()).toMatchObject(cleared);
    });
});

describe("forecast settings group aggregate", () => {
    test("initializes only null ACUAN, enforces persisted-diff permissions, and retains parameters on delete", async () => {
        const nullAcuan = await createFg("GROUP-A", { edar: 45, acuan: null });
        const zeroAcuan = await createFg("GROUP-B", { edar: 55, acuan: 0 });
        const data = {
            name: `${PREFIX}GROUP`,
            is_others: false,
            members: [
                {
                    fg_slug: nullAcuan.slug,
                    role: "ANCHOR" as const,
                    mirror_source_fg_slug: null,
                 reference_distribution_percentage: 35,
                    distribution_percentage: 45,
                    safety_percentage: 25,
                },
                {
                    fg_slug: zeroAcuan.slug,
                    role: "INDEPENDENT" as const,
                    mirror_source_fg_slug: null,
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
         expect(group.members.map((member) => member.reference_distribution_percentage)).toEqual([35, 0]);
        expect((await listGroups({ page: 1, take: 25 })).items[0]).toMatchObject({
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
                    member.fg_slug === nullAcuan.slug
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
            edited.members.find((member) => member.fg_slug === nullAcuan.slug),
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
            where: { fg_id: nullAcuan.id },
        });
        expect(retained).toMatchObject({
            forecast_group_id: null,
            forecast_role: null,
            mirror_source_fg_id: null,
            lead_time: 17,
        });
        expect(Number(retained.distribution_percentage)).toBe(50);
        expect(Number(retained.reference_distribution_percentage)).toBe(35);
        expect(Number(retained.safety_percentage)).toBe(25);
        expect(Number(retained.z_value)).toBe(1.8);
    });

    test("rejects stale versions and structural mirror violations", async () => {
        const first = await createFg("MIRROR-A", { edar: 50, acuan: 50 });
        const second = await createFg("MIRROR-B", { edar: 50, acuan: 50 });
        const group = await createGroup(
            {
                name: `${PREFIX}MIRROR`,
                is_others: false,
                members: [
                    { fg_slug: first.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20 },
                    { fg_slug: second.slug, role: "MIRROR", mirror_source_fg_slug: first.slug, reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20 },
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
                    is_others: group.is_others,
                    version: group.version - 1,
                    members: group.members.map((member) => ({
                        fg_slug: member.fg_slug,
                        role: member.role,
                        mirror_source_fg_slug: member.mirror_source_fg_slug,
                        reference_distribution_percentage: member.reference_distribution_percentage,
                        distribution_percentage: member.distribution_percentage,
                        safety_percentage: member.safety_percentage,
                    })),
                },
                ALL_PERMISSIONS,
                ACTOR,
            ),
        ).rejects.toMatchObject({ statusCode: 409 });

        const base = {
            name: group.name,
            is_others: group.is_others,
            version: group.version,
            members: group.members.map((member) => ({
                fg_slug: member.fg_slug,
                role: member.role,
                mirror_source_fg_slug: member.mirror_source_fg_slug,
                reference_distribution_percentage: member.reference_distribution_percentage,
                distribution_percentage: member.distribution_percentage,
                safety_percentage: member.safety_percentage,
            })),
        };
        await expect(
            updateGroup(
                group.id,
                {
                    ...base,
                    members: base.members.map((member) =>
                        member.fg_slug === second.slug
                            ? { ...member, mirror_source_fg_slug: second.slug }
                            : member,
                    ),
                },
                ALL_PERMISSIONS,
                ACTOR,
            ),
        ).rejects.toMatchObject({ statusCode: 400 });
        await expect(
            updateGroup(
                group.id,
                {
                    ...base,
                    members: base.members.map((member) => ({
                        ...member,
                        role: "MIRROR" as const,
                        mirror_source_fg_slug: member.fg_slug === first.slug ? second.slug : first.slug,
                    })),
                },
                ALL_PERMISSIONS,
                ACTOR,
            ),
        ).rejects.toMatchObject({ statusCode: 400 });
        expect((await getGroup(group.id)).version).toBe(group.version);
    });

    test("allows exactly one concurrent update for the same aggregate version", async () => {
        const fg = await createFg("VERSION-RACE", { edar: 100, acuan: 100 });
        const group = await createGroup(
            {
                name: `${PREFIX}VERSION-RACE`,
                is_others: false,
                members: [{ fg_slug: fg.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );
        const update = (name: string) => updateGroup(
            group.id,
            {
                name,
                is_others: false,
                version: group.version,
                members: group.members.map((member) => ({
                    fg_slug: member.fg_slug,
                    role: member.role,
                    mirror_source_fg_slug: member.mirror_source_fg_slug,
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
                is_others: false,
                members: [{ fg_slug: fg.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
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

    test("allows field-only edits without structure permission and preserves mirror snapshots", async () => {
        const anchor = await createFg("FIELD-A", { edar: 60, acuan: 60 });
        const mirror = await createFg("FIELD-B", { edar: 40, acuan: 40 });
        const group = await createGroup(
            {
                name: `${PREFIX}FIELD`,
                is_others: false,
                members: [
                    { fg_slug: anchor.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 60, distribution_percentage: 60, safety_percentage: 20 },
                    { fg_slug: mirror.slug, role: "MIRROR", mirror_source_fg_slug: anchor.slug, reference_distribution_percentage: 40, distribution_percentage: 40, safety_percentage: 20 },
                ],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        const updated = await updateGroup(
            group.id,
            {
                name: group.name,
                is_others: group.is_others,
                version: group.version,
                members: group.members.map((member) => ({
                    fg_slug: member.fg_slug,
                    role: member.role,
                    mirror_source_fg_slug: member.mirror_source_fg_slug,
                    reference_distribution_percentage:
                        member.fg_slug === mirror.slug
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

        expect(updated.members.find((member) => member.fg_slug === mirror.slug)).toMatchObject({
            mirror_source_fg_slug: anchor.slug,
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
                    fg_slug: mirror.slug,
                    mirror_source_fg_slug: anchor.slug,
                }),
            ]),
        });
    });

    test("returns persisted mirror links from group detail", async () => {
        const anchor = await createFg("DETAIL-A", { edar: 50, acuan: 50 });
        const mirror = await createFg("DETAIL-B", { edar: 50, acuan: 50 });
        const created = await createGroup(
            {
                name: `${PREFIX}DETAIL`,
                is_others: false,
                members: [
                    { fg_slug: anchor.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20 },
                    { fg_slug: mirror.slug, role: "MIRROR", mirror_source_fg_slug: anchor.slug, reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20 },
                ],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        expect((await getGroup(created.id)).members.find((member) => member.fg_slug === mirror.slug)).toMatchObject({
            mirror_source_fg_slug: anchor.slug,
        });
    });

    test("keeps detail diagnostics and list warning counts aligned for both is_others mismatch directions", async () => {
        const regularCategory = await createFg("MISMATCH-REGULAR", {
            edar: 100,
            acuan: 100,
            category: "parfum",
        });
        const othersCategory = await createFg("MISMATCH-OTHERS", {
            edar: 100,
            acuan: 100,
            category: "display",
        });
        const regularInOthers = await createGroup(
            {
                name: `${PREFIX}NEUTRAL-OTHERS`,
                is_others: true,
                members: [{ fg_slug: regularCategory.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );
        const othersInRegular = await createGroup(
            {
                name: `${PREFIX}NEUTRAL-REGULAR`,
                is_others: false,
                members: [{ fg_slug: othersCategory.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        const summaries = await listGroups({ page: 1, take: 25 });
        for (const group of [regularInOthers, othersInRegular]) {
            const detail = await getGroup(group.id);
            expect(detail.diagnostics).toEqual([
                expect.objectContaining({
                    code: "AMBIGUOUS_SUGGESTION",
                    field: "is_others",
                    fg_slug: group.members[0]!.fg_slug,
                }),
            ]);
            expect(summaries.items.find((item) => item.id === group.id)?.warning_count).toBe(
                detail.diagnostics.length,
            );
        }
    });

    test("keeps valid mirror detail and list diagnostics empty", async () => {
        const anchor = await createFg("PARITY-VALID-A", { edar: 60, acuan: 60 });
        const mirror = await createFg("PARITY-VALID-B", { edar: 40, acuan: 40 });
        const group = await createGroup(
            {
                name: `${PREFIX}PARITY-VALID`,
                is_others: false,
                members: [
                    { fg_slug: anchor.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 60, distribution_percentage: 60, safety_percentage: 20 },
                    { fg_slug: mirror.slug, role: "MIRROR", mirror_source_fg_slug: anchor.slug, reference_distribution_percentage: 40, distribution_percentage: 40, safety_percentage: 20 },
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

    test("keeps cycle detail and list warning counts aligned", async () => {
        const anchor = await createFg("PARITY-CYCLE-A", { edar: 40, acuan: 40 });
        const first = await createFg("PARITY-CYCLE-B", { edar: 30, acuan: 30 });
        const second = await createFg("PARITY-CYCLE-C", { edar: 30, acuan: 30 });
        const group = await createGroup(
            {
                name: `${PREFIX}PARITY-CYCLE`,
                is_others: false,
                members: [
                    { fg_slug: anchor.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 40, distribution_percentage: 40, safety_percentage: 20 },
                    { fg_slug: first.slug, role: "MIRROR", mirror_source_fg_slug: anchor.slug, reference_distribution_percentage: 30, distribution_percentage: 30, safety_percentage: 20 },
                    { fg_slug: second.slug, role: "MIRROR", mirror_source_fg_slug: anchor.slug, reference_distribution_percentage: 30, distribution_percentage: 30, safety_percentage: 20 },
                ],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );
        await prisma.$transaction([
            prisma.finishGoodForecastParam.update({
                where: { fg_id: first.id },
                data: { mirror_source_fg_id: second.id },
            }),
            prisma.finishGoodForecastParam.update({
                where: { fg_id: second.id },
                data: { mirror_source_fg_id: first.id },
            }),
        ]);

        const detail = await getGroup(group.id);
        const summary = (await listGroups({ page: 1, take: 25 })).items.find(
            (item) => item.id === group.id,
        );
        expect(detail.diagnostics.map((item) => item.code)).toEqual([
            "INVALID_MIRROR_SOURCE",
        ]);
        expect(detail.diagnostics[0]?.details.toLowerCase()).toContain("cycle");
        expect(summary?.warning_count).toBe(detail.diagnostics.length);
    });

    test("counts self-reference as invalid source and cycle in detail and list", async () => {
        const anchor = await createFg("PARITY-SELF-A", { edar: 50, acuan: 50 });
        const mirror = await createFg("PARITY-SELF-B", { edar: 50, acuan: 50 });
        const group = await createGroup(
            {
                name: `${PREFIX}PARITY-SELF`,
                is_others: false,
                members: [
                    { fg_slug: anchor.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20 },
                    { fg_slug: mirror.slug, role: "MIRROR", mirror_source_fg_slug: anchor.slug, reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20 },
                ],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );
        await prisma.finishGoodForecastParam.update({
            where: { fg_id: mirror.id },
            data: { mirror_source_fg_id: mirror.id },
        });

        const detail = await getGroup(group.id);
        const summary = (await listGroups({ page: 1, take: 25 })).items.find(
            (item) => item.id === group.id,
        );
        expect(detail.diagnostics.map((item) => item.code)).toEqual([
            "INVALID_MIRROR_SOURCE",
            "INVALID_MIRROR_SOURCE",
        ]);
        expect(summary?.warning_count).toBe(detail.diagnostics.length);
    });

    test("treats missing category as one ambiguous warning for both group types", async () => {
        const groups = [];
        for (const [suffix, isOthers] of [
            ["NULL-CATEGORY-REGULAR", false],
            ["NULL-CATEGORY-OTHERS", true],
        ] as const) {
            const fg = await createFg(suffix, {
                edar: 100,
                acuan: 100,
                category: null,
            });
            groups.push(
                await createGroup(
                    {
                        name: `${PREFIX}${suffix}`,
                        is_others: isOthers,
                        members: [{ fg_slug: fg.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
                    },
                    ALL_PERMISSIONS,
                    ACTOR,
                ),
            );
        }

        const summaries = await listGroups({ page: 1, take: 25 });
        for (const group of groups) {
            const detail = await getGroup(group.id);
            expect(detail.diagnostics.map((item) => item.code)).toEqual([
                "AMBIGUOUS_SUGGESTION",
            ]);
            expect(summaries.items.find((item) => item.id === group.id)?.warning_count).toBe(1);
        }
    });

    test("treats whitespace category as ambiguous in detail and list", async () => {
        const fg = await createFg("WHITESPACE-CATEGORY", {
            edar: 100,
            acuan: 100,
        });
        await prisma.finishGoodCategory.update({
            where: { id: fg.category_id! },
            data: { slug: " ".repeat(20 + fg.id.charCodeAt(0)) },
        });
        const group = await createGroup(
            {
                name: `${PREFIX}WHITESPACE-CATEGORY`,
                is_others: false,
                members: [{ fg_slug: fg.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        const detail = await getGroup(group.id);
        const summary = (await listGroups({ page: 1, take: 25 })).items.find(
            (item) => item.id === group.id,
        );
        expect(detail.diagnostics.map((item) => item.code)).toEqual([
            "AMBIGUOUS_SUGGESTION",
        ]);
        expect(summary?.warning_count).toBe(detail.diagnostics.length);
    });

    test("treats tab and newline category as ambiguous in detail and list", async () => {
        const fg = await createFg("CONTROL-WHITESPACE-CATEGORY", {
            edar: 100,
            acuan: 100,
        });
        await prisma.finishGoodCategory.update({
            where: { id: fg.category_id! },
            data: { slug: "\t\n\r\f\v" },
        });
        const group = await createGroup(
            {
                name: `${PREFIX}CONTROL-WHITESPACE-CATEGORY`,
                is_others: false,
                members: [{ fg_slug: fg.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        const detail = await getGroup(group.id);
        const summary = (await listGroups({ page: 1, take: 25 })).items.find(
            (item) => item.id === group.id,
        );
        expect(detail.diagnostics.map((item) => item.code)).toEqual([
            "AMBIGUOUS_SUGGESTION",
        ]);
        expect(summary?.warning_count).toBe(detail.diagnostics.length);
    });

    test("keeps a long acyclic mirror chain warning-free in detail and list", async () => {
        const fgs = await Promise.all(
            Array.from({ length: 30 }, (_, index) =>
                createFg(`LONG-CHAIN-${String(index).padStart(2, "0")}`, {
                    edar: index === 0 ? 3.43 : 3.33,
                    acuan: index === 0 ? 3.43 : 3.33,
                    size: 9800 + index,
                }),
            ),
        );
        const group = await createGroup(
            {
                name: `${PREFIX}LONG-CHAIN`,
                is_others: false,
                members: fgs.map((fg, index) => ({
                    fg_slug: fg.slug,
                    role: index === 0 ? "ANCHOR" as const : "MIRROR" as const,
                    mirror_source_fg_slug: index === 0 ? null : fgs[0]!.slug,
                    reference_distribution_percentage: index === 0 ? 3.43 : 3.33,
                    distribution_percentage: index === 0 ? 3.43 : 3.33,
                    safety_percentage: 20,
                })),
            },
            ALL_PERMISSIONS,
            ACTOR,
        );
        await prisma.$transaction(
            fgs.slice(1).map((fg, index) =>
                prisma.finishGoodForecastParam.update({
                    where: { fg_id: fg.id },
                    data: { mirror_source_fg_id: fgs[index]!.id },
                }),
            ),
        );

        const detail = await getGroup(group.id);
        const summary = (await listGroups({ page: 1, take: 25 })).items.find(
            (item) => item.id === group.id,
        );
        expect(detail.diagnostics).toEqual([]);
        expect(summary?.warning_count).toBe(0);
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
        const candidate = (name: string, fgSlug: string) => ({
            name,
            is_others: false,
            members: [{ fg_slug: fgSlug, role: "ANCHOR" as const, mirror_source_fg_slug: null, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
        });
        const nameRace = await Promise.allSettled([
            createGroup(candidate(`${PREFIX}RACE`, first.slug), ALL_PERMISSIONS, ACTOR),
            createGroup(candidate(`hampers ${PREFIX.toLowerCase()}race 100`, second.slug), ALL_PERMISSIONS, ACTOR),
        ]);
        expect(nameRace.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejectedName = nameRace.filter((result) => result.status === "rejected");
        expect(rejectedName).toHaveLength(1);
        expect(rejectedName[0]?.reason).toMatchObject({ statusCode: 400 });

        const ungrouped = first.slug === (nameRace.find((result) => result.status === "fulfilled")?.value.members[0]?.fg_slug) ? second : first;
        const membershipRace = await Promise.allSettled([
            createGroup(candidate(`${PREFIX}OWNER-A`, ungrouped.slug), ALL_PERMISSIONS, ACTOR),
            createGroup(candidate(`${PREFIX}OWNER-B`, ungrouped.slug), ALL_PERMISSIONS, ACTOR),
        ]);
        expect(membershipRace.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejectedMembership = membershipRace.filter((result) => result.status === "rejected");
        expect(rejectedMembership).toHaveLength(1);
        expect(rejectedMembership[0]?.reason).toMatchObject({ statusCode: 409 });
        expect(await prisma.forecastGroup.count({
            where: { name_key: { in: [`${PREFIX}OWNER-A`, `${PREFIX}OWNER-B`] } },
        })).toBe(1);
    });

    test("allows staged MIRROR members without a source as a warning", async () => {
        const member = await createFg("STAGED", { edar: 100, acuan: 100 });

        const group = await createGroup(
            {
                name: `${PREFIX}STAGED`,
                is_others: false,
                members: [
                    {
                        fg_slug: member.slug,
                        role: "MIRROR",
                        mirror_source_fg_slug: null,
                        reference_distribution_percentage: 100,
                        distribution_percentage: 100,
                        safety_percentage: 20,
                    },
                ],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        expect(group.diagnostics).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    code: "MISSING_MIRROR_SOURCE",
                    fg_slug: member.slug,
                }),
            ]),
        );
    });

    test("rejects inactive or deleted FG on manual group create", async () => {
        const inactive = await createFg("CREATE-INACTIVE", {
            status: "PENDING",
            edar: 100,
            acuan: 100,
        });
        const deleted = await createFg("CREATE-DELETED", {
            deleted: true,
            edar: 100,
            acuan: 100,
        });

        for (const fg of [inactive, deleted]) {
            await expect(
                createGroup(
                    {
                        name: `${PREFIX}${fg.code.replace(PREFIX, "")}`,
                        is_others: false,
                        members: [
                            {
                                fg_slug: fg.slug,
                                role: "ANCHOR",
                                mirror_source_fg_slug: null,
                                reference_distribution_percentage: 100,
                                distribution_percentage: 100,
                                safety_percentage: 20,
                            },
                        ],
                    },
                    ALL_PERMISSIONS,
                    ACTOR,
                ),
            ).rejects.toMatchObject({ statusCode: 400 });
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
                is_others: false,
                members: [
                    { fg_slug: inactive.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 60, distribution_percentage: 60, safety_percentage: 20 },
                    { fg_slug: active.slug, role: "INDEPENDENT", mirror_source_fg_slug: null, reference_distribution_percentage: 40, distribution_percentage: 40, safety_percentage: 20 },
                ],
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        await prisma.finishGood.update({
            where: { id: inactive.id },
            data: { status: "PENDING" },
        });

        const updated = await updateGroup(
            group.id,
            {
                name: group.name,
                is_others: group.is_others,
                version: group.version,
                members: group.members.map((member) => ({
                    fg_slug: member.fg_slug,
                    role: member.role,
                    mirror_source_fg_slug: member.mirror_source_fg_slug,
                    reference_distribution_percentage: member.fg_slug === active.slug ? 45 : member.reference_distribution_percentage,
                    distribution_percentage: member.distribution_percentage,
                    safety_percentage: member.safety_percentage,
                })),
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        expect(updated.members.find((member) => member.fg_slug === inactive.slug)?.is_forecast_eligible).toBe(false);
        expect(updated.diagnostics).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ code: "FG_NOT_ELIGIBLE", fg_slug: inactive.slug }),
            ]),
        );
    });
});

describe("forecast settings bootstrap and options", () => {
    test("filters preview/options and confirms all reviewed groups atomically", async () => {
        const eligible = await createFg("BOOT-A", { edar: 100, acuan: null, category: "edp", size: 100 });
        await createFg("BOOT-PENDING", { status: "PENDING", category: "edp", size: 110 });
        const before = await prisma.forecastGroup.count();
        const preview = await previewBootstrap({ search: eligible.code });
        expect(preview.groups.flatMap((group) => group.members).map((member) => member.fg_slug)).toEqual([eligible.slug]);
        expect(await prisma.forecastGroup.count()).toBe(before);
        expect((await listFgOptions({ search: eligible.code, page: 1, take: 25 })).items).toHaveLength(1);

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
        const mirror = await createFg("MULTI-MIRROR", { edar: 40, acuan: null, category: "edp", size: 2 });
        const solo = await createFg("MULTI-SOLO", { edar: 100, acuan: null, category: "parfum", size: 100 });

        const confirmed = await confirmBootstrap(
            {
                groups: [
                    {
                        name: `${PREFIX}MULTI-ONE`,
                        is_others: false,
                        members: [
                            { fg_slug: anchor.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: null, distribution_percentage: 60, safety_percentage: 20 },
                            { fg_slug: mirror.slug, role: "MIRROR", mirror_source_fg_slug: anchor.slug, reference_distribution_percentage: null, distribution_percentage: 40, safety_percentage: 20 },
                        ],
                    },
                    {
                        name: `${PREFIX}MULTI-TWO`,
                        is_others: false,
                        members: [
                            { fg_slug: solo.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: null, distribution_percentage: 100, safety_percentage: 20 },
                        ],
                    },
                ],
                reason: "multi setup",
            },
            ALL_PERMISSIONS,
            ACTOR,
        );

        expect(confirmed.groups).toHaveLength(2);
        const mirrorMember = confirmed.groups.flatMap((group) => group.members).find((member) => member.fg_slug === mirror.slug);
        expect(mirrorMember).toMatchObject({ role: "MIRROR", mirror_source_fg_slug: anchor.slug });
        // null ACUAN initialized from active EDAR on first grouping
        expect(confirmed.groups.flatMap((group) => group.members).map((member) => Number(member.reference_distribution_percentage)).sort((a, b) => a - b)).toEqual([40, 60, 100]);
        expect(await prisma.forecastConfigHistory.count({
            where: { actor_email: ACTOR, entity_type: "BOOTSTRAP", action: "CONFIRM" },
        })).toBe(1);
        expect(await prisma.finishGoodForecastParam.count({
            where: { fg: { code: { startsWith: PREFIX } }, forecast_group_id: { not: null } },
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
                        { name: `${PREFIX}DUP`, is_others: false, members: [{ fg_slug: first.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }] },
                        { name: `hampers ${PREFIX.toLowerCase()}dup 100`, is_others: false, members: [{ fg_slug: second.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }] },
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
        const preview = await previewBootstrap({ search: stale.code });
        await createGroup(
            {
                name: `${PREFIX}BOOT-OWNER`,
                is_others: false,
                members: [{ fg_slug: stale.slug, role: "ANCHOR", mirror_source_fg_slug: null, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 }],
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

        const results = await Promise.allSettled([
            updatePercentages(firstPayload, ACTOR),
            updatePercentages(secondPayload, ACTOR),
        ]);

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
