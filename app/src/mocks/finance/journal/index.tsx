// MOCK — migrate when BE ships /finance/journal
import { useState, useMemo } from "react";
import { Plus, Download, Eye, BookCheck, RotateCcw, Trash2, MoreHorizontal, FileText, CheckCircle2, Scale, CircleDollarSign } from "lucide-react";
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
import { JOURNAL_STATUS_CLS, JOURNAL_STATUS_LBL, fmtDate, fmtCurrency, journalTotalDebit, journalTotalKredit, type Journal, type JournalStatus } from "../_types";
import { FinanceKpiRow, type FinanceKpi } from "../_components";
import { JournalFormDialog } from "./journal-form";
import { JournalDetailDialog } from "./journal-detail";

const ALL_STATUSES: JournalStatus[] = ["DRAFT", "POSTED", "REVERSED"];

function StatusBadge({ s }: { s: JournalStatus }) {
    return <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide border", JOURNAL_STATUS_CLS[s])}>{JOURNAL_STATUS_LBL[s]}</span>;
}

export function MockJournalPage() {
    usePageTitle("Jurnal");
    const { items: journals, create, update, remove } = useLocalStore<Journal>("finance_journal", []);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<JournalStatus | "">("");
    const [createOpen, setCreateOpen] = useState(false);
    const [detailJrn, setDetailJrn] = useState<Journal | null>(null);

    const filtered = useMemo(() => {
        let list = journals;
        if (statusFilter) list = list.filter((j) => j.status === statusFilter);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((j) => j.ref_no.toLowerCase().includes(q) || j.keterangan.toLowerCase().includes(q));
        }
        return list;
    }, [journals, search, statusFilter]);

    const kpis = useMemo<FinanceKpi[]>(() => {
        const posted = journals.filter((j) => j.status === "POSTED");
        const draft = journals.filter((j) => j.status === "DRAFT").length;
        const totalDebitPosted = posted.reduce((s, j) => s + journalTotalDebit(j.lines), 0);
        return [
            { label: "Total Jurnal", value: journals.length, icon: FileText, color: "text-primary", bg: "bg-primary/10" },
            { label: "Posted", value: posted.length, icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50" },
            { label: "Draft", value: draft, icon: Scale, color: "text-amber-600", bg: "bg-amber-50" },
            { label: "Total Debit", value: fmtCurrency(totalDebitPosted), icon: CircleDollarSign, color: "text-primary", bg: "bg-primary/10" },
        ];
    }, [journals]);

    function handleCreate(data: Omit<Journal, "id" | "status" | "created_at" | "ref_no">) {
        create({ ...data, ref_no: nextRefNo("JRN", journals), status: "DRAFT", created_at: new Date().toISOString() });
        setCreateOpen(false);
    }

    const columns: ColumnDef<Journal>[] = [
        {
            accessorKey: "ref_no",
            header: "No. Jurnal",
            cell: ({ row }) => <button className="font-mono text-xs font-bold text-primary hover:underline" onClick={() => setDetailJrn(row.original)}>{row.original.ref_no}</button>,
        },
        { accessorKey: "tanggal", header: "Tanggal", cell: ({ row }) => <span className="text-sm text-muted-foreground">{fmtDate(row.original.tanggal)}</span> },
        { accessorKey: "keterangan", header: "Keterangan", cell: ({ row }) => <span className="text-sm line-clamp-1">{row.original.keterangan}</span> },
        { id: "debit", header: "Debit", cell: ({ row }) => <span className="font-mono text-sm text-emerald-700">{fmtCurrency(journalTotalDebit(row.original.lines))}</span> },
        { id: "kredit", header: "Kredit", cell: ({ row }) => <span className="font-mono text-sm text-red-600">{fmtCurrency(journalTotalKredit(row.original.lines))}</span> },
        { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge s={row.original.status} /> },
        {
            id: "actions",
            header: "",
            cell: ({ row }) => {
                const j = row.original;
                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem onClick={() => setDetailJrn(j)}><Eye className="h-3.5 w-3.5 mr-2" />Detail</DropdownMenuItem>
                            {j.status === "DRAFT" && <DropdownMenuItem onClick={() => update(j.id, { status: "POSTED" })}><BookCheck className="h-3.5 w-3.5 mr-2" />Posting</DropdownMenuItem>}
                            {j.status === "POSTED" && <DropdownMenuItem className="text-red-600" onClick={() => update(j.id, { status: "REVERSED" })}><RotateCcw className="h-3.5 w-3.5 mr-2" />Balik Jurnal</DropdownMenuItem>}
                            {j.status === "DRAFT" && <><DropdownMenuSeparator /><DropdownMenuItem className="text-red-600" onClick={() => remove(j.id)}><Trash2 className="h-3.5 w-3.5 mr-2" />Hapus</DropdownMenuItem></>}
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
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Jurnal</h1>
                    <p className="text-sm text-muted-foreground font-medium">Kelola entri jurnal akuntansi perusahaan.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Input Jurnal
                    </Button>
                </div>
            </div>
            <FinanceKpiRow items={kpis} />
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 flex flex-col sm:flex-row sm:items-center gap-3">
                    <InputGroup className="w-full sm:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari no. jurnal atau keterangan..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                    <div className="flex gap-2 flex-wrap">
                        <button onClick={() => setStatusFilter("")} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", !statusFilter ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>Semua</button>
                        {ALL_STATUSES.map((s) => (
                            <button key={s} onClick={() => setStatusFilter(statusFilter === s ? "" : s)} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", statusFilter === s ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                                {JOURNAL_STATUS_LBL[s]}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>
            <JournalFormDialog open={createOpen} onClose={() => setCreateOpen(false)} onSave={handleCreate} />
            <JournalDetailDialog
                journal={detailJrn}
                onClose={() => setDetailJrn(null)}
                onPost={(id) => update(id, { status: "POSTED" })}
                onReverse={(id) => update(id, { status: "REVERSED" })}
                onDelete={(id) => { remove(id); setDetailJrn(null); }}
            />
        </div>
    );
}
