import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";

export type RmNavigationGroup = RmPlanningGroupDTO | "ALL";

export function rmMasterRedirectGroup(group: RmPlanningGroupDTO | undefined, fgForecastActive: boolean) {
    return fgForecastActive && !group ? "FFO" as const : undefined;
}

export function rmPlanningNavigation(pathname: string, search: unknown, group: RmNavigationGroup) {
    const parsed = QueryForecastRmSchema.safeParse(search);
    // Recommendation Sementara (/forecast/rm-tmp) keeps its filters the same way.
    const current = (pathname === "/forecast/rm" || pathname === "/forecast/rm-tmp") && parsed.success ? parsed.data : {};
    const nextGroup = group === "ALL" ? undefined : group;
    return { ...current, ...(current.group !== nextGroup ? { sortBy: undefined, sortOrder: nextGroup ? "desc" as const : "asc" as const } : {}), group: nextGroup, page: 1 };
}

export function rmPlanningGroupActive(search: unknown, group: RmNavigationGroup): boolean {
    const parsed = QueryForecastRmSchema.safeParse(search);
    return (parsed.success ? parsed.data.group : undefined) === (group === "ALL" ? undefined : group);
}
