import { Link } from "@tanstack/react-router";
import { ArrowLeft, Phone, MapPin, Warehouse, Globe } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Can } from "@/components/auth/can";
import { usePageTitle } from "@/components/providers/page-title";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import { OUTLET_TYPE_LABELS, OUTLET_TYPE_STYLES } from "../outlet.schema";
import { useOutlet } from "../use.outlet";
import { resolveOutletHeaderSource } from "./detail-header";
import { OutletSupplyReadonly } from "./outlet-supply-readonly";

export function OutletDetail({ slug }: { slug: string }) {
    const { has } = usePermissions();
    const canInfo = has(PERMISSIONS.outlet.read);
    const canViewStock = has(PERMISSIONS.outlet.itemStockRead);

    const { outlet } = useOutlet(undefined, canInfo ? slug : undefined);

    const headerSource = resolveOutletHeaderSource({ outlet });
    // An outlet in Trash holds no item stock, so the action stays hidden for it (BR11).
    const stockLinkSlug = canViewStock && headerSource.state === "master" && !headerSource.isTrashed ? headerSource.slug : undefined;

    usePageTitle(headerSource.state !== "skeleton" ? `Detail Outlet — ${headerSource.name}` : "Detail Outlet");

    return (
        <div className="flex w-full flex-col gap-5">
            <div>
                <Button asChild variant="ghost" size="sm" className="gap-1.5 text-muted-foreground hover:text-foreground">
                    <Link to="/outlet">
                        <ArrowLeft className="h-4 w-4" />
                        Kembali ke Daftar
                    </Link>
                </Button>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        {headerSource.state === "skeleton" ? (
                            <div className="flex flex-col gap-2">
                                <Skeleton className="h-8 w-64" />
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <Skeleton className="h-5 w-16" />
                                    <Skeleton className="h-5 w-24" />
                                    <Skeleton className="h-5 w-14 rounded-full" />
                                    <Skeleton className="h-5 w-20 rounded-full" />
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-1.5">
                                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                                    {headerSource.name}
                                </h1>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {headerSource.code && (
                                        <span className="font-mono text-[10px] font-bold text-primary bg-primary/5 px-1.5 py-0.5 rounded-sm border border-primary/20">
                                            {headerSource.code}
                                        </span>
                                    )}
                                    <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-tight">
                                        {slug}
                                    </span>
                                    {headerSource.isTrashed ? (
                                        <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-destructive/10 text-destructive border-destructive/25">
                                            Di trash
                                        </span>
                                    ) : (
                                        <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-success/10 text-success border-success/25">
                                            Aktif
                                        </span>
                                    )}
                                    {headerSource.type && (
                                        <span
                                            className={cn(
                                                "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border",
                                                OUTLET_TYPE_STYLES[headerSource.type] ?? "bg-muted text-foreground border-border",
                                            )}
                                        >
                                            {OUTLET_TYPE_LABELS[headerSource.type] ?? headerSource.type}
                                        </span>
                                    )}
                                </div>
                            </div>
                        )}
                        {stockLinkSlug && (
                            <Button asChild variant="outline" size="sm" className="self-start">
                                <Link to="/outlet/item-stock" search={{ outlet: stockLinkSlug }}>
                                    Lihat Stok
                                </Link>
                            </Button>
                        )}
                    </div>
                </CardHeader>

                <Can perm={PERMISSIONS.outlet.read}>
                    {outlet && (
                        <CardContent className="p-6 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                                    <Phone className="h-3 w-3" /> Telepon
                                </label>
                                <span className="text-sm font-medium text-foreground">
                                    {outlet.phone ?? "—"}
                                </span>
                            </div>

                            <div>
                                <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                                    <Globe className="h-3 w-3" /> Koordinat
                                </label>
                                <span className="text-sm font-medium text-foreground font-mono">
                                    {outlet.latitude !== null && outlet.longitude !== null
                                        ? `${outlet.latitude}, ${outlet.longitude}`
                                        : "—"}
                                </span>
                            </div>

                            <div className="sm:col-span-2">
                                <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                                    <MapPin className="h-3 w-3" /> Alamat
                                </label>
                                <span className="text-sm font-medium text-foreground">
                                    {outlet.address ?? "—"}
                                </span>
                            </div>

                            <div className="sm:col-span-2">
                                <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                                    <Warehouse className="h-3 w-3" /> Warehouse Pemasok (FG)
                                </label>
                                <OutletSupplyReadonly supplies={outlet.supplies} />
                            </div>
                        </CardContent>
                    )}
                </Can>
            </Card>
        </div>
    );
}
