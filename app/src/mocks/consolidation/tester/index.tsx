// MOCK — migrate when BE ships /consolidation/tester
import { useState, useMemo } from "react";
import { Plus, Download, Trash2, MoreHorizontal, Search, ChevronRight, Send, Clock, Truck, PackageCheck } from "lucide-react";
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
import { TESTER_STATUS_CLS, type TesterStatus, type ConsolTester } from "../_types";
import { ConsolKpiRow, StatusPill, type ConsolKpi } from "../_components";

const SEED: ConsolTester[] = [
    { id: 1, ref_no: "TST-2026-0001", distributor: "PT Distribusi Makmur", produk: "Tester Face Serum 60ml", qty: 100, periode: "Juni 2026", status: "DITERIMA", created_at: "2026-06-01" },
    { id: 2, ref_no: "TST-2026-0002", distributor: "CV Sejahtera Abadi", produk: "Tester Toner 30ml", qty: 50, periode: "Juni 2026", status: "DIKIRIM", created_at: "2026-06-03" },
    { id: 3, ref_no: "TST-2026-0003", distributor: "PT Global Distribusi", produk: "Tester Eye Cream 15ml", qty: 30, periode: "Juni 2026", status: "PENDING", created_at: "2026-06-05" },
    { id: 4, ref_no: "TST-2026-0004", distributor: "CV Prima Jaya", produk: "Tester Moisturizer 50ml", qty: 80, periode: "Juli 2026", status: "PENDING", created_at: "2026-06-10" },
];

const DISTRIBUTORS = ["PT Distribusi Makmur", "CV Sejahtera Abadi", "PT Global Distribusi", "CV Prima Jaya"];
const TESTER_PRODUCTS = ["Tester Face Serum 60ml", "Tester Toner 30ml", "Tester Eye Cream 15ml", "Tester Moisturizer 50ml", "Tester Body Lotion 100ml", "Tester Lip Serum 20ml"];

const NEXT_STATUS: Partial<Record<TesterStatus, TesterStatus>> = { PENDING: "DIKIRIM", DIKIRIM: "DITERIMA" };
const NEXT_LBL: Partial<Record<TesterStatus, string>> = { PENDING: "Kirim", DIKIRIM: "Konfirmasi Terima" };

type FormData = { distributor: string; produk: string; qty: string; periode: string };
const LBL = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INP = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

function TesterDialog({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (d: FormData) => void }) {
    const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
        defaultValues: { distributor: "", produk: "", qty: "", periode: "Juni 2026" },
    });
    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader><DialogTitle className="text-sm font-extrabold uppercase">Kirim Tester</DialogTitle></DialogHeader>
                <form onSubmit={handleSubmit(onSave)} className="space-y-4">
                    <div>
                        <label className={LBL}>Distributor <span className="text-red-500">*</span></label>
                        <select {...register("distributor", { required: "Wajib" })} className={cn("w-full rounded-md border px-3 h-9 text-sm bg-background", INP, errors.distributor && "border-red-500")}>
                            <option value="">Pilih distributor...</option>
                            {DISTRIBUTORS.map((d) => <option key={d} value={d}>{d}</option>)}
                        </select>
                        {errors.distributor && <p className="text-red-500 text-xs mt-1">{errors.distributor.message}</p>}
                    </div>
                    <div>
                        <label className={LBL}>Produk Tester <span className="text-red-500">*</span></label>
                        <select {...register("produk", { required: "Wajib" })} className={cn("w-full rounded-md border px-3 h-9 text-sm bg-background", INP, errors.produk && "border-red-500")}>
                            <option value="">Pilih produk...</option>
                            {TESTER_PRODUCTS.map((p) => <option key={p} value={p}>{p}</option>)}
                        </select>
                        {errors.produk && <p className="text-red-500 text-xs mt-1">{errors.produk.message}</p>}
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LBL}>Qty <span className="text-red-500">*</span></label>
                            <Input type="number" min="1" {...register("qty", { required: "Wajib" })} className={cn(INP, errors.qty && "border-red-500")} placeholder="0" />
                        </div>
                        <div>
                            <label className={LBL}>Periode <span className="text-red-500">*</span></label>
                            <Input {...register("periode", { required: "Wajib" })} className={cn(INP, errors.periode && "border-red-500")} placeholder="Juni 2026" />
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

export function MockConsolTesterPage() {
    usePageTitle("Konsolidasi Tester");
    const { items, create, update, remove } = useLocalStore<ConsolTester>("consol_tester", SEED);
    const [search, setSearch] = useState("");
    const [createOpen, setCreateOpen] = useState(false);

    const filtered = useMemo(() => {
        if (!search) return items;
        const q = search.toLowerCase();
        return items.filter((i) => i.distributor.toLowerCase().includes(q) || i.produk.toLowerCase().includes(q) || i.ref_no.toLowerCase().includes(q));
    }, [items, search]);

    function handleCreate(d: FormData) {
        create({ ref_no: nextRefNo("TST", items), distributor: d.distributor, produk: d.produk, qty: Number(d.qty), periode: d.periode, status: "PENDING", created_at: new Date().toISOString().split("T")[0] });
        setCreateOpen(false);
    }

    const columns: ColumnDef<ConsolTester>[] = [
        { accessorKey: "ref_no", header: "No", cell: ({ row }) => <span className="font-mono text-xs font-bold">{row.original.ref_no}</span> },
        { accessorKey: "distributor", header: "Distributor" },
        { accessorKey: "produk", header: "Produk" },
        { accessorKey: "qty", header: "Qty", cell: ({ row }) => <span className="font-mono">{row.original.qty.toLocaleString()}</span> },
        { accessorKey: "periode", header: "Periode" },
        {
            accessorKey: "status", header: "Status",
            cell: ({ row }) => <StatusPill cls={TESTER_STATUS_CLS[row.original.status as TesterStatus]}>{row.original.status}</StatusPill>,
        },
        {
            id: "actions", header: "",
            cell: ({ row }) => {
                const next = NEXT_STATUS[row.original.status];
                const canCancel = row.original.status === "PENDING" || row.original.status === "DIKIRIM";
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
                                <DropdownMenuItem className="text-zinc-600" onClick={() => update(row.original.id, { status: "DIBATALKAN" })}>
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
        { label: "Total Pengiriman", value: filtered.length, icon: Send, color: "text-primary", bg: "bg-primary/10" },
        { label: "Pending", value: filtered.filter((r) => r.status === "PENDING").length, icon: Clock, color: "text-amber-600", bg: "bg-amber-50" },
        { label: "Dikirim", value: filtered.filter((r) => r.status === "DIKIRIM").length, icon: Truck, color: "text-blue-600", bg: "bg-blue-50" },
        { label: "Diterima", value: filtered.filter((r) => r.status === "DITERIMA").length, icon: PackageCheck, color: "text-emerald-600", bg: "bg-emerald-50" },
    ];

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Konsolidasi Tester</h1>
                    <p className="text-sm text-muted-foreground font-medium">Ringkasan distribusi kertas tester ke distributor per periode.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Kirim Tester
                    </Button>
                </div>
            </div>

            <ConsolKpiRow items={kpis} />

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <InputGroup className="w-full md:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari distributor atau produk..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>
            {createOpen && <TesterDialog key="new" open onClose={() => setCreateOpen(false)} onSave={handleCreate} />}
        </div>
    );
}
