import type { ForecastRole } from "@prisma/client";
import { suggestForecastGroups } from "../../../../lib/planning/settings.bootstrap.engine.js";

export type RoleCandidate = {
    slug: string;
    code: string | null;
    name: string;
    category: { slug: string; name: string } | null;
    size: { size: number } | null;
};

export const ROLE_CANDIDATE_SELECT = {
    slug: true, code: true, name: true,
    category: { select: { slug: true, name: true } },
    size: { select: { size: true } },
} as const;

/**
 * Role per FG slug, from the same suggestion the Forecast group bootstrap uses (`resolveRole`).
 * FG with the same normalized name are group mates for the anchor rules.
 */
export const suggestRoles = (candidates: RoleCandidate[]): Map<string, ForecastRole | null> => {
    // Prodev keeps its old FG until S9: the engine rows are keyed by the FG slug (no `is_others`, so the category decides).
    const suggestion = suggestForecastGroups(candidates.map((fg) => ({
        key: fg.slug,
        code: fg.code,
        name: fg.name,
        category_slug: fg.category?.slug ?? null,
        category_name: fg.category?.name ?? "",
        size: fg.size?.size ?? 0,
        distribution_percentage: 0,
        reference_distribution_percentage: null,
        safety_percentage: 0,
    })));
    return new Map(suggestion.groups.flatMap((group) => group.members.map((member) => [member.key, member.role] as const)));
};
