import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowRight, Pencil } from "lucide-react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { usePermissions } from "@/features/auth/use.permissions";
import { OUTLET_TYPE_LABELS, OUTLET_TYPE_STYLES } from "@/features/outlet/outlet.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import { WAREHOUSE_TYPE_LABELS } from "../warehouse.constants";
import { WarehouseSupplyDialog } from "./warehouse-supply-dialog";

type Direction = "supplied-from" | "supplies-to";
type LinkedWarehouse = NonNullable<ResponseWarehouseDTO["supplied_from"]>[number];

interface Props { warehouse: ResponseWarehouseDTO }

/**
 * Tab "Jaringan Pasokan": where stock comes from and where it goes, read left to right.
 * Only an active STANDARD Warehouse has Warehouse-to-Warehouse supply (supply ui.md).
 */
export function WarehouseNetworkSection({ warehouse }: Props) {
    const permissions = usePermissions();
    const canRead = permissions.has(PERMISSIONS.warehouse.read);
    const canEdit = canRead && permissions.has(PERMISSIONS.warehouse.update);
    const [direction, setDirection] = useState<Direction | null>(null);
    const hasWarehouseSupply = warehouse.stock_role === "STANDARD" && warehouse.deleted_at == null;
    const outlets = <OutletGroup outlets={warehouse.outlets ?? []} />;

    if (!hasWarehouseSupply) return <div className="flex flex-col gap-4">{outlets}</div>;

    const editAction = (target: Direction, title: string) =>
        canEdit ? (
            <Button type="button" variant="ghost" size="sm" aria-label={`Ubah ${title}`} onClick={() => setDirection(target)}>
                <Pencil aria-hidden="true" /> Ubah
            </Button>
        ) : null;

    return (
        <>
            <p className="text-xs text-muted-foreground">
                Stok mengalir dari gudang pemasok ke gudang ini, lalu ke gudang dan outlet yang dipasok.
            </p>
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:items-start">
                <NetworkGroup
                    title="Dipasok dari"
                    count={warehouse.supplied_from?.length ?? 0}
                    action={editAction("supplied-from", "Dipasok dari")}
                    empty="Gudang ini belum punya gudang pemasok."
                >
                    <WarehouseItems items={warehouse.supplied_from ?? []} canRead={canRead} />
                </NetworkGroup>

                <div className="flex flex-col items-center gap-1 py-1 lg:pt-10">
                    <ArrowDown aria-hidden="true" className="size-4 text-muted-foreground lg:hidden" />
                    <ArrowRight aria-hidden="true" className="hidden size-4 text-muted-foreground lg:block" />
                    <span className="max-w-48 break-words text-center rounded-md border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary">
                        {warehouse.name}
                    </span>
                    <ArrowDown aria-hidden="true" className="size-4 text-muted-foreground lg:hidden" />
                    <ArrowRight aria-hidden="true" className="hidden size-4 text-muted-foreground lg:block" />
                </div>

                <div className="flex flex-col gap-3">
                    <NetworkGroup
                        title="Gudang yang Dipasok"
                        count={warehouse.supplies_to?.length ?? 0}
                        action={editAction("supplies-to", "Gudang yang Dipasok")}
                        empty="Gudang ini belum memasok gudang lain."
                    >
                        <WarehouseItems items={warehouse.supplies_to ?? []} canRead={canRead} />
                    </NetworkGroup>
                    {outlets}
                </div>
            </div>
            {direction && (
                <WarehouseSupplyDialog open warehouse={warehouse} direction={direction} onOpenChange={(open) => { if (!open) setDirection(null); }} />
            )}
        </>
    );
}

interface GroupProps {
    title: string;
    count: number;
    action?: ReactNode;
    empty: string;
    children: ReactNode;
}

function NetworkGroup({ title, count, action, empty, children }: GroupProps) {
    return (
        <Card className="gap-0 rounded-md border-border py-0 shadow-none">
            <CardHeader className="flex min-h-11 flex-row items-center justify-between gap-2 border-b border-border px-4 py-2">
                <h2 className="text-sm font-semibold text-foreground">{title} ({count})</h2>
                {action}
            </CardHeader>
            <CardContent className="p-3">
                {count === 0 ? <p className="px-1 py-2 text-xs text-muted-foreground">{empty}</p> : children}
            </CardContent>
        </Card>
    );
}

function WarehouseItems({ items, canRead }: { items: LinkedWarehouse[]; canRead: boolean }) {
    return (
        <ul className="flex flex-col gap-2">
            {items.map((item) => (
                <li key={item.slug} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
                    {/* The link needs the global read key; a scoped reader sees the name as text (supply ui.md). */}
                    {canRead ? (
                        <Link to="/warehouse/$slug" params={{ slug: item.slug }} className="min-w-0 break-words text-sm font-semibold text-foreground hover:text-primary hover:underline">
                            {item.name}
                        </Link>
                    ) : (
                        <span className="min-w-0 break-words text-sm font-semibold text-foreground">{item.name}</span>
                    )}
                    <span className="flex shrink-0 flex-wrap justify-end gap-1">
                        {item.type.map((type) => (
                            <span key={type} className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", type === "FINISH_GOODS" ? "border-primary/20 bg-primary/10 text-primary" : "border-info/25 bg-info/10 text-info")}>
                                {WAREHOUSE_TYPE_LABELS[type]}
                            </span>
                        ))}
                    </span>
                </li>
            ))}
        </ul>
    );
}

function OutletGroup({ outlets }: { outlets: NonNullable<ResponseWarehouseDTO["outlets"]> }) {
    return (
        <NetworkGroup title="Outlet yang Disuplai" count={outlets.length} empty="Gudang ini belum menyuplai outlet.">
            <ul className="flex flex-col gap-2">
                {outlets.map((outlet) => (
                    <li key={outlet.slug} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
                        {/* The user reads the outlet name, so it wraps instead of truncating (list-and-table.md → Wrapping). */}
                        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                            <span className="break-words text-sm font-semibold text-foreground">{outlet.name}</span>
                            <span className="shrink-0 font-mono text-[10px] uppercase text-muted-foreground">{outlet.code}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                            <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", OUTLET_TYPE_STYLES[outlet.type] ?? "border-border bg-muted text-foreground")}>
                                {OUTLET_TYPE_LABELS[outlet.type]}
                            </span>
                            <span className="rounded-sm border border-border bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                                Prioritas {outlet.priority}
                            </span>
                        </div>
                    </li>
                ))}
            </ul>
        </NetworkGroup>
    );
}
