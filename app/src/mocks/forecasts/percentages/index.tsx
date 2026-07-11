// MOCK — migrate when BE ships /forecasts/percentages
import { useState, useMemo } from "react";
import { Plus, Download, Pencil, Trash2, MoreHorizontal, Search, ListChecks, CheckCircle2, ArrowDownRight, ArrowUpRight } from "lucide-react";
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
import { computeSelisihPct, type ForecastPercentage } from "../_types";
import { ForecastKpiRow, SegmentBar, DeltaBadge } from "../_components";

// Within ±ON_TARGET_TOL percentage points of target counts as "on target".
const ON_TARGET_TOL = 1.5;

const SEED: ForecastPercentage[] = [
    { id: 1, produk: "Rosé Skincare Face Serum 60ml", target_pct: 25.0, aktual_pct: 22.0, periode: "Juni 2026", created_at: "2026-06-01" },
    { id: 2, produk: "Rosé Skincare Toner 30ml", target_pct: 15.0, aktual_pct: 16.5, periode: "Juni 2026", created_at: "2026-06-01" },
    { id: 3, produk: "Rosé Skincare Eye Cream 15ml", target_pct: 10.0, aktual_pct: 8.0, periode: "Juni 2026", created_at: "2026-06-01" },
    { id: 4, produk: "Rosé Skincare Moisturizer 50ml", target_pct: 20.0, aktual_pct: 19.5, periode: "Juni 2026", created_at: "2026-06-01" },
    { id: 5, produk: "Rosé Skincare Body Lotion 100ml", target_pct: 18.0, aktual_pct: 20.0, periode: "Mei 2026", created_at: "2026-05-01" },
    { id: 6, produk: "Rosé Skincare Lip Serum 20ml", target_pct: 12.0, aktual_pct: 9.5, periode: "Mei 2026", created_at: "2026-05-01" },
];

type FormData = { produk: string; target_pct: string; aktual_pct: string; periode: string };
const LBL = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INP = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

function ForecastPctDialog({ open, onClose, onSave, initial }: { open: boolean; onClose: () => void; onSave: (d: FormData, id?: number) => void; initial?: ForecastPercentage }) {
    const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
        defaultValues: initial
            ? { produk: initial.produk, target_pct: String(initial.target_pct), aktual_pct: String(initial.aktual_pct), periode: initial.periode }
            : { produk: "", target_pct: "", aktual_pct: "", periode: "Juni 2026" },
    });
    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader><DialogTitle className="text-sm font-extrabold uppercase">{initial ? "Edit Persentase" : "Tambah Persentase"}</DialogTitle></DialogHeader>
                <form onSubmit={handleSubmit((d) => onSave(d, initial?.id))} className="space-y-4">
                    <div>
                        <label className={LBL}>Produk <span className="text-red-500">*</span></label>
                        <select {...register("produk", { required: "Wajib diisi" })} className={cn("w-full rounded-md border px-3 h-9 text-sm bg-background", INP, errors.produk && "border-red-500")}>
                            <option value="">Pilih produk...</option>
                            {MOCK_FG_PRODUCTS.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                        </select>
                        {errors.produk && <p className="text-red-500 text-xs mt-1">{errors.produk.message}</p>}
                    </div>
                    <div>
                        <label className={LBL}>Periode <span className="text-red-500">*</span></label>
                        <Input {...register("periode", { required: "Wajib" })} className={cn(INP, errors.periode && "border-red-500")} placeholder="Juni 2026" />
                        {errors.periode && <p className="text-red-500 text-xs mt-1">{errors.periode.message}</p>}
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LBL}>Target % <span className="text-red-500">*</span></label>
                            <Input type="number" step="0.1" min="0" max="100" {...register("target_pct", { required: "Wajib" })} className={cn(INP, errors.target_pct && "border-red-500")} placeholder="0.0" />
                        </div>
                        <div>
                            <label className={LBL}>Aktual % <span className="text-red-500">*</span></label>
                            <Input type="number" step="0.1" min="0" max="100" {...register("aktual_pct", { required: "Wajib" })} className={cn(INP, errors.aktual_pct && "border-red-500")} placeholder="0.0" />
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

export function MockForecastPercentagesPage() {
    usePageTitle("Forecast Persentase");
    const { items, create, update, remove } = useLocalStore<ForecastPercentage>("forecast_percentages", SEED);
    const [search, setSearch] = useState("");
    const [createOpen, setCreateOpen] = useState(false);
    const [editItem, setEditItem] = useState<ForecastPercentage | null>(null);

    const filtered = useMemo(() => {
        if (!search) return items;
        const q = search.toLowerCase();
        return items.filter((i) => i.produk.toLowerCase().includes(q) || i.periode.toLowerCase().includes(q));
    }, [items, search]);

    const stats = useMemo(() => {
        return items.reduce(
            (acc, i) => {
                const s = computeSelisihPct(i.target_pct, i.aktual_pct);
                if (Math.abs(s) <= ON_TARGET_TOL) acc.onTarget += 1;
                else if (s < 0) acc.below += 1;
                else acc.above += 1;
                return acc;
            },
            { onTarget: 0, below: 0, above: 0 },
        );
    }, [items]);

    const kpis = [
        { label: "Total Entri", value: items.length, icon: ListChecks, color: "text-primary", bg: "bg-primary/10" },
        { label: "On Target", value: stats.onTarget, icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-100" },
        { label: "Di Bawah Target", value: stats.below, icon: ArrowDownRight, color: "text-red-600", bg: "bg-red-100" },
        { label: "Di Atas Target", value: stats.above, icon: ArrowUpRight, color: "text-sky-600", bg: "bg-sky-100" },
    ];

    const segments = [
        { key: "below", label: "Di Bawah", value: stats.below, bar: "bg-red-500", dot: "bg-red-500" },
        { key: "onTarget", label: "On Target", value: stats.onTarget, bar: "bg-emerald-500", dot: "bg-emerald-500" },
        { key: "above", label: "Di Atas", value: stats.above, bar: "bg-sky-500", dot: "bg-sky-500" },
    ];

    function handleSave(d: FormData, id?: number) {
        const entry = { produk: d.produk, target_pct: parseFloat(d.target_pct) || 0, aktual_pct: parseFloat(d.aktual_pct) || 0, periode: d.periode, created_at: new Date().toISOString().split("T")[0] };
        if (id) update(id, entry);
        else create(entry);
        setCreateOpen(false);
        setEditItem(null);
    }

    const columns: ColumnDef<ForecastPercentage>[] = [
        { accessorKey: "produk", header: "Produk" },
        { accessorKey: "periode", header: "Periode" },
        { accessorKey: "target_pct", header: "Target %", cell: ({ row }) => <span className="font-mono">{row.original.target_pct}%</span> },
        { accessorKey: "aktual_pct", header: "Aktual %", cell: ({ row }) => <span className="font-mono">{row.original.aktual_pct}%</span> },
        {
            id: "selisih", header: "Selisih %",
            cell: ({ row }) => <DeltaBadge value={computeSelisihPct(row.original.target_pct, row.original.aktual_pct)} suffix="%" />,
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
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Forecast Persentase</h1>
                    <p className="text-sm text-muted-foreground font-medium">Target vs aktual persentase per produk per periode.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Tambah
                    </Button>
                </div>
            </div>

            <ForecastKpiRow items={kpis} />

            <SegmentBar title="Distribusi Pencapaian Target" segments={segments} />

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <InputGroup className="w-full md:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari produk atau periode..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>
            {createOpen && <ForecastPctDialog key="new" open onClose={() => setCreateOpen(false)} onSave={handleSave} />}
            {editItem && <ForecastPctDialog key={editItem.id} open onClose={() => setEditItem(null)} onSave={handleSave} initial={editItem} />}
        </div>
    );
}
