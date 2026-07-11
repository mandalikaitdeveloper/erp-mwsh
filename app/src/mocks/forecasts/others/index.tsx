// MOCK — migrate when BE ships /forecasts/others
import { useState, useMemo } from "react";
import { Plus, Download, Pencil, Trash2, MoreHorizontal, Search, ListChecks, Target, TrendingUp, PackageCheck, AlertTriangle } from "lucide-react";
import { useForm } from "react-hook-form";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useLocalStore, MOCK_FG_PRODUCTS } from "@/lib/mock";
import type { ColumnDef } from "@tanstack/react-table";
import { computeSelisih, computeAkurasi, BULAN_OPTIONS, type ForecastOther } from "../_types";
import { ForecastKpiRow, SegmentBar, GapBar, AccuracyBar, DeltaBadge } from "../_components";

const SEED: ForecastOther[] = [
    { id: 1, produk: "Rosé Skincare Face Serum 60ml", bulan: "Juni", tahun: "2026", qty_forecast: 500, qty_aktual: 480, created_at: "2026-06-01" },
    { id: 2, produk: "Rosé Skincare Toner 30ml", bulan: "Juni", tahun: "2026", qty_forecast: 300, qty_aktual: 320, created_at: "2026-06-01" },
    { id: 3, produk: "Rosé Skincare Eye Cream 15ml", bulan: "Juni", tahun: "2026", qty_forecast: 200, qty_aktual: 150, created_at: "2026-06-01" },
    { id: 4, produk: "Rosé Skincare Moisturizer 50ml", bulan: "Juni", tahun: "2026", qty_forecast: 400, qty_aktual: 390, created_at: "2026-06-01" },
    { id: 5, produk: "Rosé Skincare Body Lotion 100ml", bulan: "Mei", tahun: "2026", qty_forecast: 250, qty_aktual: 280, created_at: "2026-05-01" },
    { id: 6, produk: "Rosé Skincare Lip Serum 20ml", bulan: "Mei", tahun: "2026", qty_forecast: 150, qty_aktual: 100, created_at: "2026-05-01" },
];

type FormData = { produk: string; bulan: string; tahun: string; qty_forecast: string; qty_aktual: string };
const LBL = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INP = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

function ForecastOtherDialog({ open, onClose, onSave, initial }: { open: boolean; onClose: () => void; onSave: (d: FormData, id?: number) => void; initial?: ForecastOther }) {
    const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
        defaultValues: initial
            ? { produk: initial.produk, bulan: initial.bulan, tahun: initial.tahun, qty_forecast: String(initial.qty_forecast), qty_aktual: String(initial.qty_aktual) }
            : { produk: "", bulan: "Juni", tahun: "2026", qty_forecast: "", qty_aktual: "" },
    });
    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader><DialogTitle className="text-sm font-extrabold uppercase">{initial ? "Edit Forecast" : "Tambah Forecast"}</DialogTitle></DialogHeader>
                <form onSubmit={handleSubmit((d) => onSave(d, initial?.id))} className="space-y-4">
                    <div>
                        <label className={LBL}>Produk <span className="text-red-500">*</span></label>
                        <select {...register("produk", { required: "Wajib diisi" })} className={cn("w-full rounded-md border px-3 h-9 text-sm bg-background", INP, errors.produk && "border-red-500")}>
                            <option value="">Pilih produk...</option>
                            {MOCK_FG_PRODUCTS.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                        </select>
                        {errors.produk && <p className="text-red-500 text-xs mt-1">{errors.produk.message}</p>}
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LBL}>Bulan <span className="text-red-500">*</span></label>
                            <select {...register("bulan", { required: "Wajib" })} className={cn("w-full rounded-md border px-3 h-9 text-sm bg-background", INP)}>
                                {BULAN_OPTIONS.map((b) => <option key={b} value={b}>{b}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className={LBL}>Tahun <span className="text-red-500">*</span></label>
                            <Input {...register("tahun", { required: "Wajib" })} className={INP} placeholder="2026" />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LBL}>Qty Forecast <span className="text-red-500">*</span></label>
                            <Input type="number" min="0" {...register("qty_forecast", { required: "Wajib" })} className={cn(INP, errors.qty_forecast && "border-red-500")} placeholder="0" />
                        </div>
                        <div>
                            <label className={LBL}>Qty Aktual <span className="text-red-500">*</span></label>
                            <Input type="number" min="0" {...register("qty_aktual", { required: "Wajib" })} className={cn(INP, errors.qty_aktual && "border-red-500")} placeholder="0" />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground">Simpan</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function MockForecastOthersPage() {
    usePageTitle("Forecast Lainnya");
    const { items, create, update, remove } = useLocalStore<ForecastOther>("forecast_others", SEED);
    const [search, setSearch] = useState("");
    const [createOpen, setCreateOpen] = useState(false);
    const [editItem, setEditItem] = useState<ForecastOther | null>(null);

    const filtered = useMemo(() => {
        if (!search) return items;
        const q = search.toLowerCase();
        return items.filter((i) => i.produk.toLowerCase().includes(q) || i.bulan.toLowerCase().includes(q) || i.tahun.includes(q));
    }, [items, search]);

    const stats = useMemo(() => {
        const totalForecast = items.reduce((acc, i) => acc + i.qty_forecast, 0);
        const totalAktual = items.reduce((acc, i) => acc + i.qty_aktual, 0);
        const akurasiList = items.map((i) => computeAkurasi(i.qty_forecast, i.qty_aktual));
        const avgAkurasi = akurasiList.length ? Math.round(akurasiList.reduce((a, b) => a + b, 0) / akurasiList.length) : 0;
        const bands = akurasiList.reduce(
            (acc, a) => {
                if (a >= 80) acc.akurat += 1;
                else if (a >= 60) acc.sedang += 1;
                else acc.meleset += 1;
                return acc;
            },
            { akurat: 0, sedang: 0, meleset: 0 },
        );
        const gaps = items.map((i) => ({ label: i.produk, value: Math.abs(computeSelisih(i.qty_forecast, i.qty_aktual)) }));
        return { totalForecast, totalAktual, avgAkurasi, bands, gaps };
    }, [items]);

    const kpis = [
        { label: "Total Entri", value: items.length, icon: ListChecks, color: "text-primary", bg: "bg-primary/10" },
        { label: "Akurasi Rata-rata", value: `${stats.avgAkurasi}%`, icon: Target, color: stats.avgAkurasi >= 80 ? "text-emerald-600" : "text-amber-600", bg: stats.avgAkurasi >= 80 ? "bg-emerald-100" : "bg-amber-100" },
        { label: "Total Forecast", value: stats.totalForecast, icon: TrendingUp, color: "text-sky-600", bg: "bg-sky-100" },
        { label: "Total Aktual", value: stats.totalAktual, icon: PackageCheck, color: "text-violet-600", bg: "bg-violet-100" },
    ];

    const segments = [
        { key: "akurat", label: "Akurat (≥80%)", value: stats.bands.akurat, bar: "bg-emerald-500", dot: "bg-emerald-500" },
        { key: "sedang", label: "Sedang (60–79%)", value: stats.bands.sedang, bar: "bg-amber-500", dot: "bg-amber-500" },
        { key: "meleset", label: "Meleset (<60%)", value: stats.bands.meleset, bar: "bg-red-500", dot: "bg-red-500" },
    ];

    function handleSave(d: FormData, id?: number) {
        const entry = { produk: d.produk, bulan: d.bulan, tahun: d.tahun, qty_forecast: Number(d.qty_forecast), qty_aktual: Number(d.qty_aktual), created_at: new Date().toISOString().split("T")[0] };
        if (id) update(id, entry);
        else create(entry);
        setCreateOpen(false);
        setEditItem(null);
    }

    const columns: ColumnDef<ForecastOther>[] = [
        { accessorKey: "produk", header: "Produk" },
        { accessorKey: "bulan", header: "Bulan" },
        { accessorKey: "tahun", header: "Tahun" },
        { accessorKey: "qty_forecast", header: "Qty Forecast", cell: ({ row }) => <span className="font-mono">{row.original.qty_forecast.toLocaleString()}</span> },
        { accessorKey: "qty_aktual", header: "Qty Aktual", cell: ({ row }) => <span className="font-mono">{row.original.qty_aktual.toLocaleString()}</span> },
        {
            id: "selisih", header: "Selisih",
            cell: ({ row }) => <DeltaBadge value={computeSelisih(row.original.qty_forecast, row.original.qty_aktual)} />,
        },
        {
            id: "akurasi", header: "Akurasi",
            cell: ({ row }) => <AccuracyBar value={computeAkurasi(row.original.qty_forecast, row.original.qty_aktual)} />,
        },
        {
            id: "actions", header: "",
            cell: ({ row }) => (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-36">
                        <DropdownMenuItem onClick={() => setEditItem(row.original)}><Pencil className="h-3.5 w-3.5 mr-2" />Edit</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-red-600" onClick={() => remove(row.original.id)}><Trash2 className="h-3.5 w-3.5 mr-2" />Hapus</DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            ),
        },
    ];

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Forecast Lainnya</h1>
                    <p className="text-sm text-muted-foreground font-medium">Data forecast vs aktual per produk per periode.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Tambah Forecast
                    </Button>
                </div>
            </div>

            <ForecastKpiRow items={kpis} />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <SegmentBar title="Distribusi Akurasi" segments={segments} />
                <GapBar title="Selisih Terbesar (Forecast vs Aktual)" icon={AlertTriangle} rows={stats.gaps} />
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <InputGroup className="w-full md:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari produk..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>
            {createOpen && <ForecastOtherDialog key="new" open onClose={() => setCreateOpen(false)} onSave={handleSave} />}
            {editItem && <ForecastOtherDialog key={editItem.id} open onClose={() => setEditItem(null)} onSave={handleSave} initial={editItem} />}
        </div>
    );
}
