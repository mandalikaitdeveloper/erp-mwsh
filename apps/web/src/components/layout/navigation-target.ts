import { recipeForecastHandoff } from "@/features/forecast/recipe/recipe-search";
import { rmPlanningNavigation } from "@/features/forecast/rm/planning-navigation";
import type { SidebarItemConfig } from "./sidebar.config";

export function navigationTarget(item: SidebarItemConfig, pathname: string, search: unknown) {
    if (!item.url?.startsWith("/") || item.url.startsWith("//")) return null;
    return {
        to: item.url,
        search: item.rmPlanningGroup !== undefined
            ? rmPlanningNavigation(pathname, search, item.rmPlanningGroup)
            : item.url === "/forecast/recipe" ? recipeForecastHandoff(pathname, search) : undefined,
    };
}
