// MOCK — migrate when BE ships /recomendation-v2/tester
import { useState, useMemo } from "react";
import { Rows3, Send, PackageCheck, TrendingUp, Truck } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import type { ColumnDef } from "@tanstack/react-table";
import type { RecomTester } from "../_types";
import { RecomScaffold, GroupBar, RekomBar, CoverageBadge, type RecomKpi } from "../_components";

const ALL_PERIODS = ["Juni 2026", "Juli 2026"];

const SEED: RecomTester[] = [
    { id: 1, produk: "Tester Face Serum 60ml", distributor: "PT Distribusi Makmur", forecast_tester: 100, stok: 250, rekomendasi: 0, periode: "Juni 2026" },
    { id: 2, produk: "Tester Toner 30ml", distributor: "PT Distribusi Makmur", forecast_tester: 60, stok: 80, rekomendasi: 50, periode: "Juni 2026" },
    { id: 3, produk: "Tester Eye Cream 15ml", distributor: "CV Sejahtera Abadi", forecast_tester: 40, stok: 25, rekomendasi: 45, periode: "Juni 2026" },
    { id: 4, produk: "Tester Moisturizer 50ml", distributor: "CV Sejahtera Abadi", forecast_tester: 80, stok: 120, rekomendasi: 20, periode: "Juni 2026" },
    { id: 5, produk: "Tester Face Serum 60ml", distributor: "PT Global Distribusi", forecast_tester: 70, stok: 250, rekomendasi: 0, periode: "Juni 2026" },
    { id: 6, produk: "Tester Body Lotion 100ml", distributor: "PT Global Distribusi", forecast_tester: 50, stok: 30, rekomendasi: 55, periode: "Juni 2026" },
    { id: 7, produk: "Tester Lip Serum 20ml", distributor: "CV Prima Jaya", forecast_tester: 30, stok: 10, rekomendasi: 35, periode: "Juni 2026" },
    { id: 8, produk: "Tester Face Serum 60ml", distributor: "PT Distribusi Makmur", forecast_tester: 110, stok: 200, rekomendasi: 50, periode: "Juli 2026" },
    { id: 9, produk: "Tester Toner 30ml", distributor: "CV Sejahtera Abadi", forecast_tester: 65, stok: 40, rekomendasi: 70, periode: "Juli 2026" },
    { id: 10, produk: "Tester Moisturizer 50ml", distributor: "CV Prima Jaya", forecast_tester: 90, stok: 100, rekomendasi: 80, periode: "Juli 2026" },
];

export function MockRecomTesterPage() {
    usePageTitle("Rekomendasi Tester");
    const [search, setSearch] = useState("");
    const [periode, setPeriode] = useState("Juni 2026");

    const filtered = useMemo(() => {
        let list = SEED.filter((r) => r.periode === periode);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((r) => r.produk.toLowerCase().includes(q) || r.distributor.toLowerCase().includes(q));
        }
        return list;
    }, [search, periode]);

    const maxRekom = useMemo(() => Math.max(...filtered.map((r) => r.rekomendasi), 1), [filtered]);

    const byDistributor = useMemo(() => {
        const acc = new Map<string, number>();
        for (const r of filtered) acc.set(r.distributor, (acc.get(r.distributor) ?? 0) + r.rekomendasi);
        return [...acc.entries()].map(([label, value]) => ({ label, value }));
    }, [filtered]);

    const kpis = useMemo<RecomKpi[]>(() => [
        { label: "Total Produk", value: filtered.length, icon: Rows3, color: "text-primary", bg: "bg-primary/10" },
        { label: "Total Rekomendasi", value: filtered.reduce((s, r) => s + r.rekomendasi, 0), icon: Send, color: "text-blue-600", bg: "bg-blue-50" },
        { label: "Perlu Suplai", value: filtered.filter((r) => r.rekomendasi > 0).length, icon: PackageCheck, color: "text-amber-600", bg: "bg-amber-50" },
        { label: "Total Forecast", value: filtered.reduce((s, r) => s + r.forecast_tester, 0), icon: TrendingUp, color: "text-emerald-600", bg: "bg-emerald-50" },
    ], [filtered]);

    const columns = useMemo<ColumnDef<RecomTester>[]>(() => [
        { accessorKey: "produk", header: "Produk", cell: ({ row }) => <span className="text-sm font-medium">{row.original.produk}</span> },
        { accessorKey: "distributor", header: "Distributor", cell: ({ row }) => <span className="text-sm">{row.original.distributor}</span> },
        { accessorKey: "forecast_tester", header: "Forecast Tester", cell: ({ row }) => <span className="font-mono text-xs">{row.original.forecast_tester.toLocaleString("id-ID")}</span> },
        { accessorKey: "stok", header: "Stok", cell: ({ row }) => <span className="font-mono text-xs">{row.original.stok.toLocaleString("id-ID")}</span> },
        { accessorKey: "rekomendasi", header: "Rekomendasi", cell: ({ row }) => <RekomBar value={row.original.rekomendasi} max={maxRekom} /> },
        { id: "status", header: "Status", cell: ({ row }) => <CoverageBadge needsMore={row.original.rekomendasi > 0} /> },
    ], [maxRekom]);

    return (
        <RecomScaffold
            title="Rekomendasi Tester"
            subtitle="Rekomendasi distribusi kertas tester ke distributor."
            kpis={kpis}
            viz={<GroupBar title="Rekomendasi per Distributor" icon={Truck} rows={byDistributor} />}
            searchPlaceholder="Cari produk atau distributor..."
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
