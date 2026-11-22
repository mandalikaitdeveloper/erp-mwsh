import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Pencil, Warehouse as WarehouseIcon } from "lucide-react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import { WAREHOUSE_TYPE_LABELS } from "../warehouse.constants";
import { WarehouseSupplyDialog } from "./warehouse-supply-dialog";

interface Props { warehouse: ResponseWarehouseDTO }

export function WarehouseSupplySection({ warehouse }: Props) {
    const permissions = usePermissions();
    const canEdit = permissions.has(PERMISSIONS.warehouse.read) && permissions.has(PERMISSIONS.warehouse.update);
    const [direction, setDirection] = useState<"supplied-from" | "supplies-to" | null>(null);
    if (warehouse.stock_role !== "STANDARD" || warehouse.deleted_at != null) return null;
    const sections = [
        { key: "supplied-from" as const, title: "Dipasok dari", items: warehouse.supplied_from ?? [], empty: "Gudang ini belum punya gudang pemasok." },
        { key: "supplies-to" as const, title: "Gudang yang Dipasok", items: warehouse.supplies_to ?? [], empty: "Gudang ini belum memasok gudang lain." },
    ];
    return <>
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="p-4 md:p-6 border-b border-border">
                <h2 className="text-sm font-black uppercase tracking-widest text-foreground flex items-center gap-2"><WarehouseIcon className="h-4 w-4 text-muted-foreground" />Jaringan Pasokan Gudang</h2>
            </CardHeader>
            <CardContent className="p-4 md:p-6 grid gap-6 md:grid-cols-2">
                {sections.map((section) => <section key={section.key} aria-label={section.title}>
                    <div className="mb-3 flex items-center justify-between gap-2">
                        <h3 className="text-xs font-black uppercase tracking-wide text-foreground">{section.title} ({section.items.length})</h3>
                        {canEdit && <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" aria-label={`Ubah ${section.title}`} onClick={() => setDirection(section.key)}><Pencil className="mr-1 h-3.5 w-3.5" />Ubah</Button>}
                    </div>
                    {section.items.length === 0 ? <p className="text-xs text-muted-foreground">{section.empty}</p> : <ul className="flex flex-col gap-2">{section.items.map((item) => <li key={item.slug} className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
                        <span className="flex flex-wrap gap-1">{item.type.map((type) => <span key={type} className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", type === "FINISH_GOODS" ? "border-primary/20 bg-primary/10 text-primary" : "border-info/25 bg-info/10 text-info")}>{WAREHOUSE_TYPE_LABELS[type]}</span>)}</span>
                        {permissions.has(PERMISSIONS.warehouse.read) ? <Link to="/warehouse/$slug" params={{ slug: item.slug }} className="truncate text-sm font-bold text-foreground hover:text-primary">{item.name}</Link> : <span className="truncate text-sm font-bold text-foreground">{item.name}</span>}
                    </li>)}</ul>}
                </section>)}
            </CardContent>
        </Card>
        {direction && <WarehouseSupplyDialog open warehouse={warehouse} direction={direction} onOpenChange={(open) => { if (!open) setDirection(null); }} />}
    </>;
}
