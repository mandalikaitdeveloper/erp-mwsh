import { useEffect, useMemo, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usePermissions } from "@/features/auth/use.permissions";
import { recipeForecastHandoff } from "@/features/forecast/recipe/recipe-search";
import { rmPlanningNavigation } from "@/features/forecast/rm/planning-navigation";
import { useGlobalSettings } from "@/features/forecast/settings/use.settings";
import { PERMISSIONS } from "@/shared/permissions";
import { PURCHASE_ORDER_READ_PERMISSIONS, anyPurchaseApprovePermission } from "@/features/purchase/po/po-permissions";
import { usePendingApprovalCount, usePurchaseSettings } from "@/features/purchase/po/use.po";
import {
    type SidebarItemConfig,
    applyApprovalInbox,
    SIDEBAR_GROUPS,
    filterSidebarGroups,
    isActiveOnTarget,
    isPathActive,
    isSidebarLeafActive,
} from "./sidebar.config";

function branchIsActive(item: SidebarItemConfig, pathname: string, search: unknown): boolean {
    if (item.url && isPathActive(pathname, item.url)) return true;
    if (item.match?.some((m) => isPathActive(pathname, m))) return true;
    if (isActiveOnTarget(item, pathname, search)) return true;
    return item.items?.some((child) => branchIsActive(child, pathname, search)) ?? false;
}

const activeItemClass =
    "bg-sidebar-accent/15 text-sidebar-accent shadow-[inset_2px_0_0_var(--sidebar-accent)] font-semibold";
const idleItemClass =
    "text-sidebar-foreground/65 hover:bg-card/[0.04] hover:text-sidebar-foreground hover:translate-x-[2px]";

function LeafItem({
    item,
    pathname,
    depth,
    onNavigate,
    collapsed,
}: {
    item: SidebarItemConfig;
    pathname: string;
    depth: number;
    onNavigate?: () => void;
    collapsed?: boolean;
}) {
    const currentSearch = useRouterState({ select: (state) => state.location.search });
    if (!item.url) return null;
    const active = isSidebarLeafActive(item, pathname, currentSearch);
    const Icon = item.icon;

    return (
        <Link
            to={item.url}
            search={item.rmPlanningGroup !== undefined ? rmPlanningNavigation(pathname, currentSearch, item.rmPlanningGroup) : item.url === "/forecast/recipe" ? recipeForecastHandoff(pathname, currentSearch) : undefined}
            aria-current={active ? "page" : undefined}
            onClick={onNavigate}
            title={collapsed ? item.title : undefined}
            className={cn(
                "group relative flex items-center gap-3 rounded-md px-3 py-2 text-[13px] transition-all duration-200",
                depth > 0 && "text-[12px]",
                collapsed && "justify-center px-0",
                active ? activeItemClass : idleItemClass,
            )}
        >
            {Icon && (
                <Icon
                    className={cn(
                        "size-4 shrink-0 transition-transform",
                        active ? "text-sidebar-accent" : "group-hover:scale-110",
                    )}
                />
            )}
            {!collapsed && <span className="truncate">{item.title}</span>}
            {!collapsed && item.badge ? (
                <span className="ml-auto rounded-full bg-sidebar-accent/15 px-1.5 text-[10px] font-bold text-sidebar-accent">
                    {item.badge}
                </span>
            ) : null}
        </Link>
    );
}

function BranchItem({
    item,
    pathname,
    depth,
    onNavigate,
    collapsed,
}: {
    item: SidebarItemConfig;
    pathname: string;
    depth: number;
    onNavigate?: () => void;
    collapsed?: boolean;
}) {
    const currentSearch = useRouterState({ select: (state) => state.location.search });
    const active = branchIsActive(item, pathname, currentSearch);
    const [open, setOpen] = useState(active);
    const [flyoutOpen, setFlyoutOpen] = useState(false);
    const Icon = item.icon;

    useEffect(() => {
        if (active) setOpen(true);
    }, [active]);

    if (collapsed) {
        return (
            <Popover open={flyoutOpen} onOpenChange={setFlyoutOpen}>
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        aria-label={item.title}
                        title={item.title}
                        className={cn(
                            "group relative flex w-full items-center justify-center rounded-md py-2 text-[13px] transition-all duration-200",
                            active ? activeItemClass : idleItemClass,
                        )}
                    >
                        {Icon && <Icon className={cn("size-4 shrink-0", active && "text-sidebar-accent")} />}
                    </button>
                </PopoverTrigger>
                <PopoverContent
                    side="right"
                    align="start"
                    sideOffset={12}
                    aria-label={item.title}
                    className="max-h-[var(--radix-popover-content-available-height)] w-64 overflow-y-auto border-sidebar-border bg-sidebar p-2 text-sidebar-foreground"
                >
                    <p className="px-3 py-2 text-sm font-semibold">{item.title}</p>
                    <NavItems
                        items={item.items ?? []}
                        pathname={pathname}
                        depth={0}
                        onNavigate={() => {
                            setFlyoutOpen(false);
                            onNavigate?.();
                        }}
                    />
                </PopoverContent>
            </Popover>
        );
    }

    return (
        <Collapsible open={open} onOpenChange={setOpen}>
            <CollapsibleTrigger
                className={cn(
                    "group flex w-full items-center gap-3 rounded-md px-3 py-2 text-[13px] transition-all duration-200",
                    depth > 0 && "text-[12px]",
                    active ? "text-sidebar-accent" : idleItemClass,
                )}
            >
                {Icon && <Icon className={cn("size-4 shrink-0", active && "text-sidebar-accent")} />}
                <span className="flex-1 truncate text-left">{item.title}</span>
                <ChevronDown
                    className={cn(
                        "size-3.5 shrink-0 transition-transform duration-200",
                        open ? "rotate-180 text-sidebar-accent" : "text-sidebar-foreground/40",
                    )}
                />
            </CollapsibleTrigger>
            <CollapsibleContent>
                <div className="ml-3 mt-1 space-y-0.5 border-l border-white/10 pl-2">
                    <NavItems items={item.items ?? []} pathname={pathname} depth={depth + 1} onNavigate={onNavigate} />
                </div>
            </CollapsibleContent>
        </Collapsible>
    );
}

function NavItems({
    items,
    pathname,
    depth,
    onNavigate,
    collapsed,
}: {
    items: SidebarItemConfig[];
    pathname: string;
    depth: number;
    onNavigate?: () => void;
    collapsed?: boolean;
}) {
    return (
        <>
            {items.map((item, idx) => {
                if (item.label) {
                    return (
                        <span
                            key={`label-${idx}`}
                            className="block px-3 pb-1 pt-3 text-[10px] font-extrabold uppercase tracking-[0.15em] text-sidebar-foreground/35"
                        >
                            {item.label}
                        </span>
                    );
                }
                if (item.items?.length) {
                    return (
                        <BranchItem
                            key={item.title ?? idx}
                            item={item}
                            pathname={pathname}
                            depth={depth}
                            onNavigate={onNavigate}
                            collapsed={collapsed}
                        />
                    );
                }
                return (
                    <LeafItem
                        key={item.title ?? idx}
                        item={item}
                        pathname={pathname}
                        depth={depth}
                        onNavigate={onNavigate}
                        collapsed={collapsed}
                    />
                );
            })}
        </>
    );
}

export function SidebarNav({
    onNavigate,
    collapsed = false,
}: {
    onNavigate?: () => void;
    collapsed?: boolean;
}) {
    const pathname = useRouterState({ select: (s) => s.location.pathname });
    const { hasAny } = usePermissions();
    const { data: settings } = useGlobalSettings(hasAny([PERMISSIONS.forecastRm.read]));
    const fgForecastActive = settings?.fg_forecast_active ?? true;

    const canApprove = hasAny(anyPurchaseApprovePermission());
    const { poApprovalEnabled } = usePurchaseSettings(hasAny(PURCHASE_ORDER_READ_PERMISSIONS));
    const { count: pendingCount } = usePendingApprovalCount(canApprove);

    const groups = useMemo(
        () => applyApprovalInbox(
            filterSidebarGroups(SIDEBAR_GROUPS, (perm) => hasAny(Array.isArray(perm) ? perm : [perm]), fgForecastActive),
            { approvalEnabled: poApprovalEnabled, pendingCount },
        ),
        [hasAny, fgForecastActive, poApprovalEnabled, pendingCount],
    );

    return (
        <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-5">
            {groups.map((group, idx) => (
                <div key={group.label ?? idx} className="flex flex-col gap-0.5">
                    {!collapsed && group.label && (
                        <span className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-sidebar-foreground/35">
                            {group.label}
                        </span>
                    )}
                    <NavItems
                        items={group.items}
                        pathname={pathname}
                        depth={0}
                        onNavigate={onNavigate}
                        collapsed={collapsed}
                    />
                </div>
            ))}
        </nav>
    );
}
