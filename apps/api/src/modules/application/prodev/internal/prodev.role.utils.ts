import type { ForecastRole } from "@prisma/client";
import { suggestForecastGroups } from "../../../../lib/planning/settings.bootstrap.engine.js";

export type RoleCandidate = {
    slug: string;
    code: string | null;
    name: string;
    category: { slug: string; name: string } | null;
    size: { size: number } | null;
};

type LegacySuggestion = { groups: Array<{ members: Array<{ fg_slug: string; role: ForecastRole | null }> }> };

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
    // S8 T4 moved the engine DTO to `item_id`; the engine moves in T11. Prodev keeps its old FG keyed by slug until S9, so it
    // reads the members through this view. T11 must give the engine an input this call can still key by slug, or move it here.
    const suggestion = suggestForecastGroups(candidates.map((fg) => ({
        fg_slug: fg.slug,
        fg_code: fg.code,
        fg_name: fg.name,
        category_slug: fg.category?.slug ?? null,
        category_name: fg.category?.name ?? "",
        size: fg.size?.size ?? 0,
        distribution_percentage: 0,
        reference_distribution_percentage: null,
        safety_percentage: 0,
    }))) as unknown as LegacySuggestion;
    return new Map(suggestion.groups.flatMap((group) => group.members.map((member) => [member.fg_slug, member.role] as const)));
};
