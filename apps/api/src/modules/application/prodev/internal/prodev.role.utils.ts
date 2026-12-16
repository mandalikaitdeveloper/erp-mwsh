import type { ForecastRole } from "@prisma/client";
import { suggestForecastGroups } from "../../../../lib/planning/settings.bootstrap.engine.js";

export type RoleCandidate = {
    id: string;
    sku: string;
    name: string;
    is_others: boolean;
    category: { slug: string; name: string };
    size: { size: number } | null;
};

export const ROLE_CANDIDATE_SELECT = {
    id: true, sku: true, name: true, is_others: true,
    category: { select: { slug: true, name: true } },
    size: { select: { size: true } },
} as const;

/**
 * Role per FG item id, from the same suggestion the Forecast group bootstrap uses (`resolveRole`).
 * Items with the same normalized name are group mates for the anchor rules. The engine row key is the item id
 * and `is_others` is the item flag, as the FG item bootstrap of Forecast Settings (S8 BR10).
 */
export const suggestRoles = (candidates: RoleCandidate[]): Map<string, ForecastRole | null> => {
    const suggestion = suggestForecastGroups(candidates.map((item) => ({
        key: item.id,
        code: item.sku,
        name: item.name,
        is_others: item.is_others,
        category_slug: item.category.slug,
        category_name: item.category.name,
        size: item.size?.size ?? 0,
        distribution_percentage: 0,
        reference_distribution_percentage: null,
        safety_percentage: 0,
    })));
    return new Map(suggestion.groups.flatMap((group) => group.members.map((member) => [member.key, member.role] as const)));
};
