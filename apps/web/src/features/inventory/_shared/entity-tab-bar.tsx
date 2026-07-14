import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export type EntityTab = { key: string; label: string; url: string };

export const STOCK_TABS: EntityTab[] = [
    { key: "FG", label: "Finished Goods", url: "/inventory/fg/stock" },
    { key: "RM", label: "Raw Material", url: "/inventory/rm/stock" },
];

export const MOVEMENT_TABS: EntityTab[] = [
    { key: "FG", label: "Finished Goods", url: "/inventory/fg/movement" },
    { key: "RM", label: "Raw Material", url: "/inventory/rm/movement" },
];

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
