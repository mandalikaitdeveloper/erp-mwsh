// MOCK — migrate when BE ships /consolidation/ffo
import { useState, useMemo } from "react";
import { Plus, Download, Pencil, Trash2, MoreHorizontal, Search, ListChecks, Target, Activity, Percent } from "lucide-react";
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
import { FFO_STATUS_CLS, FFO_STATUS_LBL, type FFOStatus, type ConsolFFO } from "../_types";
import { ConsolKpiRow, StatusPill, type ConsolKpi } from "../_components";

const SEED: ConsolFFO[] = [
    { id: 1, produk: "Rosé Skincare Face Serum 60ml", periode: "Juni 2026", qty_plan: 500, qty_aktual: 500, status: "COMPLETED", created_at: "2026-06-01" },
    { id: 2, produk: "Rosé Skincare Toner 30ml", periode: "Juni 2026", qty_plan: 300, qty_aktual: 185, status: "ON_TRACK", created_at: "2026-06-01" },
    { id: 3, produk: "Rosé Skincare Eye Cream 15ml", periode: "Juni 2026", qty_plan: 200, qty_aktual: 0, status: "BEHIND", created_at: "2026-06-01" },
    { id: 4, produk: "Rosé Skincare Moisturizer 50ml", periode: "Mei 2026", qty_plan: 400, qty_aktual: 410, status: "COMPLETED", created_at: "2026-05-01" },
    { id: 5, produk: "Rosé Skincare Body Lotion 100ml", periode: "Mei 2026", qty_plan: 250, qty_aktual: 250, status: "COMPLETED", created_at: "2026-05-01" },
];

type FormData = { produk: string; periode: string; qty_plan: string; qty_aktual: string; status: FFOStatus };
const LBL = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INP = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

function FFODialog({ open, onClose, onSave, initial }: { open: boolean; onClose: () => void; onSave: (d: FormData, id?: number) => void; initial?: ConsolFFO }) {
    const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
        defaultValues: initial
            ? { produk: initial.produk, periode: initial.periode, qty_plan: String(initial.qty_plan), qty_aktual: String(initial.qty_aktual), status: initial.status }
            : { produk: "", periode: "Juni 2026", qty_plan: "", qty_aktual: "0", status: "BEHIND" },
    });
    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader><DialogTitle className="text-sm font-extrabold uppercase">{initial ? "Update FFO" : "Tambah Plan FFO"}</DialogTitle></DialogHeader>
                <form onSubmit={handleSubmit((d) => onSave(d, initial?.id))} className="space-y-4">
                    <div>
                        <label className={LBL}>Produk <span className="text-red-500">*</span></label>
                        <select {...register("produk", { required: "Wajib" })} className={cn("w-full rounded-md border px-3 h-9 text-sm bg-background", INP, errors.produk && "border-red-500")}>
                            <option value="">Pilih produk...</option>
                            {MOCK_FG_PRODUCTS.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                        </select>
                        {errors.produk && <p className="text-red-500 text-xs mt-1">{errors.produk.message}</p>}
                    </div>
                    <div>
                        <label className={LBL}>Periode <span className="text-red-500">*</span></label>
                        <Input {...register("periode", { required: "Wajib" })} className={cn(INP, errors.periode && "border-red-500")} placeholder="Juni 2026" />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LBL}>Qty Plan <span className="text-red-500">*</span></label>
                            <Input type="number" min="0" {...register("qty_plan", { required: "Wajib" })} className={cn(INP, errors.qty_plan && "border-red-500")} placeholder="0" />
                        </div>
                        <div>
                            <label className={LBL}>Qty Aktual</label>
                            <Input type="number" min="0" {...register("qty_aktual")} className={INP} placeholder="0" />
                        </div>
                    </div>
                    <div>
                        <label className={LBL}>Status</label>
                        <select {...register("status")} className={cn("w-full rounded-md border px-3 h-9 text-sm bg-background", INP)}>
                            <option value="BEHIND">Behind</option>
                            <option value="ON_TRACK">On Track</option>
                            <option value="COMPLETED">Selesai</option>
                        </select>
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

export function MockConsolFFOPage() {
    usePageTitle("Konsolidasi FFO");
    const { items, create, update, remove } = useLocalStore<ConsolFFO>("consol_ffo", SEED);
    const [search, setSearch] = useState("");
    const [createOpen, setCreateOpen] = useState(false);
    const [editItem, setEditItem] = useState<ConsolFFO | null>(null);

    const filtered = useMemo(() => {
        if (!search) return items;
        const q = search.toLowerCase();
        return items.filter((i) => i.produk.toLowerCase().includes(q) || i.periode.toLowerCase().includes(q));
    }, [items, search]);

    function handleSave(d: FormData, id?: number) {
        const entry = { produk: d.produk, periode: d.periode, qty_plan: Number(d.qty_plan), qty_aktual: Number(d.qty_aktual), status: d.status, created_at: new Date().toISOString().split("T")[0] };
        if (id) update(id, entry);
        else create(entry);
        setCreateOpen(false);
        setEditItem(null);
    }

    const columns: ColumnDef<ConsolFFO>[] = [
        { accessorKey: "produk", header: "Produk" },
        { accessorKey: "periode", header: "Periode" },
        { accessorKey: "qty_plan", header: "Qty Plan", cell: ({ row }) => <span className="font-mono">{row.original.qty_plan.toLocaleString()}</span> },
        { accessorKey: "qty_aktual", header: "Qty Aktual", cell: ({ row }) => <span className="font-mono">{row.original.qty_aktual.toLocaleString()}</span> },
        {
            id: "selisih", header: "Selisih",
            cell: ({ row }) => {
                const s = row.original.qty_aktual - row.original.qty_plan;
                return <span className={cn("font-mono font-bold", s < 0 ? "text-red-600" : "text-green-700")}>{s > 0 ? "+" : ""}{s.toLocaleString()}</span>;
            },
        },
        {
            accessorKey: "status", header: "Status",
            cell: ({ row }) => <StatusPill cls={FFO_STATUS_CLS[row.original.status]}>{FFO_STATUS_LBL[row.original.status]}</StatusPill>,
        },
        {
            id: "actions", header: "",
            cell: ({ row }) => (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-36">
                        <DropdownMenuItem onClick={() => setEditItem(row.original)}><Pencil className="h-3.5 w-3.5 mr-2" />Update</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-red-600" onClick={() => remove(row.original.id)}><Trash2 className="h-3.5 w-3.5 mr-2" />Hapus</DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            ),
        },
    ];

    const totalPlan = filtered.reduce((s, r) => s + r.qty_plan, 0);
    const totalAktual = filtered.reduce((s, r) => s + r.qty_aktual, 0);
    const kpis: ConsolKpi[] = [
        { label: "Total Item", value: filtered.length, icon: ListChecks, color: "text-primary", bg: "bg-primary/10" },
        { label: "Qty Plan", value: totalPlan, icon: Target, color: "text-blue-600", bg: "bg-blue-50" },
        { label: "Qty Aktual", value: totalAktual, icon: Activity, color: "text-amber-600", bg: "bg-amber-50" },
        { label: "Pencapaian", value: `${totalPlan ? Math.round((totalAktual / totalPlan) * 100) : 0}%`, icon: Percent, color: "text-emerald-600", bg: "bg-emerald-50" },
    ];

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Konsolidasi FFO</h1>
                    <p className="text-sm text-muted-foreground font-medium">Konsolidasi plan vs aktual produksi FFO per periode.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Tambah Plan
                    </Button>
                </div>
            </div>

            <ConsolKpiRow items={kpis} />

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
            {createOpen && <FFODialog key="new" open onClose={() => setCreateOpen(false)} onSave={handleSave} />}
            {editItem && <FFODialog key={editItem.id} open onClose={() => setEditItem(null)} onSave={handleSave} initial={editItem} />}
        </div>
    );
}
