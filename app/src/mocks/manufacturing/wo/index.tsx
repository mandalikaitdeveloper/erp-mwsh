// MOCK — migrate when BE ships /manufacturing/wo
import { useState, useMemo } from "react";
import { Plus, Download, Eye, PlayCircle, CheckCircle2, XCircle, Trash2, MoreHorizontal, Factory, Clock, Loader2 } from "lucide-react";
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
import { WO_STATUS_CLS, WO_STATUS_LBL, fmtDate, fmtQty, type WO, type WOStatus } from "../_types";
import { WOCreateDialog } from "./wo-create";
import { WODetailDialog } from "./wo-detail";

const ALL_STATUSES: WOStatus[] = ["DRAFT", "RELEASED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];

function StatusBadge({ s }: { s: WOStatus }) {
    return (
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border", WO_STATUS_CLS[s])}>
            {WO_STATUS_LBL[s]}
        </span>
    );
}

export function MockWOPage() {
    usePageTitle("Perintah Produksi");
    const { items: wos, create, update, remove } = useLocalStore<WO>("manufacturing_wo", []);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<WOStatus | "">("");
    const [createOpen, setCreateOpen] = useState(false);
    const [detailWo, setDetailWo] = useState<WO | null>(null);

    const filtered = useMemo(() => {
        let list = wos;
        if (statusFilter) list = list.filter((w) => w.status === statusFilter);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((w) => w.ref_no.toLowerCase().includes(q) || w.fg_name.toLowerCase().includes(q) || w.fg_code.toLowerCase().includes(q));
        }
        return list;
    }, [wos, search, statusFilter]);

    function handleCreate(data: Omit<WO, "id" | "status" | "created_at" | "ref_no">) {
        create({ ...data, ref_no: nextRefNo("WO", wos), status: "DRAFT", created_at: new Date().toISOString() });
        setCreateOpen(false);
    }

    const columns: ColumnDef<WO>[] = [
        {
            accessorKey: "ref_no",
            header: "No. WO",
            cell: ({ row }) => (
                <button className="font-mono text-xs font-bold text-primary hover:underline" onClick={() => setDetailWo(row.original)}>
                    {row.original.ref_no}
                </button>
            ),
        },
        { accessorKey: "fg_code", header: "Kode", cell: ({ row }) => <span className="font-mono text-xs">{row.original.fg_code}</span> },
        { accessorKey: "fg_name", header: "Produk" },
        { accessorKey: "qty_order", header: "Qty Order", cell: ({ row }) => <span className="font-mono text-sm">{fmtQty(row.original.qty_order)}</span> },
        { accessorKey: "start_date", header: "Mulai", cell: ({ row }) => <span className="text-sm text-muted-foreground">{fmtDate(row.original.start_date)}</span> },
        { accessorKey: "due_date", header: "Batas", cell: ({ row }) => <span className="text-sm text-muted-foreground">{fmtDate(row.original.due_date)}</span> },
        { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge s={row.original.status} /> },
        {
            id: "actions",
            header: "",
            cell: ({ row }) => {
                const wo = row.original;
                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7">
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem onClick={() => setDetailWo(wo)}>
                                <Eye className="h-3.5 w-3.5 mr-2" />Detail
                            </DropdownMenuItem>
                            {wo.status === "DRAFT" && (
                                <DropdownMenuItem onClick={() => update(wo.id, { status: "RELEASED" })}>
                                    <PlayCircle className="h-3.5 w-3.5 mr-2" />Rilis WO
                                </DropdownMenuItem>
                            )}
                            {(wo.status === "RELEASED" || wo.status === "IN_PROGRESS") && (
                                <DropdownMenuItem onClick={() => update(wo.id, { status: "COMPLETED" })}>
                                    <CheckCircle2 className="h-3.5 w-3.5 mr-2" />Selesaikan
                                </DropdownMenuItem>
                            )}
                            {(wo.status === "DRAFT" || wo.status === "RELEASED") && (
                                <DropdownMenuItem className="text-orange-600" onClick={() => update(wo.id, { status: "CANCELLED" })}>
                                    <XCircle className="h-3.5 w-3.5 mr-2" />Batalkan
                                </DropdownMenuItem>
                            )}
                            {wo.status === "DRAFT" && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem className="text-red-600" onClick={() => remove(wo.id)}>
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
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Perintah Produksi</h1>
                    <p className="text-sm text-muted-foreground font-medium">Kelola work order produksi berdasarkan jadwal.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Buat WO
                    </Button>
                </div>
            </div>

            {/* KPI stat row */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                {[
                    { label: "Total WO", value: wos.length, icon: Factory, color: "text-primary", bg: "bg-primary/10" },
                    { label: "Draft", value: wos.filter((w) => w.status === "DRAFT").length, icon: Clock, color: "text-zinc-600", bg: "bg-zinc-100" },
                    { label: "Dirilis", value: wos.filter((w) => w.status === "RELEASED").length, icon: PlayCircle, color: "text-blue-600", bg: "bg-blue-50" },
                    { label: "Berjalan", value: wos.filter((w) => w.status === "IN_PROGRESS").length, icon: Loader2, color: "text-amber-600", bg: "bg-amber-50" },
                    { label: "Selesai", value: wos.filter((w) => w.status === "COMPLETED").length, icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50" },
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
                        <InputGroupInput placeholder="Cari no. WO atau produk..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                    <div className="flex gap-2 flex-wrap">
                        <button onClick={() => setStatusFilter("")} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", !statusFilter ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                            Semua
                        </button>
                        {ALL_STATUSES.map((s) => (
                            <button key={s} onClick={() => setStatusFilter(statusFilter === s ? "" : s)} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", statusFilter === s ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                                {WO_STATUS_LBL[s]}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>

            <WOCreateDialog open={createOpen} onClose={() => setCreateOpen(false)} onSave={handleCreate} />
            <WODetailDialog
                wo={detailWo}
                onClose={() => setDetailWo(null)}
                onRelease={(id) => update(id, { status: "RELEASED" })}
                onComplete={(id) => update(id, { status: "COMPLETED" })}
                onCancel={(id) => update(id, { status: "CANCELLED" })}
                onDelete={(id) => remove(id)}
            />
        </div>
    );
}
