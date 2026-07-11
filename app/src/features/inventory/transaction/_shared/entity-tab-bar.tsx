import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export type EntityTab = { key: string; label: string; url: string };

/** FG / RM / Outlet tabs for the consolidated Opname (stock count) pages. */
export const OPNAME_TABS: EntityTab[] = [
    { key: "FG", label: "Finished Goods", url: "/inventory/count/fg" },
    { key: "RM", label: "Raw Material", url: "/inventory/count/rm" },
    { key: "OUTLET", label: "Outlet", url: "/inventory/count/outlet" },
];

/** FG / RM / Outlet tabs for the consolidated Penyesuaian (adjustment) pages. */
export const ADJUSTMENT_TABS: EntityTab[] = [
    { key: "FG", label: "Finished Goods", url: "/inventory/transaction/adjustment/fg" },
    { key: "RM", label: "Raw Material", url: "/inventory/transaction/adjustment/rm" },
    { key: "OUTLET", label: "Outlet", url: "/inventory/transaction/adjustment/outlet" },
];

/** FG / RM tabs for the consolidated Monitoring → Stok pages. */
export const STOCK_TABS: EntityTab[] = [
    { key: "FG", label: "Finished Goods", url: "/inventory/fg/stock" },
    { key: "RM", label: "Raw Material", url: "/inventory/rm/stock" },
];

/** FG / RM tabs for the consolidated Monitoring → Gerakan (movement) pages. */
export const MOVEMENT_TABS: EntityTab[] = [
    { key: "FG", label: "Finished Goods", url: "/inventory/fg/movement" },
    { key: "RM", label: "Raw Material", url: "/inventory/rm/movement" },
];

/**
 * FG / RM tabs for the consolidated Transfer Gudang pages. Delivery Order
 * (`/inventory/do`, the FG transfer with a fixed OUTLET destination) is a
 * distinct operation and intentionally stays a separate menu entry — the FG
 * transfer list hides this tab bar when rendered as DO.
 */
export const TRANSFER_TABS: EntityTab[] = [
    { key: "FG", label: "Finished Goods", url: "/inventory/tg" },
    { key: "RM", label: "Raw Material", url: "/inventory/tg-rm" },
];

/**
 * Underline tab bar that switches between the FG/RM/Outlet variants of a
 * transaction group. Each tab is a sibling route link — no shared state, so
 * every route keeps its own loader, validateSearch, and `?id=` detail flow.
 */
export function EntityTabBar({
    tabs,
    activeKey,
    className,
}: {
    tabs: EntityTab[];
    activeKey: string;
    className?: string;
}) {
    return (
        <div className={cn("flex items-center gap-1 border-b border-border", className)}>
            {tabs.map((tab) => {
                const active = tab.key === activeKey;
                return (
                    <Link
                        key={tab.key}
                        to={tab.url}
                        className={cn(
                            "relative px-4 py-2.5 text-xs font-bold uppercase tracking-wide transition-colors",
                            active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {tab.label}
                        {active && (
                            <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" />
                        )}
                    </Link>
                );
            })}
        </div>
    );
}
