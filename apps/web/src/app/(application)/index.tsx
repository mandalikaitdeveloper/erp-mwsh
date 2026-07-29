import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { useEffect } from "react";
import { z } from "zod";
import { Boxes, FileWarning, Package, ShoppingCart } from "lucide-react";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { usePageTitle } from "@/components/providers/page-title";
import { inventoryFgQueries } from "@/features/inventory/fg/fg.queries";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { formatNumber } from "@/lib/utils";

const NoticeSchema = z.object({
    notice: z.enum(["forbidden"]).optional(),
});

export const Route = createFileRoute("/(application)/")({
    validateSearch: (search) => NoticeSchema.parse(search),
    component: Dashboard,
});

function Dashboard() {
    usePageTitle("Dashboard");
    const navigate = useNavigate();
    const setError = useSetAtom(errorAtom);
    const { notice } = Route.useSearch();

    useEffect(() => {
        if (notice === "forbidden") {
            setError({ message: "Anda tidak memiliki akses untuk halaman/aksi tersebut." });
            navigate({ to: "/", search: {}, replace: true });
        }
    }, [notice, navigate, setError]);

    const today = new Date().toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
    });

    // Dashboard itself has no permission gate — any authenticated user lands here —
    // but the KPI widgets query FG/RM data that DOES require its own read
    // permission. Gate the queries by permission so a staff account without
    // inventory:fg:read/inventory:rm:read never issues a request that 403s;
    // otherwise the global onForbidden handler bounces back to "/" and the
    // same ungated query fires again on remount, looping forever.
    const { has } = usePermissions();
    const canViewFg = has(PERMISSIONS.inventory.fgRead);
    const canViewRm = has(PERMISSIONS.inventory.rmRead);

    // Real counts from the live master endpoints (only `len` is used).
    const fg = useQuery({ ...inventoryFgQueries.list({ take: 1 }), enabled: canViewFg });
    const rm = useQuery({ ...inventoryRmQueries.list({ take: 1 }), enabled: canViewRm });

    return (
        <div className="flex w-full flex-col gap-6">
            <div className="flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
                    Ringkasan
                </span>
                <h1 className="text-2xl font-bold leading-tight tracking-tight text-foreground md:text-[28px]">
                    Dashboard
                </h1>
                <p className="text-sm text-muted-foreground">
                    Ringkasan operasional ERP Flamboyan &middot; per {today}.
                </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                    label="Produk Jadi (FG)"
                    value={canViewFg ? formatNumber(fg.data?.total) : "—"}
                    hint={canViewFg ? "SKU finish goods terdaftar" : "Anda tidak punya akses"}
                    accent="info"
                    icon={Boxes}
                    loading={canViewFg && fg.isLoading}
                />
                <KpiCard
                    label="Bahan Baku (RM)"
                    value={canViewRm ? formatNumber(rm.data?.total) : "—"}
                    hint={canViewRm ? "Item raw material terdaftar" : "Anda tidak punya akses"}
                    accent="success"
                    icon={Package}
                    loading={canViewRm && rm.isLoading}
                />
                <KpiCard
                    label="Outstanding AR"
                    value="Rp 312 Jt"
                    hint="Menunggu modul Piutang (BE)"
                    accent="warning"
                    icon={FileWarning}
                    placeholder
                />
                <KpiCard
                    label="Order Aktif"
                    value="47"
                    hint="Menunggu modul Pembelian (BE)"
                    accent="primary"
                    icon={ShoppingCart}
                    placeholder
                />
            </div>
        </div>
    );
}
