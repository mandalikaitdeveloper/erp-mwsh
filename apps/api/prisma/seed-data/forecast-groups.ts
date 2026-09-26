import type { ResponseForecastGroupMembershipDTO } from "@erp/shared/forecast/settings/group.schema";
import type { Prisma } from "@prisma/client";
import {
    normalizeForecastGroupName,
    suggestForecastGroups,
} from "../../src/modules/application/forecast/settings/settings.bootstrap.engine.js";

export type ForecastGroupSeedInput = {
    code: string;
    slug: string;
    name: string;
    category_slug: string | null;
    category_name: string;
    size: number;
    distribution_percentage: number;
    reference_distribution_percentage: number | null;
    safety_percentage: number;
};

export type ForecastGroupSeedPlan = {
    name: string;
    name_key: string;
    members: Array<{
        fg_code: string;
        role: ResponseForecastGroupMembershipDTO["role"];
        mirror_source_fg_code: string | null;
    }>;
};

export function buildForecastGroupSeedPlans(
    items: ForecastGroupSeedInput[],
): ForecastGroupSeedPlan[] {
    const codeBySlug = new Map(items.map((item) => [item.slug, item.code]));
    const suggestions = suggestForecastGroups(
        items.map((item) => ({
            fg_slug: item.slug,
            fg_code: item.code,
            fg_name: item.name,
            category_slug: item.category_slug,
            category_name: item.category_name,
            size: item.size,
            distribution_percentage: item.distribution_percentage,
            reference_distribution_percentage:
                item.reference_distribution_percentage,
            safety_percentage: item.safety_percentage,
        })),
    );

    return suggestions.groups
        .filter((group) => group.members.length >= 2)
        .map((group) => ({
            name: group.name,
            name_key: normalizeForecastGroupName(group.name),
            members: group.members.map((member) => {
                const fgCode = codeBySlug.get(member.fg_slug);
                if (!fgCode) {
                    throw new Error(
                        `Seed Forecast Group tidak menemukan kode untuk slug ${member.fg_slug}`,
                    );
                }
                const mirrorSourceCode = member.mirror_source_fg_slug
                    ? codeBySlug.get(member.mirror_source_fg_slug)
                    : null;
                if (member.mirror_source_fg_slug && !mirrorSourceCode) {
                    throw new Error(
                        `Seed Forecast Group tidak menemukan mirror source ${member.mirror_source_fg_slug}`,
                    );
                }
                return {
                    fg_code: fgCode,
                    role: member.role,
                    mirror_source_fg_code: mirrorSourceCode ?? null,
                };
            }),
        }))
        .sort((left, right) => left.name_key.localeCompare(right.name_key));
}

export async function applyForecastGroupSeedPlans(
    tx: Prisma.TransactionClient,
    plans: ForecastGroupSeedPlan[],
    managedFgCodes: string[],
    actorEmail: string,
): Promise<void> {
    const plannedCodes = plans.flatMap((plan) =>
        plan.members.flatMap((member) => [
            member.fg_code,
            ...(member.mirror_source_fg_code
                ? [member.mirror_source_fg_code]
                : []),
        ]),
    );
    const requiredCodes = Array.from(
        new Set([...managedFgCodes, ...plannedCodes]),
    );
    const finishGoods = await tx.finishGood.findMany({
        where: { code: { in: requiredCodes } },
        select: {
            id: true,
            code: true,
            forecast_param: {
                select: {
                    fg_id: true,
                    forecast_group: {
                        select: { id: true, created_by: true },
                    },
                },
            },
        },
    });
    const finishGoodByCode = new Map(
        finishGoods.map((finishGood) => [finishGood.code, finishGood]),
    );

    for (const code of plannedCodes) {
        const finishGood = finishGoodByCode.get(code);
        if (!finishGood?.forecast_param) {
            throw new Error(
                `Seed Forecast Group tidak menemukan Finish Good/param ${code}`,
            );
        }
    }

    await tx.forecastGroup.createMany({
        data: plans.map((plan) => ({
            name: plan.name,
            name_key: plan.name_key,
            created_by: actorEmail,
            updated_by: actorEmail,
        })),
        skipDuplicates: true,
    });
    await tx.forecastGroup.updateMany({
        where: {
            name_key: { in: plans.map((plan) => plan.name_key) },
            created_by: actorEmail,
        },
        data: { updated_by: actorEmail },
    });
    const groups = await tx.forecastGroup.findMany({
        where: { name_key: { in: plans.map((plan) => plan.name_key) } },
        select: { id: true, name_key: true, created_by: true },
    });
    const groupByNameKey = new Map(
        groups.map((group) => [group.name_key, group]),
    );

    const assignments: Array<{
        fgId: string;
        groupId: string;
        role: ResponseForecastGroupMembershipDTO["role"];
        mirrorSourceFgId: string | null;
    }> = [];
    for (const plan of plans) {
        const group = groupByNameKey.get(plan.name_key);
        if (!group || group.created_by !== actorEmail) continue;

        for (const member of plan.members) {
            const finishGood = finishGoodByCode.get(member.fg_code)!;
            const currentGroup = finishGood.forecast_param!.forecast_group;
            if (currentGroup && currentGroup.created_by !== actorEmail) continue;

            assignments.push({
                fgId: finishGood.id,
                groupId: group.id,
                role: member.role,
                mirrorSourceFgId: member.mirror_source_fg_code
                    ? finishGoodByCode.get(member.mirror_source_fg_code)!.id
                    : null,
            });
        }
    }

    const assignedIds = assignments.map((assignment) => assignment.fgId);
    const managedIds = managedFgCodes.flatMap((code) => {
        const finishGood = finishGoodByCode.get(code);
        return finishGood ? [finishGood.id] : [];
    });
    await tx.finishGoodForecastParam.updateMany({
        where: {
            fg_id: {
                in: managedIds,
                ...(assignedIds.length > 0 && { notIn: assignedIds }),
            },
            forecast_group: { is: { created_by: actorEmail } },
        },
        data: {
            forecast_group_id: null,
            forecast_role: null,
            mirror_source_fg_id: null,
        },
    });

    if (assignments.length === 0) return;
    await tx.$executeRaw`
        UPDATE "finish_good_forecast_params" AS "p"
        SET
            "forecast_group_id" = "v"."forecast_group_id",
            "forecast_role" = "v"."forecast_role"::"ForecastRole",
            "mirror_source_fg_id" = "v"."mirror_source_fg_id",
            "updated_at" = NOW()
        FROM (
            SELECT *
            FROM unnest(
                ${assignments.map((assignment) => assignment.fgId)}::text[],
                ${assignments.map((assignment) => assignment.groupId)}::text[],
                ${assignments.map((assignment) => assignment.role)}::text[],
                ${assignments.map((assignment) => assignment.mirrorSourceFgId)}::text[]
            )
        ) AS "v"(
            "fg_id",
            "forecast_group_id",
            "forecast_role",
            "mirror_source_fg_id"
        )
        WHERE "p"."fg_id" = "v"."fg_id"
    `;
}
