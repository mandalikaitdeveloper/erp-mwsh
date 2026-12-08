import { rmPlanningNavigation } from "@/features/forecast/rm/planning-navigation";
import type { SidebarItemConfig } from "./sidebar.config";

export function isInternalNavigationUrl(url: string | undefined): url is string {
    return url !== undefined && url.startsWith("/") && !url.startsWith("//");
}

export function navigationTarget(item: SidebarItemConfig, pathname: string, search: unknown) {
    if (!isInternalNavigationUrl(item.url)) return null;
    return {
        to: item.url,
        search: item.rmPlanningGroup !== undefined
            ? rmPlanningNavigation(pathname, search, item.rmPlanningGroup)
            : item.badge !== undefined ? item.badgeSearch : undefined,
    };
}
