// MOCK — migrate when BE ships /manufacturing/results
import { useState, useEffect, useMemo } from "react";
import { Plus, Download, Eye, CheckCircle2, Trash2, MoreHorizontal, ClipboardList, Clock } from "lucide-react";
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
import { RESULT_STATUS_CLS, RESULT_STATUS_LBL, fmtDate, fmtQty, type ProductionResult, type ResultStatus, type WO } from "../_types";
import { ResultsCreateDialog } from "./results-create";
import { ResultsDetailDialog } from "./results-detail";

const ALL_STATUSES: ResultStatus[] = ["DRAFT", "CONFIRMED"];

function StatusBadge({ s }: { s: ResultStatus }) {
    return (
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border", RESULT_STATUS_CLS[s])}>
            {RESULT_STATUS_LBL[s]}
        </span>
    );
}

type PrefillWo = { wo_id: number; wo_ref: string; fg_id: number; fg_name: string; fg_code: string; qty_plan: number };

export function MockResultsPage() {
    usePageTitle("Hasil Produksi");
    const { items: results, create, update, remove } = useLocalStore<ProductionResult>("manufacturing_results", []);
    const { items: wos } = useLocalStore<WO>("manufacturing_wo", []);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<ResultStatus | "">("");
    const [createOpen, setCreateOpen] = useState(false);
    const [detailResult, setDetailResult] = useState<ProductionResult | null>(null);
    const [prefillWo, setPrefillWo] = useState<PrefillWo | null>(null);

    useEffect(() => {
        try {
            const stored = sessionStorage.getItem("mock_create_result_from_wo");
            if (stored) {
                const data = JSON.parse(stored) as PrefillWo;
                setPrefillWo(data);
                setCreateOpen(true);
                sessionStorage.removeItem("mock_create_result_from_wo");
            }
        } catch { /* ignore */ }
    }, []);

    const filtered = useMemo(() => {
        let list = results;
        if (statusFilter) list = list.filter((r) => r.status === statusFilter);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((r) =>
                r.ref_no.toLowerCase().includes(q) ||
                r.fg_name.toLowerCase().includes(q) ||
                r.fg_code.toLowerCase().includes(q) ||
                (r.wo_ref ?? "").toLowerCase().includes(q),
            );
        }
        return list;
    }, [results, search, statusFilter]);

    function handleCreate(data: Omit<ProductionResult, "id" | "status" | "created_at" | "ref_no">) {
        create({ ...data, ref_no: nextRefNo("HASIL", results), status: "DRAFT", created_at: new Date().toISOString() });
        setCreateOpen(false);
        setPrefillWo(null);
    }

    const columns: ColumnDef<ProductionResult>[] = [
        {
            accessorKey: "ref_no",
            header: "No. Hasil",
            cell: ({ row }) => (
                <button className="font-mono text-xs font-bold text-primary hover:underline" onClick={() => setDetailResult(row.original)}>
                    {row.original.ref_no}
                </button>
            ),
        },
        { accessorKey: "wo_ref", header: "Ref WO", cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.wo_ref ?? "-"}</span> },
        { accessorKey: "fg_name", header: "Produk" },
        { accessorKey: "qty_actual", header: "Qty Aktual", cell: ({ row }) => <span className="font-mono font-bold text-emerald-700">{fmtQty(row.original.qty_actual)}</span> },
        { accessorKey: "qty_reject", header: "Reject", cell: ({ row }) => <span className={cn("font-mono font-bold", row.original.qty_reject > 0 ? "text-red-600" : "text-slate-400")}>{fmtQty(row.original.qty_reject)}</span> },
        { accessorKey: "production_date", header: "Tgl Produksi", cell: ({ row }) => <span className="text-sm text-muted-foreground">{fmtDate(row.original.production_date)}</span> },
        { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge s={row.original.status} /> },
        {
            id: "actions",
            header: "",
            cell: ({ row }) => {
                const r = row.original;
                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7">
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem onClick={() => setDetailResult(r)}>
                                <Eye className="h-3.5 w-3.5 mr-2" />Detail
                            </DropdownMenuItem>
                            {r.status === "DRAFT" && (
                                <DropdownMenuItem onClick={() => update(r.id, { status: "CONFIRMED" })}>
                                    <CheckCircle2 className="h-3.5 w-3.5 mr-2" />Konfirmasi
                                </DropdownMenuItem>
                            )}
                            {r.status === "DRAFT" && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem className="text-red-600" onClick={() => remove(r.id)}>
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
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Hasil Produksi</h1>
                    <p className="text-sm text-muted-foreground font-medium">Catat dan pantau realisasi produksi vs rencana.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Catat Hasil
                    </Button>
                </div>
            </div>

            {/* KPI stat row */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {[
                    { label: "Total Hasil", value: results.length, icon: ClipboardList, color: "text-primary", bg: "bg-primary/10" },
                    { label: "Draft", value: results.filter((r) => r.status === "DRAFT").length, icon: Clock, color: "text-zinc-600", bg: "bg-zinc-100" },
                    { label: "Dikonfirmasi", value: results.filter((r) => r.status === "CONFIRMED").length, icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50" },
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
                        <InputGroupInput placeholder="Cari no. hasil, WO, atau produk..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                    <div className="flex gap-2 flex-wrap">
                        <button onClick={() => setStatusFilter("")} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", !statusFilter ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                            Semua
                        </button>
                        {ALL_STATUSES.map((s) => (
                            <button key={s} onClick={() => setStatusFilter(statusFilter === s ? "" : s)} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", statusFilter === s ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                                {RESULT_STATUS_LBL[s]}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>

            <ResultsCreateDialog
                open={createOpen}
                onClose={() => { setCreateOpen(false); setPrefillWo(null); }}
                onSave={handleCreate}
                wos={wos}
                prefillWo={prefillWo}
            />
            <ResultsDetailDialog
                result={detailResult}
                onClose={() => setDetailResult(null)}
                onConfirm={(id) => update(id, { status: "CONFIRMED" })}
                onDelete={(id) => remove(id)}
            />
        </div>
    );
}
