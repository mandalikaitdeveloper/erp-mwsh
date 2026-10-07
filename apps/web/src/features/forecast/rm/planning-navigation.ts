import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";

export type RmNavigationGroup = RmPlanningGroupDTO | "ALL";

export function rmMasterRedirectGroup(group: RmPlanningGroupDTO | undefined, fgForecastActive: boolean) {
    return fgForecastActive && !group ? "FFO" as const : undefined;
}

export function rmPlanningNavigation(pathname: string, search: unknown, group: RmNavigationGroup) {
    const parsed = QueryForecastRmSchema.safeParse(search);
    const current = pathname === "/forecast/rm" && parsed.success ? parsed.data : {};
    return { ...current, group: group === "ALL" ? undefined : group, page: 1 };
}

export function rmPlanningGroupActive(search: unknown, group: RmNavigationGroup): boolean {
    const parsed = QueryForecastRmSchema.safeParse(search);
    return (parsed.success ? parsed.data.group : undefined) === (group === "ALL" ? undefined : group);
}
