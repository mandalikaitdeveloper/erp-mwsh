// MOCK — migrate when BE ships /recomendation-v2/fp-local
import { useState, useMemo } from "react";
import { Rows3, Send, PackageCheck, TrendingUp, Store } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import type { ColumnDef } from "@tanstack/react-table";
import type { RecomFPLocal } from "../_types";
import { RecomScaffold, GroupBar, RekomBar, CoverageBadge, type RecomKpi } from "../_components";

const ALL_PERIODS = ["Juni 2026", "Juli 2026"];

const SEED: RecomFPLocal[] = [
    { id: 1, produk: "Rosé Skincare Face Serum 60ml", outlet: "Toko Jakarta Pusat", forecast: 200, stok_gudang: 1200, rekomendasi: 0, periode: "Juni 2026" },
    { id: 2, produk: "Rosé Skincare Face Serum 60ml", outlet: "Online Store", forecast: 350, stok_gudang: 1200, rekomendasi: 180, periode: "Juni 2026" },
    { id: 3, produk: "Rosé Skincare Toner 30ml", outlet: "Online Store", forecast: 180, stok_gudang: 180, rekomendasi: 200, periode: "Juni 2026" },
    { id: 4, produk: "Rosé Skincare Toner 30ml", outlet: "Pop-up Mall Central Park", forecast: 60, stok_gudang: 180, rekomendasi: 80, periode: "Juni 2026" },
    { id: 5, produk: "Rosé Skincare Eye Cream 15ml", outlet: "Online Store", forecast: 80, stok_gudang: 750, rekomendasi: 0, periode: "Juni 2026" },
    { id: 6, produk: "Rosé Skincare Moisturizer 50ml", outlet: "Online Store", forecast: 200, stok_gudang: 320, rekomendasi: 220, periode: "Juni 2026" },
    { id: 7, produk: "Rosé Skincare Body Lotion 100ml", outlet: "Toko Jakarta Pusat", forecast: 120, stok_gudang: 480, rekomendasi: 50, periode: "Juni 2026" },
    { id: 8, produk: "Rosé Skincare Lip Serum 20ml", outlet: "Online Store", forecast: 100, stok_gudang: 620, rekomendasi: 0, periode: "Juni 2026" },
    { id: 9, produk: "Rosé Skincare Face Serum 60ml", outlet: "Online Store", forecast: 380, stok_gudang: 900, rekomendasi: 200, periode: "Juli 2026" },
    { id: 10, produk: "Rosé Skincare Toner 30ml", outlet: "Pop-up Mall Central Park", forecast: 70, stok_gudang: 350, rekomendasi: 80, periode: "Juli 2026" },
];

export function MockRecomFPLocalPage() {
    usePageTitle("FP Local");
    const [search, setSearch] = useState("");
    const [periode, setPeriode] = useState("Juni 2026");

    const filtered = useMemo(() => {
        let list = SEED.filter((r) => r.periode === periode);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((r) => r.produk.toLowerCase().includes(q) || r.outlet.toLowerCase().includes(q));
        }
        return list;
    }, [search, periode]);

    const maxRekom = useMemo(() => Math.max(...filtered.map((r) => r.rekomendasi), 1), [filtered]);

    const byOutlet = useMemo(() => {
        const acc = new Map<string, number>();
        for (const r of filtered) acc.set(r.outlet, (acc.get(r.outlet) ?? 0) + r.rekomendasi);
        return [...acc.entries()].map(([label, value]) => ({ label, value }));
    }, [filtered]);

    const kpis = useMemo<RecomKpi[]>(() => [
        { label: "Total Baris", value: filtered.length, icon: Rows3, color: "text-primary", bg: "bg-primary/10" },
        { label: "Total Rekomendasi", value: filtered.reduce((s, r) => s + r.rekomendasi, 0), icon: Send, color: "text-blue-600", bg: "bg-blue-50" },
        { label: "Perlu Suplai", value: filtered.filter((r) => r.rekomendasi > 0).length, icon: PackageCheck, color: "text-amber-600", bg: "bg-amber-50" },
        { label: "Total Forecast", value: filtered.reduce((s, r) => s + r.forecast, 0), icon: TrendingUp, color: "text-emerald-600", bg: "bg-emerald-50" },
    ], [filtered]);

    const columns = useMemo<ColumnDef<RecomFPLocal>[]>(() => [
        { accessorKey: "produk", header: "Produk", cell: ({ row }) => <span className="text-sm font-medium">{row.original.produk}</span> },
        { accessorKey: "outlet", header: "Outlet", cell: ({ row }) => <span className="text-sm">{row.original.outlet}</span> },
        { accessorKey: "forecast", header: "Forecast", cell: ({ row }) => <span className="font-mono text-xs">{row.original.forecast.toLocaleString("id-ID")}</span> },
        { accessorKey: "stok_gudang", header: "Stok Gudang", cell: ({ row }) => <span className="font-mono text-xs">{row.original.stok_gudang.toLocaleString("id-ID")}</span> },
        { accessorKey: "rekomendasi", header: "Rekomendasi", cell: ({ row }) => <RekomBar value={row.original.rekomendasi} max={maxRekom} /> },
        { id: "status", header: "Status", cell: ({ row }) => <CoverageBadge needsMore={row.original.rekomendasi > 0} /> },
    ], [maxRekom]);

    return (
        <RecomScaffold
            title="FP Local"
            subtitle="Rekomendasi distribusi lokal berdasarkan forecast outlet."
            kpis={kpis}
            viz={<GroupBar title="Rekomendasi per Outlet" icon={Store} rows={byOutlet} />}
            searchPlaceholder="Cari produk atau outlet..."
            search={search}
            onSearch={setSearch}
            periods={ALL_PERIODS}
            periode={periode}
            onPeriode={setPeriode}
            columns={columns}
            data={filtered}
        />
    );
}
