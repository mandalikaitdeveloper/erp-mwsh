// MOCK — migrate when BE ships /consolidation/impor
import { useState, useMemo } from "react";
import { Plus, Download, Trash2, MoreHorizontal, Search, ChevronRight, Ship, Building2, PackageCheck } from "lucide-react";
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
import { useLocalStore, nextRefNo } from "@/lib/mock";
import type { ColumnDef } from "@tanstack/react-table";
import { IMPOR_STATUS_CLS, IMPOR_STATUS_LBL, fmtDate, type ImporStatus, type ConsolImpor } from "../_types";
import { ConsolKpiRow, StatusPill, type ConsolKpi } from "../_components";

const SEED: ConsolImpor[] = [
    { id: 1, ref_no: "IMP-2026-0001", supplier: "Global Ingredient Co. (USA)", produk: "Face Serum Base Concentrate", qty: 1000, etd: "2026-06-05", eta: "2026-06-15", status: "ARRIVED", created_at: "2026-05-20" },
    { id: 2, ref_no: "IMP-2026-0002", supplier: "Korea Beauty Supplies Co., Ltd", produk: "Hyaluronic Acid HA 1%", qty: 500, etd: "2026-06-10", eta: "2026-06-25", status: "CUSTOMS", created_at: "2026-05-28" },
    { id: 3, ref_no: "IMP-2026-0003", supplier: "France Cosmetic Raw SAS", produk: "Retinol Concentrate 0.5%", qty: 200, etd: "2026-06-20", eta: "2026-07-05", status: "ON_TRANSIT", created_at: "2026-06-01" },
    { id: 4, ref_no: "IMP-2026-0004", supplier: "Japan Lab Corp", produk: "Peptide Complex PP-10", qty: 300, etd: "2026-07-01", eta: "2026-07-15", status: "ON_TRANSIT", created_at: "2026-06-05" },
];

const NEXT_STATUS: Partial<Record<ImporStatus, ImporStatus>> = { ON_TRANSIT: "CUSTOMS", CUSTOMS: "ARRIVED" };
const NEXT_LBL: Partial<Record<ImporStatus, string>> = { ON_TRANSIT: "Masuk Bea Cukai", CUSTOMS: "Tandai Tiba" };

type FormData = { supplier: string; produk: string; qty: string; etd: string; eta: string };
const LBL = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INP = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

function ImporDialog({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (d: FormData) => void }) {
    const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
        defaultValues: { supplier: "", produk: "", qty: "", etd: "", eta: "" },
    });
    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader><DialogTitle className="text-sm font-extrabold uppercase">Tambah Shipment Impor</DialogTitle></DialogHeader>
                <form onSubmit={handleSubmit(onSave)} className="space-y-4">
                    <div>
                        <label className={LBL}>Supplier <span className="text-red-500">*</span></label>
                        <Input {...register("supplier", { required: "Wajib" })} className={cn(INP, errors.supplier && "border-red-500")} placeholder="Nama supplier..." />
                    </div>
                    <div>
                        <label className={LBL}>Produk / Bahan <span className="text-red-500">*</span></label>
                        <Input {...register("produk", { required: "Wajib" })} className={cn(INP, errors.produk && "border-red-500")} placeholder="Nama produk atau bahan..." />
                    </div>
                    <div>
                        <label className={LBL}>Qty <span className="text-red-500">*</span></label>
                        <Input type="number" min="1" {...register("qty", { required: "Wajib" })} className={cn(INP, errors.qty && "border-red-500")} placeholder="0" />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LBL}>ETD (Keberangkatan)</label>
                            <Input type="date" {...register("etd")} className={INP} />
                        </div>
                        <div>
                            <label className={LBL}>ETA (Kedatangan)</label>
                            <Input type="date" {...register("eta")} className={INP} />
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

export function MockConsolImporPage() {
    usePageTitle("Konsolidasi Impor");
    const { items, create, update, remove } = useLocalStore<ConsolImpor>("consol_impor", SEED);
    const [search, setSearch] = useState("");
    const [createOpen, setCreateOpen] = useState(false);

    const filtered = useMemo(() => {
        if (!search) return items;
        const q = search.toLowerCase();
        return items.filter((i) => i.ref_no.toLowerCase().includes(q) || i.supplier.toLowerCase().includes(q) || i.produk.toLowerCase().includes(q));
    }, [items, search]);

    function handleCreate(d: FormData) {
        create({ ref_no: nextRefNo("IMP", items), supplier: d.supplier, produk: d.produk, qty: Number(d.qty), etd: d.etd, eta: d.eta, status: "ON_TRANSIT", created_at: new Date().toISOString().split("T")[0] });
        setCreateOpen(false);
    }

    const columns: ColumnDef<ConsolImpor>[] = [
        { accessorKey: "ref_no", header: "No", cell: ({ row }) => <span className="font-mono text-xs font-bold">{row.original.ref_no}</span> },
        { accessorKey: "supplier", header: "Supplier" },
        { accessorKey: "produk", header: "Produk / Bahan" },
        { accessorKey: "qty", header: "Qty", cell: ({ row }) => <span className="font-mono">{row.original.qty.toLocaleString()}</span> },
        { accessorKey: "etd", header: "ETD", cell: ({ row }) => <span className="text-muted-foreground text-sm">{fmtDate(row.original.etd)}</span> },
        { accessorKey: "eta", header: "ETA", cell: ({ row }) => <span className="text-muted-foreground text-sm">{fmtDate(row.original.eta)}</span> },
        {
            accessorKey: "status", header: "Status",
            cell: ({ row }) => <StatusPill cls={IMPOR_STATUS_CLS[row.original.status]}>{IMPOR_STATUS_LBL[row.original.status]}</StatusPill>,
        },
        {
            id: "actions", header: "",
            cell: ({ row }) => {
                const next = NEXT_STATUS[row.original.status];
                const canCancel = row.original.status !== "ARRIVED" && row.original.status !== "CANCELLED";
                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                            {next && (
                                <DropdownMenuItem onClick={() => update(row.original.id, { status: next })}>
                                    <ChevronRight className="h-3.5 w-3.5 mr-2" />{NEXT_LBL[row.original.status]}
                                </DropdownMenuItem>
                            )}
                            {canCancel && (
                                <DropdownMenuItem className="text-zinc-600" onClick={() => update(row.original.id, { status: "CANCELLED" })}>
                                    Batalkan
                                </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-red-600" onClick={() => remove(row.original.id)}><Trash2 className="h-3.5 w-3.5 mr-2" />Hapus</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                );
            },
        },
    ];

    const kpis: ConsolKpi[] = [
        { label: "Total Shipment", value: filtered.length, icon: Ship, color: "text-primary", bg: "bg-primary/10" },
        { label: "On Transit", value: filtered.filter((r) => r.status === "ON_TRANSIT").length, icon: Ship, color: "text-blue-600", bg: "bg-blue-50" },
        { label: "Bea Cukai", value: filtered.filter((r) => r.status === "CUSTOMS").length, icon: Building2, color: "text-amber-600", bg: "bg-amber-50" },
        { label: "Tiba", value: filtered.filter((r) => r.status === "ARRIVED").length, icon: PackageCheck, color: "text-emerald-600", bg: "bg-emerald-50" },
    ];

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Konsolidasi Impor</h1>
                    <p className="text-sm text-muted-foreground font-medium">Pantau status pengiriman impor dari supplier luar negeri.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Tambah Shipment
                    </Button>
                </div>
            </div>

            <ConsolKpiRow items={kpis} />

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <InputGroup className="w-full md:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari no. atau supplier..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>
            {createOpen && <ImporDialog key="new" open onClose={() => setCreateOpen(false)} onSave={handleCreate} />}
        </div>
    );
}
