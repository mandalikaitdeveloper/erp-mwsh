// MOCK — migrate when BE ships /purchase/po
import { useState, useEffect, useMemo } from "react";
import { Plus, Download, Eye, CheckCircle2, XCircle, Trash2, MoreHorizontal, ShoppingCart, Clock, PackageCheck } from "lucide-react";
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
import {
    PO_STATUS_CLS, PO_STATUS_LBL, fmtDate, fmtCurrency, poTotal,
    type PO, type POStatus, type RFQ,
} from "../_types";
import { POCreateDialog } from "./po-create";
import { PODetailDialog } from "./po-detail";

const ALL_STATUSES: POStatus[] = ["DRAFT", "CONFIRMED", "PARTIAL", "RECEIVED", "CANCELLED"];

function StatusBadge({ s }: { s: POStatus }) {
    return (
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border", PO_STATUS_CLS[s])}>
            {PO_STATUS_LBL[s]}
        </span>
    );
}

type PrefillRfq = { rfq_id: number; rfq_ref: string; supplier: string };

export function MockPOPage() {
    usePageTitle("Purchase Order");
    const { items: pos, create, update, remove } = useLocalStore<PO>("purchase_po", []);
    const { items: rfqs } = useLocalStore<RFQ>("purchase_rfq", []);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<POStatus | "">("");
    const [createOpen, setCreateOpen] = useState(false);
    const [detailPo, setDetailPo] = useState<PO | null>(null);
    const [prefillRfq, setPrefillRfq] = useState<PrefillRfq | null>(null);

    // Check sessionStorage for RFQ-originated navigation
    useEffect(() => {
        try {
            const stored = sessionStorage.getItem("mock_create_po_from_rfq");
            if (stored) {
                const data = JSON.parse(stored) as PrefillRfq;
                setPrefillRfq(data);
                setCreateOpen(true);
                sessionStorage.removeItem("mock_create_po_from_rfq");
            }
        } catch { /* ignore */ }
    }, []);

    const filtered = useMemo(() => {
        let list = pos;
        if (statusFilter) list = list.filter((p) => p.status === statusFilter);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((p) =>
                p.ref_no.toLowerCase().includes(q) ||
                p.supplier.toLowerCase().includes(q) ||
                (p.rfq_ref ?? "").toLowerCase().includes(q),
            );
        }
        return list;
    }, [pos, search, statusFilter]);

    function handleCreate(data: Omit<PO, "id" | "status" | "created_at" | "ref_no">) {
        create({ ...data, ref_no: nextRefNo("PO", pos), status: "DRAFT", created_at: new Date().toISOString() });
        setCreateOpen(false);
        setPrefillRfq(null);
    }

    const columns: ColumnDef<PO>[] = [
        {
            accessorKey: "ref_no",
            header: "No. PO",
            cell: ({ row }) => (
                <button className="font-mono text-xs font-bold text-primary hover:underline" onClick={() => setDetailPo(row.original)}>
                    {row.original.ref_no}
                </button>
            ),
        },
        {
            accessorKey: "rfq_ref",
            header: "Ref RFQ",
            cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.rfq_ref ?? "-"}</span>,
        },
        { accessorKey: "supplier", header: "Supplier" },
        {
            accessorKey: "delivery_date",
            header: "Target Kirim",
            cell: ({ row }) => <span className="text-sm text-muted-foreground">{fmtDate(row.original.delivery_date)}</span>,
        },
        {
            id: "total",
            header: "Total",
            cell: ({ row }) => <span className="font-mono text-sm">{fmtCurrency(poTotal(row.original.items))}</span>,
        },
        {
            accessorKey: "status",
            header: "Status",
            cell: ({ row }) => <StatusBadge s={row.original.status} />,
        },
        {
            id: "actions",
            header: "",
            cell: ({ row }) => {
                const po = row.original;
                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7">
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem onClick={() => setDetailPo(po)}>
                                <Eye className="h-3.5 w-3.5 mr-2" />Detail
                            </DropdownMenuItem>
                            {po.status === "DRAFT" && (
                                <DropdownMenuItem onClick={() => update(po.id, { status: "CONFIRMED" })}>
                                    <CheckCircle2 className="h-3.5 w-3.5 mr-2" />Konfirmasi
                                </DropdownMenuItem>
                            )}
                            {(po.status === "DRAFT" || po.status === "CONFIRMED") && (
                                <DropdownMenuItem className="text-orange-600" onClick={() => update(po.id, { status: "CANCELLED" })}>
                                    <XCircle className="h-3.5 w-3.5 mr-2" />Batalkan
                                </DropdownMenuItem>
                            )}
                            {po.status === "DRAFT" && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem className="text-red-600" onClick={() => remove(po.id)}>
                                        <Trash2 className="h-3.5 w-3.5 mr-2" />Hapus
                                    </DropdownMenuItem>
                                </>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                );
            },
        },
    ];

    const countByStatus = (s: POStatus) => pos.filter((p) => p.status === s).length;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Purchase Order
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">Kelola pesanan pembelian ke supplier.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled>
                        <Download className="h-4 w-4 mr-2" />Export
                    </Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Buat PO
                    </Button>
                </div>
            </div>

            {/* KPI stat row */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { label: "Total PO", value: pos.length, icon: ShoppingCart, color: "text-primary", bg: "bg-primary/10" },
                    { label: "Draft", value: countByStatus("DRAFT"), icon: Clock, color: "text-zinc-600", bg: "bg-zinc-100" },
                    { label: "Dikonfirmasi", value: countByStatus("CONFIRMED"), icon: CheckCircle2, color: "text-blue-600", bg: "bg-blue-50" },
                    { label: "Sebagian/Selesai", value: countByStatus("PARTIAL") + countByStatus("RECEIVED"), icon: PackageCheck, color: "text-emerald-600", bg: "bg-emerald-50" },
                ].map((s) => (
                    <Card key={s.label} className="border-border/60 shadow-none">
                        <CardContent className="p-4 flex items-center gap-3">
                            <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center shrink-0", s.bg)}>
                                <s.icon className={cn("h-4.5 w-4.5", s.color)} />
                            </div>
                            <div>
                                <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">{s.label}</p>
                                <h3 className="text-xl font-black text-foreground">{s.value}</h3>
                            </div>
                        </CardContent>
                    </Card>
                ))}
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 flex flex-col sm:flex-row sm:items-center gap-3">
                    <InputGroup className="w-full sm:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari no. PO, supplier, atau RFQ..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                    <div className="flex gap-2 flex-wrap">
                        <button onClick={() => setStatusFilter("")} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", !statusFilter ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                            Semua
                        </button>
                        {ALL_STATUSES.map((s) => (
                            <button key={s} onClick={() => setStatusFilter(statusFilter === s ? "" : s)} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", statusFilter === s ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                                {PO_STATUS_LBL[s]}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>

            <POCreateDialog
                open={createOpen}
                onClose={() => { setCreateOpen(false); setPrefillRfq(null); }}
                onSave={handleCreate}
                rfqs={rfqs}
                prefillRfq={prefillRfq}
            />

            <PODetailDialog
                po={detailPo}
                onClose={() => setDetailPo(null)}
                onConfirm={(id) => update(id, { status: "CONFIRMED" })}
                onCancel={(id) => update(id, { status: "CANCELLED" })}
                onDelete={(id) => remove(id)}
            />
        </div>
    );
}
