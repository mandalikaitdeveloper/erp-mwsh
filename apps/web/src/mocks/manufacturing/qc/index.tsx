// MOCK — migrate when BE ships /manufacturing/qc
import { useState, useEffect, useMemo } from "react";
import { Plus, Download, Eye, CheckCircle2, XCircle, MinusCircle, Trash2, MoreHorizontal, FlaskConical, Clock } from "lucide-react";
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
import { QC_STATUS_CLS, QC_STATUS_LBL, fmtDate, fmtQty, type QCRecord, type QCStatus, type ProductionResult } from "../_types";
import { QCCreateDialog } from "./qc-create";
import { QCDetailDialog } from "./qc-detail";

const ALL_STATUSES: QCStatus[] = ["PENDING", "PASSED", "PARTIAL", "FAILED"];

function StatusBadge({ s }: { s: QCStatus }) {
    return (
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border", QC_STATUS_CLS[s])}>
            {QC_STATUS_LBL[s]}
        </span>
    );
}

type PrefillQC = {
    hasil_id: number; hasil_ref: string;
    wo_id: number | null; wo_ref: string | null;
    fg_id: number; fg_name: string; fg_code: string;
    batch_no: string; qty_check: number;
};

export function MockQCPage() {
    usePageTitle("Quality Control");
    const { items: qcs, create, update, remove } = useLocalStore<QCRecord>("manufacturing_qc", []);
    const { items: results } = useLocalStore<ProductionResult>("manufacturing_results", []);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<QCStatus | "">("");
    const [createOpen, setCreateOpen] = useState(false);
    const [detailQc, setDetailQc] = useState<QCRecord | null>(null);
    const [prefill, setPrefill] = useState<PrefillQC | null>(null);

    useEffect(() => {
        try {
            const stored = sessionStorage.getItem("mock_create_qc_from_result");
            if (stored) {
                const data = JSON.parse(stored) as PrefillQC;
                setPrefill(data);
                setCreateOpen(true);
                sessionStorage.removeItem("mock_create_qc_from_result");
            }
        } catch { /* ignore */ }
    }, []);

    const filtered = useMemo(() => {
        let list = qcs;
        if (statusFilter) list = list.filter((q) => q.status === statusFilter);
        if (search) {
            const s = search.toLowerCase();
            list = list.filter((q) =>
                q.ref_no.toLowerCase().includes(s) ||
                q.fg_name.toLowerCase().includes(s) ||
                q.fg_code.toLowerCase().includes(s) ||
                (q.batch_no ?? "").toLowerCase().includes(s) ||
                (q.hasil_ref ?? "").toLowerCase().includes(s),
            );
        }
        return list;
    }, [qcs, search, statusFilter]);

    function handleCreate(data: Omit<QCRecord, "id" | "status" | "created_at" | "ref_no">) {
        create({ ...data, ref_no: nextRefNo("QC", qcs), status: "PENDING", created_at: new Date().toISOString() });
        setCreateOpen(false);
        setPrefill(null);
    }

    const columns: ColumnDef<QCRecord>[] = [
        {
            accessorKey: "ref_no",
            header: "No. QC",
            cell: ({ row }) => (
                <button className="font-mono text-xs font-bold text-primary hover:underline" onClick={() => setDetailQc(row.original)}>
                    {row.original.ref_no}
                </button>
            ),
        },
        { accessorKey: "hasil_ref", header: "Ref Hasil", cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.hasil_ref ?? "-"}</span> },
        { accessorKey: "fg_name", header: "Produk" },
        { accessorKey: "batch_no", header: "Batch", cell: ({ row }) => <span className="font-mono text-xs">{row.original.batch_no || "-"}</span> },
        { accessorKey: "qty_pass", header: "Lolos", cell: ({ row }) => <span className="font-mono font-bold text-emerald-700">{fmtQty(row.original.qty_pass)}</span> },
        { accessorKey: "qty_fail", header: "Gagal", cell: ({ row }) => <span className={cn("font-mono font-bold", row.original.qty_fail > 0 ? "text-red-600" : "text-slate-400")}>{fmtQty(row.original.qty_fail)}</span> },
        { accessorKey: "check_date", header: "Tgl Cek", cell: ({ row }) => <span className="text-sm text-muted-foreground">{fmtDate(row.original.check_date)}</span> },
        { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge s={row.original.status} /> },
        {
            id: "actions",
            header: "",
            cell: ({ row }) => {
                const q = row.original;
                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7">
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem onClick={() => setDetailQc(q)}>
                                <Eye className="h-3.5 w-3.5 mr-2" />Detail
                            </DropdownMenuItem>
                            {q.status === "PENDING" && (
                                <>
                                    <DropdownMenuItem onClick={() => update(q.id, { status: "PASSED" })}>
                                        <CheckCircle2 className="h-3.5 w-3.5 mr-2" />Lolos
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => update(q.id, { status: "PARTIAL" })}>
                                        <MinusCircle className="h-3.5 w-3.5 mr-2" />Sebagian
                                    </DropdownMenuItem>
                                    <DropdownMenuItem className="text-red-600" onClick={() => update(q.id, { status: "FAILED" })}>
                                        <XCircle className="h-3.5 w-3.5 mr-2" />Gagal
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem className="text-red-600" onClick={() => remove(q.id)}>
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

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Quality Control</h1>
                    <p className="text-sm text-muted-foreground font-medium">Catat hasil inspeksi kualitas produk jadi.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Input QC
                    </Button>
                </div>
            </div>

            {/* KPI stat row */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { label: "Total QC", value: qcs.length, icon: FlaskConical, color: "text-primary", bg: "bg-primary/10" },
                    { label: "Menunggu", value: qcs.filter((q) => q.status === "PENDING").length, icon: Clock, color: "text-zinc-600", bg: "bg-zinc-100" },
                    { label: "Lolos", value: qcs.filter((q) => q.status === "PASSED").length, icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50" },
                    { label: "Gagal", value: qcs.filter((q) => q.status === "FAILED").length, icon: XCircle, color: "text-red-600", bg: "bg-red-50" },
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
                        <InputGroupInput placeholder="Cari no. QC, produk, atau batch..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                    <div className="flex gap-2 flex-wrap">
                        <button onClick={() => setStatusFilter("")} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", !statusFilter ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                            Semua
                        </button>
                        {ALL_STATUSES.map((s) => (
                            <button key={s} onClick={() => setStatusFilter(statusFilter === s ? "" : s)} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", statusFilter === s ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                                {QC_STATUS_LBL[s]}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>

            <QCCreateDialog
                open={createOpen}
                onClose={() => { setCreateOpen(false); setPrefill(null); }}
                onSave={handleCreate}
                results={results}
                prefill={prefill}
            />
            <QCDetailDialog
                qc={detailQc}
                onClose={() => setDetailQc(null)}
                onPass={(id) => update(id, { status: "PASSED" })}
                onFail={(id) => update(id, { status: "FAILED" })}
                onPartial={(id) => update(id, { status: "PARTIAL" })}
                onDelete={(id) => remove(id)}
            />
        </div>
    );
}
