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
import { setErrorAtom } from "@/shared/store";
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
    const setError = useSetAtom(setErrorAtom);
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

    // Real counts from the live master endpoints (only `len` is used).
    const fg = useQuery(inventoryFgQueries.list({ take: 1 }));
    const rm = useQuery(inventoryRmQueries.list({ take: 1 }));

    return (
        <div className="flex w-full flex-col gap-6">
            <div className="flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-gold">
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
                    value={formatNumber(fg.data?.total)}
                    hint="SKU finish goods terdaftar"
                    accent="info"
                    icon={Boxes}
                    loading={fg.isLoading}
                />
                <KpiCard
                    label="Bahan Baku (RM)"
                    value={formatNumber(rm.data?.total)}
                    hint="Item raw material terdaftar"
                    accent="success"
                    icon={Package}
                    loading={rm.isLoading}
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
                    accent="gold"
                    icon={ShoppingCart}
                    placeholder
                />
            </div>
        </div>
    );
}
