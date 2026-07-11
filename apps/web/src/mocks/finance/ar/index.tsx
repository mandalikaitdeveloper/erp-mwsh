// MOCK — migrate when BE ships /finance/ar
import { useState, useMemo } from "react";
import { Plus, Download, Eye, MoreHorizontal, Trash2, CircleDollarSign, Wallet, CheckCircle2, AlertTriangle } from "lucide-react";
import { Search } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useLocalStore, nextRefNo } from "@/lib/mock";
import type { ColumnDef } from "@tanstack/react-table";
import { INVOICE_STATUS_CLS, INVOICE_STATUS_LBL, fmtDate, fmtCurrency, invoiceSisa, resolveInvoiceStatus, type ARInvoice, type InvoiceStatus } from "../_types";
import { FinanceKpiRow, type FinanceKpi } from "../_components";
import { ARFormDialog } from "./ar-form";
import { ARDetailDialog } from "./ar-detail";

const ALL_STATUSES: InvoiceStatus[] = ["BELUM_BAYAR", "SEBAGIAN", "LUNAS", "JATUH_TEMPO"];

function StatusBadge({ s }: { s: InvoiceStatus }) {
    return <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide border", INVOICE_STATUS_CLS[s])}>{INVOICE_STATUS_LBL[s]}</span>;
}

export function MockARPage() {
    usePageTitle("Account Receivable");
    const { items: ars, create, update, remove } = useLocalStore<ARInvoice>("finance_ar", []);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<InvoiceStatus | "">("");
    const [createOpen, setCreateOpen] = useState(false);
    const [detailAr, setDetailAr] = useState<ARInvoice | null>(null);

    const filtered = useMemo(() => {
        let list = ars;
        if (statusFilter) list = list.filter((a) => a.status === statusFilter);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((a) => a.ref_no.toLowerCase().includes(q) || a.pelanggan.toLowerCase().includes(q));
        }
        return list;
    }, [ars, search, statusFilter]);

    const kpis = useMemo<FinanceKpi[]>(() => {
        const totalTagihan = ars.reduce((s, a) => s + a.total_amount, 0);
        const outstanding = ars.reduce((s, a) => s + invoiceSisa(a), 0);
        const lunas = ars.filter((a) => a.status === "LUNAS").length;
        const jatuhTempo = ars.filter((a) => a.status === "JATUH_TEMPO").length;
        return [
            { label: "Total Tagihan", value: fmtCurrency(totalTagihan), icon: CircleDollarSign, color: "text-primary", bg: "bg-primary/10" },
            { label: "Outstanding", value: fmtCurrency(outstanding), icon: Wallet, color: "text-amber-600", bg: "bg-amber-50" },
            { label: "Lunas", value: lunas, icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50" },
            { label: "Jatuh Tempo", value: jatuhTempo, icon: AlertTriangle, color: "text-red-600", bg: "bg-red-50" },
        ];
    }, [ars]);

    function handleCreate(data: Omit<ARInvoice, "id" | "status" | "created_at" | "ref_no" | "paid_amount">) {
        const status = resolveInvoiceStatus(0, data.total_amount, data.jatuh_tempo);
        create({ ...data, ref_no: nextRefNo("AR", ars), paid_amount: 0, status, created_at: new Date().toISOString() });
        setCreateOpen(false);
    }

    const columns: ColumnDef<ARInvoice>[] = [
        {
            accessorKey: "ref_no",
            header: "No. Invoice",
            cell: ({ row }) => <button className="font-mono text-xs font-bold text-primary hover:underline" onClick={() => setDetailAr(row.original)}>{row.original.ref_no}</button>,
        },
        { accessorKey: "pelanggan", header: "Pelanggan" },
        { accessorKey: "tgl_invoice", header: "Tgl Invoice", cell: ({ row }) => <span className="text-sm text-muted-foreground">{fmtDate(row.original.tgl_invoice)}</span> },
        { accessorKey: "jatuh_tempo", header: "Jatuh Tempo", cell: ({ row }) => <span className={cn("text-sm", row.original.status === "JATUH_TEMPO" ? "text-red-600 font-bold" : "text-muted-foreground")}>{fmtDate(row.original.jatuh_tempo)}</span> },
        { accessorKey: "total_amount", header: "Total", cell: ({ row }) => <span className="font-mono text-sm">{fmtCurrency(row.original.total_amount)}</span> },
        { id: "sisa", header: "Sisa", cell: ({ row }) => <span className={cn("font-mono font-bold text-sm", invoiceSisa(row.original) > 0 ? "text-amber-600" : "text-slate-400")}>{fmtCurrency(invoiceSisa(row.original))}</span> },
        { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge s={row.original.status} /> },
        {
            id: "actions",
            header: "",
            cell: ({ row }) => {
                const a = row.original;
                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40">
                            <DropdownMenuItem onClick={() => setDetailAr(a)}><Eye className="h-3.5 w-3.5 mr-2" />Detail</DropdownMenuItem>
                            {a.status === "BELUM_BAYAR" && (
                                <><DropdownMenuSeparator />
                                <DropdownMenuItem className="text-red-600" onClick={() => remove(a.id)}><Trash2 className="h-3.5 w-3.5 mr-2" />Hapus</DropdownMenuItem></>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                );
            },
        },
    ];

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Account Receivable</h1>
                    <p className="text-sm text-muted-foreground font-medium">Kelola piutang usaha — invoice dan penagihan ke pelanggan.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Input Invoice
                    </Button>
                </div>
            </div>
            <FinanceKpiRow items={kpis} />
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 flex flex-col sm:flex-row sm:items-center gap-3">
                    <InputGroup className="w-full sm:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari no. invoice atau pelanggan..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                    <div className="flex gap-2 flex-wrap">
                        <button onClick={() => setStatusFilter("")} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", !statusFilter ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>Semua</button>
                        {ALL_STATUSES.map((s) => (
                            <button key={s} onClick={() => setStatusFilter(statusFilter === s ? "" : s)} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", statusFilter === s ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                                {INVOICE_STATUS_LBL[s]}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>
            <ARFormDialog open={createOpen} onClose={() => setCreateOpen(false)} onSave={handleCreate} />
            <ARDetailDialog
                ar={detailAr}
                onClose={() => setDetailAr(null)}
                onPay={(id, newPaid, newStatus) => update(id, { paid_amount: newPaid, status: newStatus })}
                onDelete={(id) => { remove(id); setDetailAr(null); }}
            />
        </div>
    );
}
