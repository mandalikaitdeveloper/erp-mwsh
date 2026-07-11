// MOCK — migrate when BE ships /finance/cash
import { useState, useMemo } from "react";
import { Plus, Download, Trash2, MoreHorizontal, ArrowUpCircle, ArrowDownCircle, Search, Wallet, TrendingUp, TrendingDown, Landmark, Receipt } from "lucide-react";
import { useForm } from "react-hook-form";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import { useLocalStore, nextRefNo } from "@/lib/mock";
import type { ColumnDef } from "@tanstack/react-table";
import { fmtDate, fmtCurrency, type CashEntry, type CashTipe } from "../_types";

type Form = { tanggal: string; keterangan: string; referensi: string; tipe: CashTipe; nominal: string; notes: string };

function CashFormDialog({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (d: Omit<CashEntry, "id" | "ref_no" | "created_at">) => void }) {
    const { register, handleSubmit, reset, watch, formState: { errors } } = useForm<Form>({
        defaultValues: { tanggal: "", keterangan: "", referensi: "", tipe: "MASUK", nominal: "", notes: "" },
    });
    watch("tipe");
    useMemo(() => { if (!open) reset(); }, [open, reset]);
    const onSubmit = handleSubmit((data) => {
        onSave({ tanggal: data.tanggal, keterangan: data.keterangan, referensi: data.referensi, tipe: data.tipe, nominal: parseFloat(data.nominal) || 0, notes: data.notes });
    });
    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md p-0 gap-0 overflow-hidden">
                <DialogHeader className="px-6 py-5 border-b border-slate-100 bg-slate-50/50">
                    <DialogTitle className="text-xs font-black uppercase tracking-widest text-slate-800 flex items-center gap-2">
                        <div className="p-1 bg-primary/10 rounded">
                            <Landmark className="h-3.5 w-3.5 text-primary" />
                        </div>
                        Input Mutasi Kas Baru
                    </DialogTitle>
                </DialogHeader>
                <form onSubmit={onSubmit}>
                    <div className="p-6 space-y-5">
                        <div>
                            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Tipe Transaksi</label>
                            <div className="flex gap-2">
                                {(["MASUK", "KELUAR"] as CashTipe[]).map((t) => (
                                    <label key={t} className="flex-1">
                                        <input type="radio" value={t} {...register("tipe")} className="peer hidden" />
                                        <div className={cn(
                                            "flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 transition-all cursor-pointer",
                                            "peer-checked:bg-white peer-checked:shadow-sm peer-checked:scale-[1.02]",
                                            t === "MASUK" 
                                                ? "peer-checked:border-emerald-500 peer-checked:text-emerald-700 border-transparent bg-slate-50 text-slate-400" 
                                                : "peer-checked:border-red-500 peer-checked:text-red-700 border-transparent bg-slate-50 text-slate-400"
                                        )}>
                                            {t === "MASUK" ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                                            <span className="text-[11px] font-black uppercase tracking-widest">{t}</span>
                                        </div>
                                    </label>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">Tanggal</label>
                                <Input type="date" {...register("tanggal", { required: "Wajib diisi" })} className="rounded-xl border-slate-200 h-10 shadow-none focus-visible:ring-primary/20" />
                                {errors.tanggal && <p className="text-red-500 text-[9px] font-bold mt-1 ml-1 uppercase">{errors.tanggal.message}</p>}
                            </div>
                            <div>
                                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">Nominal (Rp)</label>
                                <Input type="number" min="0" step="1" {...register("nominal", { required: "Wajib diisi", min: { value: 1, message: "Harus > 0" } })} className="rounded-xl border-slate-200 h-10 shadow-none focus-visible:ring-primary/20 text-right font-mono font-bold" placeholder="0" />
                                {errors.nominal && <p className="text-red-500 text-[9px] font-bold mt-1 ml-1 uppercase">{errors.nominal.message}</p>}
                            </div>
                        </div>

                        <div>
                            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">Keterangan</label>
                            <Input {...register("keterangan", { required: "Wajib diisi" })} className="rounded-xl border-slate-200 h-10 shadow-none focus-visible:ring-primary/20" placeholder="Deskripsi singkat mutasi..." />
                            {errors.keterangan && <p className="text-red-500 text-[9px] font-bold mt-1 ml-1 uppercase">{errors.keterangan.message}</p>}
                        </div>

                        <div>
                            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">Referensi (Opsional)</label>
                            <Input {...register("referensi")} className="rounded-xl border-slate-200 h-10 shadow-none focus-visible:ring-primary/20 font-mono text-xs uppercase" placeholder="No. invoice/kwitansi..." />
                        </div>

                        <div>
                            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">Catatan Tambahan</label>
                            <Textarea {...register("notes")} rows={2} className="rounded-xl border-slate-200 shadow-none focus-visible:ring-primary/20 resize-none" placeholder="Keterangan lebih detail..." />
                        </div>
                    </div>
                    
                    <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/30">
                        <Button type="button" variant="outline" className="rounded-lg h-9 font-bold text-xs" onClick={onClose}>Batal</Button>
                        <Button type="submit" className="bg-primary text-primary-foreground font-bold rounded-lg h-9 text-xs px-5 shadow-sm">
                            Simpan Mutasi
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function MockCashPage() {
    usePageTitle("Cash / Bank");
    const { items: entries, create, remove } = useLocalStore<CashEntry>("finance_cash", []);
    const [search, setSearch] = useState("");
    const [tipeFilter, setTipeFilter] = useState<CashTipe | "">("");
    const [createOpen, setCreateOpen] = useState(false);

    const sorted = useMemo(() => [...entries].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.created_at.localeCompare(a.created_at)), [entries]);

    const withBalance = useMemo(() => {
        // Balance calculation should follow chron order (ASC), but list is shown DESC
        const asc = [...entries].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.created_at.localeCompare(b.created_at));
        let bal = 0;
        const balanceMap = new Map();
        asc.forEach((e) => {
            bal += e.tipe === "MASUK" ? e.nominal : -e.nominal;
            balanceMap.set(e.id, bal);
        });
        return sorted.map((e) => ({ ...e, _balance: balanceMap.get(e.id) }));
    }, [entries, sorted]);

    const filtered = useMemo(() => {
        let list = withBalance;
        if (tipeFilter) list = list.filter((e) => e.tipe === tipeFilter);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((e) => e.keterangan.toLowerCase().includes(q) || e.referensi.toLowerCase().includes(q) || e.ref_no.toLowerCase().includes(q));
        }
        return list;
    }, [withBalance, tipeFilter, search]);

    const totalMasuk = useMemo(() => entries.filter((e) => e.tipe === "MASUK").reduce((s, e) => s + e.nominal, 0), [entries]);
    const totalKeluar = useMemo(() => entries.filter((e) => e.tipe === "KELUAR").reduce((s, e) => s + e.nominal, 0), [entries]);
    const saldoAkhir = totalMasuk - totalKeluar;

    function handleCreate(data: Omit<CashEntry, "id" | "ref_no" | "created_at">) {
        create({ ...data, ref_no: nextRefNo("KAS", entries), created_at: new Date().toISOString() });
        setCreateOpen(false);
    }

    const columns: ColumnDef<CashEntry & { _balance: number }>[] = [
        { 
            accessorKey: "tanggal", 
            header: "Tanggal", 
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-xs font-bold text-slate-800">{fmtDate(row.original.tanggal)}</span>
                    <span className="text-[10px] text-slate-400">{new Date(row.original.created_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</span>
                </div>
            ) 
        },
        { accessorKey: "ref_no", header: "Ref No", cell: ({ row }) => <span className="font-mono text-[11px] font-black text-primary leading-none">{row.original.ref_no}</span> },
        { 
            accessorKey: "keterangan", 
            header: "Keterangan",
            cell: ({ row }) => (
                <div className="flex flex-col max-w-[240px]">
                    <span className="text-[13px] font-bold text-slate-800 leading-snug">{row.original.keterangan}</span>
                    {row.original.referensi && <span className="text-[10px] font-mono text-slate-400 mt-0.5">{row.original.referensi}</span>}
                </div>
            )
        },
        {
            accessorKey: "tipe",
            header: "Tipe",
            cell: ({ row }) => (
                <StatusPill className={row.original.tipe === "MASUK" ? "bg-emerald-50 text-emerald-600 border-emerald-100" : "bg-red-50 text-red-600 border-red-100"}>
                    {row.original.tipe}
                </StatusPill>
            ),
        },
        {
            accessorKey: "nominal",
            header: "Nominal",
            cell: ({ row }) => (
                <div className="flex items-center justify-end gap-1.5">
                    {row.original.tipe === "MASUK" ? <ArrowUpCircle className="h-3 w-3 text-emerald-400" /> : <ArrowDownCircle className="h-3 w-3 text-red-400" />}
                    <span className={cn("font-mono font-black text-sm", row.original.tipe === "MASUK" ? "text-emerald-700" : "text-red-700")}>
                        {fmtCurrency(row.original.nominal)}
                    </span>
                </div>
            ),
        },
        {
            id: "balance",
            header: "Saldo",
            cell: ({ row }) => <span className={cn("font-mono font-black text-sm", row.original._balance >= 0 ? "text-slate-900" : "text-red-600")}>{fmtCurrency(row.original._balance)}</span>,
        },
        {
            id: "actions",
            header: "",
            cell: ({ row }) => (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-36 rounded-xl shadow-lg border-slate-100">
                        <DropdownMenuItem className="text-red-600 font-bold text-xs p-2.5 focus:bg-red-50 focus:text-red-600" onClick={() => remove(row.original.id)}>
                            <Trash2 className="h-3.5 w-3.5 mr-2" />Hapus Mutasi
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            ),
        },
    ];

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black tracking-tight text-slate-800 md:text-[28px] uppercase">Cash / Bank</h1>
                    <p className="text-[13px] text-slate-500 font-medium">Monitoring mutasi kas & bank perusahaaan real-time.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" className="rounded-lg h-9 font-bold text-xs px-4 border-slate-200" disabled><Download className="h-4 w-4 mr-2" />Export CSV</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg h-9 text-xs px-5 shadow-sm" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Input Mutasi Baru
                    </Button>
                </div>
            </div>

            {/* KPI Row */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <Card className="rounded-2xl border-slate-200 shadow-sm overflow-hidden">
                    <CardContent className="p-4 flex items-center gap-4">
                        <div className="h-12 w-12 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
                            <TrendingUp className="h-6 w-6 text-emerald-600" />
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 mb-0.5">Total Masuk</p>
                            <p className="text-xl font-black font-mono text-emerald-700 leading-none">{fmtCurrency(totalMasuk)}</p>
                        </div>
                    </CardContent>
                </Card>
                <Card className="rounded-2xl border-slate-200 shadow-sm overflow-hidden">
                    <CardContent className="p-4 flex items-center gap-4">
                        <div className="h-12 w-12 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                            <TrendingDown className="h-6 w-6 text-red-600" />
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 mb-0.5">Total Keluar</p>
                            <p className="text-xl font-black font-mono text-red-700 leading-none">{fmtCurrency(totalKeluar)}</p>
                        </div>
                    </CardContent>
                </Card>
                <Card className="rounded-2xl border-slate-200 shadow-sm overflow-hidden bg-slate-900 border-slate-900">
                    <CardContent className="p-4 flex items-center gap-4">
                        <div className="h-12 w-12 rounded-xl bg-slate-800 flex items-center justify-center shrink-0">
                            <Wallet className="h-6 w-6 text-gold" />
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-500 mb-0.5">Saldo Akhir</p>
                            <p className={cn("text-xl font-black font-mono leading-none", saldoAkhir >= 0 ? "text-white" : "text-red-400")}>
                                {fmtCurrency(saldoAkhir)}
                            </p>
                        </div>
                    </CardContent>
                </Card>
                <Card className="rounded-2xl border-slate-200 shadow-sm overflow-hidden">
                    <CardContent className="p-4 flex items-center gap-4">
                        <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                            <Receipt className="h-6 w-6 text-primary" />
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 mb-0.5">Jml Transaksi</p>
                            <p className="text-xl font-black font-mono text-slate-900 leading-none tabular-nums">{entries.length.toLocaleString("id-ID")}</p>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <Card className="rounded-2xl border-slate-200 shadow-sm overflow-hidden bg-white">
                <CardHeader className="p-4 md:px-6 md:py-5 flex flex-col sm:flex-row sm:items-center gap-4 border-b border-slate-100 bg-slate-50/30">
                    <div className="flex-1">
                        <InputGroup className="bg-white rounded-xl border-slate-200 ring-offset-transparent focus-within:ring-2 focus-within:ring-primary/20 transition-all overflow-hidden">
                            <InputGroupAddon className="pl-4 pr-2 border-none bg-transparent"><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                            <InputGroupInput placeholder="Cari mutasi, referensi, atau no. ref..." value={search} className="h-10 text-[13px] border-none shadow-none" onChange={(e) => setSearch(e.target.value)} />
                        </InputGroup>
                    </div>
                    <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
                        <button 
                            onClick={() => setTipeFilter("")} 
                            className={cn(
                                "px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all", 
                                !tipeFilter ? "bg-white text-slate-900 shadow-sm" : "text-slate-400 hover:text-slate-600"
                            )}
                        >
                            Semua
                        </button>
                        {(["MASUK", "KELUAR"] as CashTipe[]).map((t) => (
                            <button 
                                key={t} 
                                onClick={() => setTipeFilter(tipeFilter === t ? "" : t)} 
                                className={cn(
                                    "px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all", 
                                    tipeFilter === t ? "bg-white shadow-sm" : "text-slate-400 hover:text-slate-600",
                                    tipeFilter === t && (t === "MASUK" ? "text-emerald-600" : "text-red-600")
                                )}
                            >
                                {t}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <div className="overflow-x-auto">
                    <DataTable
                        tableId="cash-bank-list"
                        columns={columns}
                        data={filtered}
                        page={1}
                        pageSize={filtered.length || 1}
                        total={filtered.length}
                        onPageChange={() => {}}
                        onPageSizeChange={() => {}}
                    />
                </div>
            </Card>
            <CashFormDialog open={createOpen} onClose={() => setCreateOpen(false)} onSave={handleCreate} />
        </div>
    );
}
