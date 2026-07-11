// MOCK — migrate when BE ships /purchase/rfq
import { useState, useMemo } from "react";
import { Plus, Download, Eye, Send, CheckCircle2, XCircle, Trash2, MoreHorizontal, FileText, Clock, PackageCheck } from "lucide-react";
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
    RFQ_STATUS_CLS, RFQ_STATUS_LBL, fmtDate,
    type RFQ, type RFQStatus,
} from "../_types";
import { RFQCreateDialog } from "./rfq-create";
import { RFQDetailDialog } from "./rfq-detail";

const ALL_STATUSES: RFQStatus[] = ["DRAFT", "SENT", "QUOTED", "CANCELLED"];

function StatusBadge({ s }: { s: RFQStatus }) {
    return (
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border", RFQ_STATUS_CLS[s])}>
            {RFQ_STATUS_LBL[s]}
        </span>
    );
}

export function MockRFQPage() {
    usePageTitle("RFQ");
    const { items: rfqs, create, update, remove } = useLocalStore<RFQ>("purchase_rfq", []);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<RFQStatus | "">("");
    const [createOpen, setCreateOpen] = useState(false);
    const [detailRfq, setDetailRfq] = useState<RFQ | null>(null);

    const filtered = useMemo(() => {
        let list = rfqs;
        if (statusFilter) list = list.filter((r) => r.status === statusFilter);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((r) => r.ref_no.toLowerCase().includes(q) || r.supplier.toLowerCase().includes(q));
        }
        return list;
    }, [rfqs, search, statusFilter]);

    function handleCreate(data: Omit<RFQ, "id" | "status" | "created_at" | "ref_no">) {
        create({ ...data, ref_no: nextRefNo("RFQ", rfqs), status: "DRAFT", created_at: new Date().toISOString() });
        setCreateOpen(false);
    }

    const columns: ColumnDef<RFQ>[] = [
        {
            accessorKey: "ref_no",
            header: "No. RFQ",
            cell: ({ row }) => (
                <button className="font-mono text-xs font-bold text-primary hover:underline" onClick={() => setDetailRfq(row.original)}>
                    {row.original.ref_no}
                </button>
            ),
        },
        { accessorKey: "supplier", header: "Supplier", cell: ({ row }) => <span className="text-sm">{row.original.supplier}</span> },
        {
            accessorKey: "due_date",
            header: "Batas Penawaran",
            cell: ({ row }) => <span className="text-sm text-muted-foreground">{fmtDate(row.original.due_date)}</span>,
        },
        {
            id: "items_count",
            header: "Item",
            cell: ({ row }) => <span className="font-mono text-sm">{row.original.items.length}</span>,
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
                const rfq = row.original;
                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7">
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem onClick={() => setDetailRfq(rfq)}>
                                <Eye className="h-3.5 w-3.5 mr-2" />Detail
                            </DropdownMenuItem>
                            {rfq.status === "DRAFT" && (
                                <DropdownMenuItem onClick={() => update(rfq.id, { status: "SENT" })}>
                                    <Send className="h-3.5 w-3.5 mr-2" />Kirim RFQ
                                </DropdownMenuItem>
                            )}
                            {rfq.status === "SENT" && (
                                <DropdownMenuItem onClick={() => update(rfq.id, { status: "QUOTED" })}>
                                    <CheckCircle2 className="h-3.5 w-3.5 mr-2" />Tandai Quoted
                                </DropdownMenuItem>
                            )}
                            {(rfq.status === "DRAFT" || rfq.status === "SENT") && (
                                <DropdownMenuItem className="text-orange-600" onClick={() => update(rfq.id, { status: "CANCELLED" })}>
                                    <XCircle className="h-3.5 w-3.5 mr-2" />Batalkan
                                </DropdownMenuItem>
                            )}
                            {rfq.status === "DRAFT" && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem className="text-red-600" onClick={() => remove(rfq.id)}>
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

    const countByStatus = (s: RFQStatus) => rfqs.filter((r) => r.status === s).length;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Request For Quotation
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">Kelola permintaan penawaran harga ke supplier.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled>
                        <Download className="h-4 w-4 mr-2" />Export
                    </Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Buat RFQ
                    </Button>
                </div>
            </div>

            {/* KPI stat row */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { label: "Total RFQ", value: rfqs.length, icon: FileText, color: "text-primary", bg: "bg-primary/10" },
                    { label: "Draft", value: countByStatus("DRAFT"), icon: Clock, color: "text-zinc-600", bg: "bg-zinc-100" },
                    { label: "Terkirim", value: countByStatus("SENT"), icon: Send, color: "text-blue-600", bg: "bg-blue-50" },
                    { label: "Diquotasi", value: countByStatus("QUOTED"), icon: PackageCheck, color: "text-emerald-600", bg: "bg-emerald-50" },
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
                        <InputGroupInput placeholder="Cari no. atau supplier..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                    <div className="flex gap-2 flex-wrap">
                        <button
                            onClick={() => setStatusFilter("")}
                            className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", !statusFilter ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}
                        >
                            Semua
                        </button>
                        {ALL_STATUSES.map((s) => (
                            <button
                                key={s}
                                onClick={() => setStatusFilter(statusFilter === s ? "" : s)}
                                className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", statusFilter === s ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}
                            >
                                {RFQ_STATUS_LBL[s]}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable
                        columns={columns}
                        data={filtered}
                        page={1}
                        pageSize={25}
                        total={filtered.length}
                        onPageChange={() => {}}
                        onPageSizeChange={() => {}}
                    />
                </CardContent>
            </Card>

            <RFQCreateDialog open={createOpen} onClose={() => setCreateOpen(false)} onSave={handleCreate} />

            <RFQDetailDialog
                rfq={detailRfq}
                onClose={() => setDetailRfq(null)}
                onSend={(id) => update(id, { status: "SENT" })}
                onQuote={(id) => update(id, { status: "QUOTED" })}
                onCancel={(id) => update(id, { status: "CANCELLED" })}
                onDelete={(id) => remove(id)}
            />
        </div>
    );
}
