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
import { OutletSupplyDialog } from "../outlet-supply/components/outlet-supply-dialog";
import { WarehouseSupplyDialog } from "./warehouse-supply-dialog";

type LinkedWarehouse = NonNullable<ResponseWarehouseDTO["supplied_from"]>[number];

interface Props { warehouse: ResponseWarehouseDTO }

const SUPPLIED_FROM_EMPTY = "Gudang ini belum punya gudang pemasok. Pemasok diatur di Detail Gudang pemasok, bagian Gudang yang Dipasok.";
/** BR12: a main Warehouse is never the receiver of a supply relation. */
const SUPPLIED_FROM_MAIN = "Gudang utama tidak dipasok gudang lain";
const SUPPLIED_FROM_NOTE = "Pemasok diatur di Detail Gudang pemasok, bagian Gudang yang Dipasok.";

/**
 * Tab "Jaringan Pasokan": where stock comes from and where it goes, read left to right.
 * Only an active STANDARD Warehouse has Warehouse-to-Warehouse supply (supply ui.md).
 */
export function WarehouseNetworkSection({ warehouse }: Props) {
    const permissions = usePermissions();
    const canRead = permissions.has(PERMISSIONS.warehouse.read);
    // BR7 / BR11: "Gudang yang Dipasok" and "Outlet yang Disuplai" each have their own key set.
    const canEditSupplies = permissions.hasAll([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.update]);
    // The Outlet option read (GET /outlet) needs outlet:read, so the dialog needs it too.
    const canEditOutlets = permissions.hasAll([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.update, PERMISSIONS.outlet.update, PERMISSIONS.outlet.read]);
    const canReadOutlet = permissions.has(PERMISSIONS.outlet.read);
    const [supplyOpen, setSupplyOpen] = useState(false);
    const [outletOpen, setOutletOpen] = useState(false);
    const hasWarehouseSupply = warehouse.stock_role === "STANDARD" && warehouse.deleted_at == null;
    // AC12: only a Finished Goods Warehouse that is not trashed supplies Outlets.
    const canEditOutletSupply = canEditOutlets && warehouse.type.includes("FINISH_GOODS") && warehouse.deleted_at == null;
    const outletAction = canEditOutletSupply ? (
        <Button type="button" variant="ghost" size="sm" aria-label="Ubah Outlet yang Disuplai" onClick={() => setOutletOpen(true)}>
            <Pencil aria-hidden="true" /> Ubah
        </Button>
    ) : null;
    const outlets = <OutletGroup outlets={warehouse.outlets ?? []} action={outletAction} canRead={canReadOutlet} />;
    const dialogs = (
        <>
            {outletOpen && <OutletSupplyDialog open warehouse={warehouse} onOpenChange={(open) => { if (!open) setOutletOpen(false); }} />}
        </>
    );

    if (!hasWarehouseSupply) return <div className="flex flex-col gap-4">{outlets}{dialogs}</div>;

    const suppliesAction = canEditSupplies ? (
        <Button type="button" variant="ghost" size="sm" aria-label="Ubah Gudang yang Dipasok" onClick={() => setSupplyOpen(true)}>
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
                    empty={warehouse.main_kind != null ? SUPPLIED_FROM_MAIN : SUPPLIED_FROM_EMPTY}
                    note={SUPPLIED_FROM_NOTE}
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
                        action={suppliesAction}
                        empty="Gudang ini belum memasok gudang lain."
                    >
                        <WarehouseItems items={warehouse.supplies_to ?? []} canRead={canRead} />
                    </NetworkGroup>
                    {outlets}
                </div>
            </div>
            {supplyOpen && (
                <WarehouseSupplyDialog open warehouse={warehouse} onOpenChange={(open) => { if (!open) setSupplyOpen(false); }} />
            )}
            {dialogs}
        </>
    );
}

interface GroupProps {
    title: string;
    count: number;
    action?: ReactNode;
    empty: string;
    note?: string;
    children?: ReactNode;
}

function NetworkGroup({ title, count, action, empty, note, children }: GroupProps) {
    return (
        <Card className="gap-0 rounded-md border-border py-0 shadow-none">
            <CardHeader className="flex min-h-11 flex-row items-center justify-between gap-2 border-b border-border px-4 py-2">
                <h2 className="text-sm font-semibold text-foreground">{title} ({count})</h2>
                {action}
            </CardHeader>
            <CardContent className="p-3">
                {count === 0 ? (
                    <p className="px-1 py-2 text-xs text-muted-foreground">{empty}</p>
                ) : (
                    <>
                        {children}
                        {note && <p className="px-1 pt-2 text-xs text-muted-foreground">{note}</p>}
                    </>
                )}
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

function OutletGroup({ outlets, action, canRead }: { outlets: NonNullable<ResponseWarehouseDTO["outlets"]>; action: ReactNode; canRead: boolean }) {
    return (
        <NetworkGroup title="Outlet yang Disuplai" count={outlets.length} action={action} empty="Gudang ini belum menyuplai outlet.">
            <ul className="flex flex-col gap-2">
                {outlets.map((outlet) => (
                    <li key={outlet.slug} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
                        {/* The user reads the outlet name, so it wraps instead of truncating (list-and-table.md → Wrapping). */}
                        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                            {/* The link needs outlet:read; without it the name is plain text (ui.md, Outlet yang Disuplai). */}
                            {canRead ? (
                                <Link to="/outlet/$slug" params={{ slug: outlet.slug }} className="break-words text-sm font-semibold text-foreground hover:text-primary hover:underline">
                                    {outlet.name}
                                </Link>
                            ) : (
                                <span className="break-words text-sm font-semibold text-foreground">{outlet.name}</span>
                            )}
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
