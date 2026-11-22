import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, MapPin, Pencil, Trash2, History, Store } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { usePageTitle } from "@/components/providers/page-title";
import { PERMISSIONS } from "@/shared/permissions";
import { ParseDate, cn, formatQuantity } from "@/lib/utils";
import { OUTLET_TYPE_LABELS, OUTLET_TYPE_STYLES } from "@/features/outlet/outlet.schema";
import { useWarehouse, useWarehouseActions } from "../use.warehouse";
import type { QueryWarehouseStockDTO } from "@erp/shared/warehouse/stock/stock.schema";
import { WarehouseStockSection } from "../stock/components/stock-section";
import { StockOpnameToleranceDialog } from "../stock-opname/components/tolerance-dialog";
import { WarehouseFormDialog } from "./warehouse-form-dialog";
import { WAREHOUSE_TYPE_LABELS, WAREHOUSE_STOCK_ROLE_LABELS } from "../warehouse.constants";
import { WarehouseTransferSection } from "../transfer/components/warehouse-transfer-section";
import { WarehouseSupplySection } from "./warehouse-supply-section";

interface Props {
    slug: string;
    /** Stok section list state, from the URL search of the route (FD04). */
    query: QueryWarehouseStockDTO;
    navigate: (next: QueryWarehouseStockDTO, replace?: boolean) => void;
}

export function WarehouseDetail({ slug, query, navigate: navigateStock }: Props) {
    const navigate = useNavigate();
    const { warehouse, isLoading } = useWarehouse(undefined, slug);
    const { remove, restore } = useWarehouseActions();
    const [editOpen, setEditOpen] = useState(false);
    const [toleranceOpen, setToleranceOpen] = useState(false);
    // The topbar breadcrumb showed "ERP > ERP" on this page (QA Q9).
    usePageTitle(warehouse ? `Detail Gudang — ${warehouse.name}` : "Detail Gudang");

    if (isLoading || !warehouse) {
        return (
            <div className="flex flex-col gap-5">
                <div className="h-4 w-32 bg-muted rounded animate-pulse" />
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="p-6 flex flex-col gap-3">
                        <div className="h-6 w-1/3 bg-muted rounded animate-pulse" />
                        <div className="h-4 w-1/4 bg-muted rounded animate-pulse" />
                    </CardContent>
                </Card>
            </div>
        );
    }

    const isTrashed = warehouse.deleted_at != null;
    const outlets = warehouse.outlets ?? [];

    return (
        <div className="flex flex-col gap-5">
            <Link
                to="/warehouse"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground w-fit"
            >
                <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Daftar
            </Link>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div className="flex flex-col gap-1.5">
                            <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                                {warehouse.name}
                            </h1>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-tight">
                                    {warehouse.slug}
                                </span>
                                <span
                                    className={cn(
                                        "rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest",
                                        isTrashed
                                            ? "bg-destructive/10 text-destructive border-destructive/25"
                                            : "bg-success/10 text-success border-success/25",
                                    )}
                                >
                                    {isTrashed ? "Trash" : "Aktif"}
                                </span>
                                {warehouse.type.map((t) => (
                                    <span
                                        key={t}
                                        className={cn(
                                            "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border",
                                            t === "FINISH_GOODS"
                                                ? "bg-primary/10 text-primary border-primary/20"
                                                : "bg-info/10 text-info border-info/25",
                                        )}
                                    >
                                        {WAREHOUSE_TYPE_LABELS[t]}
                                    </span>
                                ))}
                                <span
                                    className={cn(
                                        "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border",
                                        warehouse.stock_role === "QC_INCOMING"
                                            ? "bg-warning/10 text-warning border-warning/25"
                                            : "bg-muted text-muted-foreground border-border",
                                    )}
                                >
                                    {WAREHOUSE_STOCK_ROLE_LABELS[warehouse.stock_role] ?? warehouse.stock_role}
                                </span>
                            </div>
                            {warehouse.stock_role === "STANDARD" && (
                                <div className="mt-1 flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                        Toleransi SO: {formatQuantity(warehouse.opname_tolerance_pct, 2)} %
                                    </span>
                                    {!isTrashed && (
                                        <Can perm={PERMISSIONS.warehouse.opnameTolerance}>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="xs"
                                                onClick={() => setToleranceOpen(true)}
                                                className="border-info/25 text-info hover:bg-info/10 font-bold"
                                            >
                                                Ubah toleransi
                                            </Button>
                                        </Can>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            {isTrashed ? (
                                <Can allOf={[PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.restore]}>
                                    <ConfirmDialog
                                        trigger={
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                disabled={restore.isPending}
                                                className="font-bold bg-success/10 text-success hover:bg-success/10 border-success/25"
                                            >
                                                <History className="h-4 w-4 mr-2" /> Pulihkan
                                            </Button>
                                        }
                                        title="Pulihkan Gudang"
                                        description={`Pulihkan gudang "${warehouse.name}" dari trash kembali ke daftar aktif?`}
                                        confirmLabel="Ya, Pulihkan"
                                        onConfirm={() =>
                                            restore.mutate(slug, {
                                                onSuccess: () => navigate({ to: "/warehouse" }),
                                            })
                                        }
                                    />
                                </Can>
                            ) : (
                                <>
                                    <Can allOf={[PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.update]}>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="font-bold text-info hover:bg-info/10 border-info/25"
                                            onClick={() => setEditOpen(true)}
                                        >
                                            <Pencil className="h-4 w-4 mr-2" /> Edit
                                        </Button>
                                    </Can>
                                    <Can allOf={[PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.delete]}>
                                        <ConfirmDialog
                                            trigger={
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={remove.isPending}
                                                    className="font-bold text-destructive hover:bg-destructive/10 border-destructive/30"
                                                >
                                                    <Trash2 className="h-4 w-4 mr-2" /> Hapus
                                                </Button>
                                            }
                                            title="Hapus Gudang"
                                            description={`Pindahkan gudang "${warehouse.name}" ke trash? Data masih bisa dipulihkan dari menu Trash.`}
                                            confirmLabel="Ya, Hapus"
                                            variant="destructive"
                                            onConfirm={() =>
                                                remove.mutate(slug, {
                                                    onSuccess: () => navigate({ to: "/warehouse" }),
                                                })
                                            }
                                        />
                                    </Can>
                                </>
                            )}
                        </div>
                    </div>
                </CardHeader>

                <CardContent className="p-6 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                            Alamat
                        </label>
                        <p className="text-sm text-foreground">{warehouse.address ?? "—"}</p>
                    </div>
                    <div>
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                            Koordinat
                        </label>
                        <p className="font-mono text-xs text-foreground flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                            {warehouse.latitude ?? "—"}, {warehouse.longitude ?? "—"}
                        </p>
                    </div>
                    <div>
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                            Dibuat
                        </label>
                        <p className="text-xs text-foreground uppercase">{ParseDate(warehouse.created_at)}</p>
                    </div>
                    <div>
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                            Diperbarui
                        </label>
                        <p className="text-xs text-foreground uppercase">{ParseDate(warehouse.updated_at)}</p>
                        <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                            oleh {warehouse.updated_by ?? "—"}
                        </p>
                    </div>
                </CardContent>
            </Card>

            <WarehouseTransferSection warehouse={warehouse} />

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 border-b border-border">
                    <h2 className="text-sm font-black uppercase tracking-widest text-foreground flex items-center gap-2">
                        <Store className="h-4 w-4 text-muted-foreground" />
                        Outlet Yang Disuplai ({outlets.length})
                    </h2>
                </CardHeader>
                <CardContent className="p-6">
                    {outlets.length === 0 ? (
                        <p className="text-xs text-muted-foreground font-medium">
                            Belum menyuplai outlet manapun.
                        </p>
                    ) : (
                        <ul className="flex flex-col gap-2">
                            {outlets.map((o) => (
                                <li
                                    key={o.slug}
                                    className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
                                >
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span
                                            className={cn(
                                                "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border shrink-0",
                                                OUTLET_TYPE_STYLES[o.type] ?? "bg-muted text-foreground border-border",
                                            )}
                                        >
                                            {OUTLET_TYPE_LABELS[o.type]}
                                        </span>
                                        <span className="text-sm font-bold text-foreground truncate">
                                            {o.name}
                                        </span>
                                        <span className="font-mono text-[10px] text-muted-foreground uppercase shrink-0">
                                            {o.code}
                                        </span>
                                    </div>
                                    <span className="text-[10px] font-black text-success bg-success/10 border border-success/25 rounded-sm px-1.5 py-0.5 shrink-0">
                                        Prioritas {o.priority}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </CardContent>
            </Card>

            <WarehouseSupplySection warehouse={warehouse} />

            {!isTrashed && (
                <Can perm={PERMISSIONS.warehouse.stockRead}>
                    <WarehouseStockSection slug={slug} warehouseTypes={warehouse.type} query={query} navigate={navigateStock} />
                </Can>
            )}

            <WarehouseFormDialog open={editOpen} warehouse={warehouse} onOpenChange={setEditOpen} />
            {warehouse.stock_role === "STANDARD" && (
                <StockOpnameToleranceDialog
                    open={toleranceOpen}
                    onOpenChange={setToleranceOpen}
                    warehouseSlug={warehouse.slug}
                    warehouseName={warehouse.name}
                    currentTolerancePct={warehouse.opname_tolerance_pct}
                />
            )}
        </div>
    );
}
