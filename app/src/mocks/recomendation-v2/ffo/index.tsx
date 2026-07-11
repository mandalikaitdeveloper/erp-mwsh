// MOCK — migrate when BE ships /recomendation-v2/ffo
import { useState, useMemo } from "react";
import { Package, Factory, AlertTriangle, Boxes } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import type { ColumnDef } from "@tanstack/react-table";
import { type Prioritas, type RecomFFO } from "../_types";
import { RecomScaffold, PriorityBar, RekomBar, PriorityBadge, type RecomKpi } from "../_components";

const ALL_PERIODS = ["Juni 2026", "Juli 2026"];

const SEED: RecomFFO[] = [
    { id: 1, produk: "Rosé Skincare Face Serum 60ml", stok_saat_ini: 1200, rekomendasi_produksi: 500, prioritas: "SEDANG", periode: "Juni 2026" },
    { id: 2, produk: "Rosé Skincare Toner 30ml", stok_saat_ini: 180, rekomendasi_produksi: 350, prioritas: "TINGGI", periode: "Juni 2026" },
    { id: 3, produk: "Rosé Skincare Eye Cream 15ml", stok_saat_ini: 750, rekomendasi_produksi: 180, prioritas: "RENDAH", periode: "Juni 2026" },
    { id: 4, produk: "Rosé Skincare Moisturizer 50ml", stok_saat_ini: 320, rekomendasi_produksi: 400, prioritas: "TINGGI", periode: "Juni 2026" },
    { id: 5, produk: "Rosé Skincare Body Lotion 100ml", stok_saat_ini: 480, rekomendasi_produksi: 250, prioritas: "SEDANG", periode: "Juni 2026" },
    { id: 6, produk: "Rosé Skincare Lip Serum 20ml", stok_saat_ini: 620, rekomendasi_produksi: 150, prioritas: "RENDAH", periode: "Juni 2026" },
    { id: 7, produk: "Rosé Skincare Face Serum 60ml", stok_saat_ini: 900, rekomendasi_produksi: 600, prioritas: "SEDANG", periode: "Juli 2026" },
    { id: 8, produk: "Rosé Skincare Toner 30ml", stok_saat_ini: 350, rekomendasi_produksi: 320, prioritas: "SEDANG", periode: "Juli 2026" },
    { id: 9, produk: "Rosé Skincare Eye Cream 15ml", stok_saat_ini: 90, rekomendasi_produksi: 200, prioritas: "TINGGI", periode: "Juli 2026" },
    { id: 10, produk: "Rosé Skincare Moisturizer 50ml", stok_saat_ini: 650, rekomendasi_produksi: 380, prioritas: "RENDAH", periode: "Juli 2026" },
];

export function MockRecomFFOPage() {
    usePageTitle("Rekomendasi FFO");
    const [search, setSearch] = useState("");
    const [periode, setPeriode] = useState("Juni 2026");

    const filtered = useMemo(() => {
        let list = SEED.filter((r) => r.periode === periode);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((r) => r.produk.toLowerCase().includes(q));
        }
        return list;
    }, [search, periode]);

    const maxRekom = useMemo(() => Math.max(...filtered.map((r) => r.rekomendasi_produksi), 1), [filtered]);

    const priorityCounts = useMemo<Record<Prioritas, number>>(() => {
        const acc: Record<Prioritas, number> = { TINGGI: 0, SEDANG: 0, RENDAH: 0 };
        for (const r of filtered) acc[r.prioritas] += 1;
        return acc;
    }, [filtered]);

    const kpis = useMemo<RecomKpi[]>(() => [
        { label: "Total Produk", value: filtered.length, icon: Package, color: "text-primary", bg: "bg-primary/10" },
        { label: "Rekomendasi Produksi", value: filtered.reduce((s, r) => s + r.rekomendasi_produksi, 0), icon: Factory, color: "text-blue-600", bg: "bg-blue-50" },
        { label: "Prioritas Tinggi", value: priorityCounts.TINGGI, icon: AlertTriangle, color: "text-red-600", bg: "bg-red-50" },
        { label: "Total Stok", value: filtered.reduce((s, r) => s + r.stok_saat_ini, 0), icon: Boxes, color: "text-emerald-600", bg: "bg-emerald-50" },
    ], [filtered, priorityCounts]);

    const columns = useMemo<ColumnDef<RecomFFO>[]>(() => [
        { accessorKey: "produk", header: "Produk", cell: ({ row }) => <span className="text-sm font-medium">{row.original.produk}</span> },
        { accessorKey: "stok_saat_ini", header: "Stok Saat Ini", cell: ({ row }) => <span className="font-mono text-xs">{row.original.stok_saat_ini.toLocaleString("id-ID")}</span> },
        { accessorKey: "rekomendasi_produksi", header: "Rekomendasi Produksi", cell: ({ row }) => <RekomBar value={row.original.rekomendasi_produksi} max={maxRekom} /> },
        { accessorKey: "prioritas", header: "Prioritas", cell: ({ row }) => <PriorityBadge value={row.original.prioritas} /> },
    ], [maxRekom]);

    return (
        <RecomScaffold
            title="Rekomendasi FFO"
            subtitle="Rekomendasi produksi berdasarkan forecast dan stok."
            kpis={kpis}
            viz={<PriorityBar counts={priorityCounts} />}
            searchPlaceholder="Cari produk..."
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
