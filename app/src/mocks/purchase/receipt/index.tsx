// MOCK — migrate when BE ships /purchase/receipt
import { useState, useEffect, useMemo } from "react";
import { Plus, Eye, CheckCircle2, Trash2, MoreHorizontal, PackageCheck, Clock, Package } from "lucide-react";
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
    RECEIPT_STATUS_CLS, RECEIPT_STATUS_LBL, fmtDate,
    type Receipt, type ReceiptStatus, type PO,
} from "../_types";
import { ReceiptCreateDialog } from "./receipt-create";
import { ReceiptDetailDialog } from "./receipt-detail";

const ALL_STATUSES: ReceiptStatus[] = ["DRAFT", "CONFIRMED"];

function StatusBadge({ s }: { s: ReceiptStatus }) {
    return (
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border", RECEIPT_STATUS_CLS[s])}>
            {RECEIPT_STATUS_LBL[s]}
        </span>
    );
}

type PrefillPo = { po_id: number; po_ref: string; supplier: string };

export function MockReceiptPage() {
    usePageTitle("Penerimaan Barang");
    const { items: receipts, create, update, remove } = useLocalStore<Receipt>("purchase_receipt", []);
    const { items: pos } = useLocalStore<PO>("purchase_po", []);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<ReceiptStatus | "">("");
    const [createOpen, setCreateOpen] = useState(false);
    const [detailReceipt, setDetailReceipt] = useState<Receipt | null>(null);
    const [prefillPo, setPrefillPo] = useState<PrefillPo | null>(null);

    // Check sessionStorage for PO-originated navigation
    useEffect(() => {
        try {
            const stored = sessionStorage.getItem("mock_create_receipt_from_po");
            if (stored) {
                const data = JSON.parse(stored) as PrefillPo;
                setPrefillPo(data);
                setCreateOpen(true);
                sessionStorage.removeItem("mock_create_receipt_from_po");
            }
        } catch { /* ignore */ }
    }, []);

    const filtered = useMemo(() => {
        let list = receipts;
        if (statusFilter) list = list.filter((r) => r.status === statusFilter);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((r) =>
                r.ref_no.toLowerCase().includes(q) ||
                r.supplier.toLowerCase().includes(q) ||
                (r.po_ref ?? "").toLowerCase().includes(q),
            );
        }
        return list;
    }, [receipts, search, statusFilter]);

    function handleCreate(data: Omit<Receipt, "id" | "status" | "created_at" | "ref_no">) {
        create({ ...data, ref_no: nextRefNo("GR", receipts), status: "DRAFT", created_at: new Date().toISOString() });
        setCreateOpen(false);
        setPrefillPo(null);
    }

    const columns: ColumnDef<Receipt>[] = [
        {
            accessorKey: "ref_no",
            header: "No. Penerimaan",
            cell: ({ row }) => (
                <button className="font-mono text-xs font-bold text-primary hover:underline" onClick={() => setDetailReceipt(row.original)}>
                    {row.original.ref_no}
                </button>
            ),
        },
        {
            accessorKey: "po_ref",
            header: "Ref PO",
            cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.po_ref ?? "-"}</span>,
        },
        { accessorKey: "supplier", header: "Supplier" },
        {
            accessorKey: "received_date",
            header: "Tgl. Terima",
            cell: ({ row }) => <span className="text-sm text-muted-foreground">{fmtDate(row.original.received_date)}</span>,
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
                const rec = row.original;
                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7">
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem onClick={() => setDetailReceipt(rec)}>
                                <Eye className="h-3.5 w-3.5 mr-2" />Detail
                            </DropdownMenuItem>
                            {rec.status === "DRAFT" && (
                                <DropdownMenuItem onClick={() => update(rec.id, { status: "CONFIRMED" })}>
                                    <CheckCircle2 className="h-3.5 w-3.5 mr-2" />Konfirmasi
                                </DropdownMenuItem>
                            )}
                            {rec.status === "DRAFT" && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem className="text-red-600" onClick={() => remove(rec.id)}>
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

    const countByStatus = (s: ReceiptStatus) => receipts.filter((r) => r.status === s).length;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Penerimaan Barang
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">Catat penerimaan barang dari supplier berdasarkan PO.</p>
                </div>
                <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                    <Plus className="h-4 w-4 mr-2" />Catat Penerimaan
                </Button>
            </div>

            {/* KPI stat row */}
            <div className="grid grid-cols-3 gap-4">
                {[
                    { label: "Total Penerimaan", value: receipts.length, icon: Package, color: "text-primary", bg: "bg-primary/10" },
                    { label: "Draft", value: countByStatus("DRAFT"), icon: Clock, color: "text-zinc-600", bg: "bg-zinc-100" },
                    { label: "Dikonfirmasi", value: countByStatus("CONFIRMED"), icon: PackageCheck, color: "text-emerald-600", bg: "bg-emerald-50" },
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
                        <InputGroupInput placeholder="Cari no. penerimaan, supplier, atau PO..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                    <div className="flex gap-2 flex-wrap">
                        <button onClick={() => setStatusFilter("")} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", !statusFilter ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                            Semua
                        </button>
                        {ALL_STATUSES.map((s) => (
                            <button key={s} onClick={() => setStatusFilter(statusFilter === s ? "" : s)} className={cn("px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors", statusFilter === s ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50")}>
                                {RECEIPT_STATUS_LBL[s]}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>

            <ReceiptCreateDialog
                open={createOpen}
                onClose={() => { setCreateOpen(false); setPrefillPo(null); }}
                onSave={handleCreate}
                pos={pos}
                prefillPo={prefillPo}
            />

            <ReceiptDetailDialog
                receipt={detailReceipt}
                onClose={() => setDetailReceipt(null)}
                onConfirm={(id) => update(id, { status: "CONFIRMED" })}
                onDelete={(id) => remove(id)}
            />
        </div>
    );
}
