import type { ResponseForecastGroupMembershipDTO } from "@erp/shared/forecast/settings/group.schema";
import type { Prisma } from "@prisma/client";
import {
    normalizeForecastGroupName,
    suggestForecastGroups,
} from "../../src/lib/planning/settings.bootstrap.engine.js";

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
                return {
                    fg_code: fgCode,
                    role: member.role,
                };
            }),
        }))
        .sort((left, right) => left.name_key.localeCompare(right.name_key));
}

export type ForecastGroupSeedChange = {
    fgId: string;
    fgCode: string;
    groupId: string | null;
    groupNameKey: string | null;
    role: ResponseForecastGroupMembershipDTO["role"] | null;
};

export type ForecastGroupSeedPreview = {
    createGroups: Array<{ name: string; name_key: string }>;
    changes: ForecastGroupSeedChange[];
};

/** The same complete mutation plan is used by dry-run and apply. */
export async function previewForecastGroupSeedPlans(
    tx: Prisma.TransactionClient,
    plans: ForecastGroupSeedPlan[],
    managedFgCodes: string[],
    actorEmail: string,
): Promise<ForecastGroupSeedPreview> {
    const plannedCodes = plans.flatMap((plan) => plan.members.map((member) => member.fg_code));
    const requiredCodes = [...new Set([...managedFgCodes, ...plannedCodes])];
    // An FG is an item with the FG role (IM1); its code is the item SKU, its params hang on the role row.
    const itemRows = await tx.item.findMany({
        where: { sku: { in: requiredCodes }, fg_detail: { isNot: null } },
        select: {
            id: true, sku: true, deleted_at: true,
            fg_detail: { select: { forecast_param: { select: {
                forecast_group_id: true, forecast_role: true,
                forecast_group: { select: { id: true, name_key: true, created_by: true } },
            } } } },
        },
    });
    const finishGoods = itemRows.map((row) => ({
        id: row.id, code: row.sku, deleted_at: row.deleted_at,
        forecast_param: row.fg_detail?.forecast_param ?? null,
    }));
    const byCode = new Map(finishGoods.map((row) => [row.code, row]));
    for (const code of plannedCodes) {
        if (!byCode.get(code)?.forecast_param) {
            throw new Error(`Seed Forecast Group tidak menemukan Finish Good/param ${code}`);
        }
    }
    const groups = await tx.forecastGroup.findMany({
        where: { name_key: { in: plans.map((plan) => plan.name_key) } },
        select: { id: true, name_key: true, created_by: true },
    });
    const byNameKey = new Map(groups.map((row) => [row.name_key, row]));
    const changes: ForecastGroupSeedChange[] = [];
    const assignedIds = new Set<string>();
    const createGroups: ForecastGroupSeedPreview["createGroups"] = [];
    for (const plan of plans) {
        const group = byNameKey.get(plan.name_key);
        if (group && group.created_by !== actorEmail) continue;
        let assignable = false;
        for (const member of plan.members) {
            const fg = byCode.get(member.fg_code)!;
            const param = fg.forecast_param!;
            if (fg.deleted_at || (param.forecast_group && param.forecast_group.created_by !== actorEmail)) continue;
            assignedIds.add(fg.id);
            assignable = true;
            if (param.forecast_group?.name_key === plan.name_key &&
                param.forecast_role === member.role) continue;
            changes.push({ fgId: fg.id, fgCode: fg.code, groupId: group?.id ?? null, groupNameKey: plan.name_key,
                role: member.role });
        }
        if (!group && assignable) createGroups.push({ name: plan.name, name_key: plan.name_key });
    }
    for (const code of managedFgCodes) {
        const fg = byCode.get(code);
        const param = fg?.forecast_param;
        if (!fg || fg.deleted_at || !param?.forecast_group ||
            param.forecast_group.created_by !== actorEmail || assignedIds.has(fg.id)) continue;
        changes.push({ fgId: fg.id, fgCode: fg.code, groupId: null, groupNameKey: null,
            role: null });
    }
    return { createGroups, changes };
}

export async function applyForecastGroupSeedPlans(
    tx: Prisma.TransactionClient,
    plans: ForecastGroupSeedPlan[],
    managedFgCodes: string[],
    actorEmail: string,
): Promise<ForecastGroupSeedPreview> {
    const preview = await previewForecastGroupSeedPlans(tx, plans, managedFgCodes, actorEmail);
    if (preview.createGroups.length > 0) {
        await tx.forecastGroup.createMany({
            data: preview.createGroups.map((group) => ({ ...group, created_by: actorEmail, updated_by: actorEmail })),
            skipDuplicates: true,
        });
    }
    if (preview.changes.length === 0) return preview;
    const groups = await tx.forecastGroup.findMany({
        where: { name_key: { in: preview.changes.flatMap((row) => row.groupNameKey ? [row.groupNameKey] : []) } },
        select: { id: true, name_key: true, created_by: true },
    });
    const byNameKey = new Map(groups.map((group) => [group.name_key, group]));
    const assignments = preview.changes.map((change) => {
        const group = change.groupNameKey ? byNameKey.get(change.groupNameKey) : null;
        if (change.groupNameKey && (!group || group.created_by !== actorEmail)) {
            throw new Error(`Kepemilikan Forecast Group berubah: ${change.groupNameKey}`);
        }
        return { ...change, groupId: group?.id ?? null };
    });
    await tx.$executeRaw`
        UPDATE "finish_good_forecast_params" AS "p"
        SET "forecast_group_id" = "v"."forecast_group_id",
            "forecast_role" = "v"."forecast_role"::"ForecastRole",
            "updated_at" = NOW()
        FROM (SELECT * FROM unnest(
            ${assignments.map((row) => row.fgId)}::text[],
            ${assignments.map((row) => row.groupId)}::text[],
            ${assignments.map((row) => row.role)}::text[]
        )) AS "v"("fg_id", "forecast_group_id", "forecast_role")
        WHERE "p"."fg_id" = "v"."fg_id"
            AND ("p"."forecast_group_id", "p"."forecast_role")
                IS DISTINCT FROM ("v"."forecast_group_id", "v"."forecast_role"::"ForecastRole")
    `;
    return preview;
}
