import { useState, useMemo } from "react";
import { Search } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { cn } from "@/lib/utils";
import type { PO } from "@/mocks/purchase/_types";
import { fmtDate, fmtCurrency, poTotal } from "@/mocks/purchase/_types";
import type { ColumnDef } from "@tanstack/react-table";

type OutstandingRow = {
    id: number;
    ref_no: string;
    supplier: string;
    delivery_date: string;
    nilai_total: number;
    nilai_diterima: number;
    nilai_sisa: number;
    hari_telat: number;
    status: "CONFIRMED" | "PARTIAL";
};

function hariTelat(deliveryDate: string): number {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(deliveryDate);
    due.setHours(0, 0, 0, 0);
    return Math.max(0, Math.ceil((today.getTime() - due.getTime()) / 86400000));
}

function nilaiDiterima(po: PO): number {
    return po.items.reduce((s, i) => s + i.received_qty * i.unit_price, 0);
}

export function MockOutstandingPage() {
    usePageTitle("Open PO");
    const [search, setSearch] = useState("");

    const rows: OutstandingRow[] = useMemo(() => {
        try {
            const pos: PO[] = JSON.parse(localStorage.getItem("mock_store_purchase_po") ?? "[]");
            return pos
                .filter((p) => p.status === "CONFIRMED" || p.status === "PARTIAL")
                .map((p) => {
                    const total = poTotal(p.items);
                    const diterima = nilaiDiterima(p);
                    return {
                        id: p.id,
                        ref_no: p.ref_no,
                        supplier: p.supplier,
                        delivery_date: p.delivery_date,
                        nilai_total: total,
                        nilai_diterima: diterima,
                        nilai_sisa: total - diterima,
                        hari_telat: hariTelat(p.delivery_date),
                        status: p.status as "CONFIRMED" | "PARTIAL",
                    };
                });
        } catch {
            return [];
        }
    }, []);

    const filtered = rows.filter((r) =>
        !search ||
        r.ref_no.toLowerCase().includes(search.toLowerCase()) ||
        r.supplier.toLowerCase().includes(search.toLowerCase())
    );

    const totalSisa = filtered.reduce((s, r) => s + r.nilai_sisa, 0);

    const cols: ColumnDef<OutstandingRow>[] = [
        { id: "ref_no", header: "NO. PO", cell: ({ row: { original: r } }) => <span className="font-mono text-xs font-bold">{r.ref_no}</span> },
        { id: "supplier", header: "SUPPLIER", cell: ({ row: { original: r } }) => <span className="text-xs">{r.supplier}</span> },
        { id: "delivery_date", header: "TGL JATUH TEMPO", cell: ({ row: { original: r } }) => <span className="text-xs">{fmtDate(r.delivery_date)}</span> },
        {
            id: "hari_telat",
            header: "HARI TERLAMBAT",
            cell: ({ row: { original: r } }) => (
                r.hari_telat === 0
                    ? <span className="text-xs text-muted-foreground">—</span>
                    : <span className="font-mono text-xs font-bold text-red-600">{r.hari_telat} hari</span>
            ),
        },
        { id: "nilai_total", header: "NILAI PO", cell: ({ row: { original: r } }) => <span className="font-mono text-xs">{fmtCurrency(r.nilai_total)}</span> },
        { id: "nilai_diterima", header: "DITERIMA", cell: ({ row: { original: r } }) => <span className="font-mono text-xs text-green-700">{fmtCurrency(r.nilai_diterima)}</span> },
        { id: "nilai_sisa", header: "SISA", cell: ({ row: { original: r } }) => <span className="font-mono text-xs font-bold text-amber-700">{fmtCurrency(r.nilai_sisa)}</span> },
        {
            id: "status",
            header: "STATUS",
            cell: ({ row: { original: r } }) => (
                <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide",
                    r.status === "PARTIAL" ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"
                )}>
                    {r.status === "PARTIAL" ? "Sebagian" : "Belum Diterima"}
                </span>
            ),
        },
    ];

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
                <Card className="rounded-md border border-border">
                    <CardContent className="px-4 py-3">
                        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Total Open PO</p>
                        <p className="text-2xl font-extrabold text-foreground">{rows.length}</p>
                    </CardContent>
                </Card>
                <Card className="rounded-md border border-border">
                    <CardContent className="px-4 py-3">
                        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">PO Terlambat</p>
                        <p className="text-2xl font-extrabold text-red-600">{rows.filter((r) => r.hari_telat > 0).length}</p>
                    </CardContent>
                </Card>
                <Card className="rounded-md border border-border">
                    <CardContent className="px-4 py-3">
                        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Total Nilai Sisa</p>
                        <p className="text-xl font-extrabold text-amber-600 truncate">{fmtCurrency(totalSisa)}</p>
                    </CardContent>
                </Card>
            </div>
            <Card className="rounded-md border border-border">
                <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-3">
                    <div>
                        <h2 className="text-sm font-extrabold uppercase">Open PO</h2>
                        <p className="text-xs text-muted-foreground">{filtered.length} PO belum selesai</p>
                    </div>
                    <InputGroup className="h-7 w-48">
                        <InputGroupAddon><Search className="h-3.5 w-3.5 text-muted-foreground" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari no. atau supplier..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-7 text-xs" />
                    </InputGroup>
                </CardHeader>
                <CardContent className="px-4 pb-4 pt-0">
                    <DataTable<OutstandingRow, unknown>
                        columns={cols}
                        data={filtered}
                        page={1}
                        pageSize={filtered.length || 1}
                        total={filtered.length}
                        onPageChange={() => {}}
                        onPageSizeChange={() => {}}
                    />
                </CardContent>
            </Card>
        </div>
    );
}
