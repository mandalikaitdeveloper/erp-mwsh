// MOCK — migrate when BE ships /consolidation/supplier
import { useState, useMemo } from "react";
import { Download, Search, Users, FileText, Wallet, CheckCircle2 } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { SUPPLIER_STATUS_CLS, type SupplierStatus, type ConsolSupplier } from "../_types";
import { ConsolKpiRow, StatusPill, parseRupiah, formatRupiah, type ConsolKpi } from "../_components";

const ALL_PERIODS = ["Juni 2026", "Mei 2026", "April 2026"];

const SEED: ConsolSupplier[] = [
    { id: 1, supplier: "PT Bahan Kimia Indo", total_po: 5, total_nilai: "Rp 125.000.000", periode: "Juni 2026", status: "AKTIF" },
    { id: 2, supplier: "CV Sumber Alam Indah", total_po: 3, total_nilai: "Rp 48.000.000", periode: "Juni 2026", status: "AKTIF" },
    { id: 3, supplier: "Global Ingredient Co. (USA)", total_po: 2, total_nilai: "Rp 380.000.000", periode: "Juni 2026", status: "AKTIF" },
    { id: 4, supplier: "PT Kimia Farma Utama", total_po: 4, total_nilai: "Rp 92.000.000", periode: "Mei 2026", status: "SELESAI" },
    { id: 5, supplier: "Korea Beauty Supplies Co., Ltd", total_po: 1, total_nilai: "Rp 210.000.000", periode: "Mei 2026", status: "SELESAI" },
    { id: 6, supplier: "France Cosmetic Raw SAS", total_po: 2, total_nilai: "Rp 520.000.000", periode: "Mei 2026", status: "SELESAI" },
    { id: 7, supplier: "PT Bahan Kimia Indo", total_po: 6, total_nilai: "Rp 148.000.000", periode: "April 2026", status: "SELESAI" },
    { id: 8, supplier: "CV Reagent Prima", total_po: 2, total_nilai: "Rp 35.000.000", periode: "April 2026", status: "DIBATALKAN" },
];

const COLS: ColumnDef<ConsolSupplier>[] = [
    { accessorKey: "supplier", header: "Supplier" },
    { accessorKey: "total_po", header: "Total PO", cell: ({ row }) => <span className="font-mono font-bold">{row.original.total_po}</span> },
    { accessorKey: "total_nilai", header: "Total Nilai", cell: ({ row }) => <span className="font-mono">{row.original.total_nilai}</span> },
    { accessorKey: "periode", header: "Periode" },
    {
        accessorKey: "status", header: "Status",
        cell: ({ row }) => <StatusPill cls={SUPPLIER_STATUS_CLS[row.original.status as SupplierStatus]}>{row.original.status}</StatusPill>,
    },
];

export function MockConsolSupplierPage() {
    usePageTitle("Konsolidasi per Supplier");
    const [search, setSearch] = useState("");
    const [periode, setPeriode] = useState("Juni 2026");

    const filtered = useMemo(() => {
        let list = SEED.filter((r) => r.periode === periode);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((r) => r.supplier.toLowerCase().includes(q));
        }
        return list;
    }, [search, periode]);

    const kpis = useMemo<ConsolKpi[]>(() => [
        { label: "Total Supplier", value: filtered.length, icon: Users, color: "text-primary", bg: "bg-primary/10" },
        { label: "Total PO", value: filtered.reduce((s, r) => s + r.total_po, 0), icon: FileText, color: "text-blue-600", bg: "bg-blue-50" },
        { label: "Total Nilai", value: formatRupiah(filtered.reduce((s, r) => s + parseRupiah(r.total_nilai), 0)), icon: Wallet, color: "text-amber-600", bg: "bg-amber-50" },
        { label: "Aktif", value: filtered.filter((r) => r.status === "AKTIF").length, icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50" },
    ], [filtered]);

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Konsolidasi per Supplier</h1>
                    <p className="text-sm text-muted-foreground font-medium">Ringkasan nilai pengadaan dan jumlah PO per supplier.</p>
                </div>
                <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
            </div>

            <ConsolKpiRow items={kpis} />

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 flex flex-col sm:flex-row sm:items-center gap-3">
                    <InputGroup className="w-full sm:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari supplier..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                    <div className="flex gap-2 flex-wrap">
                        {ALL_PERIODS.map((p) => (
                            <button key={p} onClick={() => setPeriode(p)} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", periode === p ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>{p}</button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={COLS} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>
        </div>
    );
}
