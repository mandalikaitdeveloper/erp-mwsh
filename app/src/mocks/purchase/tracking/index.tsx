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

type TrackStatus = "ON_TRACK" | "DELAYED" | "ARRIVED" | "CANCELLED";

const STATUS_CLS: Record<TrackStatus, string> = {
    ON_TRACK: "bg-green-100 text-green-700",
    DELAYED: "bg-red-100 text-red-700",
    ARRIVED: "bg-blue-100 text-blue-700",
    CANCELLED: "bg-slate-100 text-slate-500",
};
const STATUS_LBL: Record<TrackStatus, string> = {
    ON_TRACK: "Tepat Waktu",
    DELAYED: "Terlambat",
    ARRIVED: "Tiba",
    CANCELLED: "Dibatalkan",
};

type TrackRow = {
    id: number;
    ref_no: string;
    supplier: string;
    delivery_date: string;
    nilai: number;
    po_status: string;
    track_status: TrackStatus;
    hari_sisa: number | null;
};

function deriveTrackStatus(po: PO): TrackStatus {
    if (po.status === "CANCELLED") return "CANCELLED";
    if (po.status === "RECEIVED") return "ARRIVED";
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(po.delivery_date);
    due.setHours(0, 0, 0, 0);
    if (due < today && (po.status === "CONFIRMED" || po.status === "PARTIAL")) return "DELAYED";
    return "ON_TRACK";
}

function daysRemaining(deliveryDate: string): number | null {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(deliveryDate);
    due.setHours(0, 0, 0, 0);
    return Math.ceil((due.getTime() - today.getTime()) / 86400000);
}

function Badge({ s }: { s: TrackStatus }) {
    return (
        <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide", STATUS_CLS[s])}>
            {STATUS_LBL[s]}
        </span>
    );
}

export function MockTrackingPage() {
    usePageTitle("Tracking Pesanan");
    const [search, setSearch] = useState("");

    const rows: TrackRow[] = useMemo(() => {
        try {
            const pos: PO[] = JSON.parse(localStorage.getItem("mock_store_purchase_po") ?? "[]");
            return pos
                .filter((p) => p.status !== "DRAFT")
                .map((p) => ({
                    id: p.id,
                    ref_no: p.ref_no,
                    supplier: p.supplier,
                    delivery_date: p.delivery_date,
                    nilai: poTotal(p.items),
                    po_status: p.status,
                    track_status: deriveTrackStatus(p),
                    hari_sisa: daysRemaining(p.delivery_date),
                }));
        } catch {
            return [];
        }
    }, []);

    const filtered = rows.filter((r) =>
        !search ||
        r.ref_no.toLowerCase().includes(search.toLowerCase()) ||
        r.supplier.toLowerCase().includes(search.toLowerCase())
    );

    const cols: ColumnDef<TrackRow>[] = [
        { id: "ref_no", header: "NO. PO", cell: ({ row: { original: r } }) => <span className="font-mono text-xs font-bold">{r.ref_no}</span> },
        { id: "supplier", header: "SUPPLIER", cell: ({ row: { original: r } }) => <span className="text-xs">{r.supplier}</span> },
        { id: "delivery_date", header: "TGL PENGIRIMAN", cell: ({ row: { original: r } }) => <span className="text-xs">{fmtDate(r.delivery_date)}</span> },
        {
            id: "hari_sisa",
            header: "HARI",
            cell: ({ row: { original: r } }) => {
                if (r.track_status === "ARRIVED" || r.track_status === "CANCELLED") return <span className="text-xs text-muted-foreground">—</span>;
                const d = r.hari_sisa;
                if (d === null) return null;
                const cls = d < 0 ? "text-red-600 font-bold" : d <= 3 ? "text-amber-600 font-bold" : "text-green-600";
                return <span className={cn("font-mono text-xs", cls)}>{d < 0 ? `${Math.abs(d)} hari lalu` : `${d} hari lagi`}</span>;
            },
        },
        { id: "nilai", header: "NILAI PO", cell: ({ row: { original: r } }) => <span className="font-mono text-xs">{fmtCurrency(r.nilai)}</span> },
        { id: "track", header: "STATUS", cell: ({ row: { original: r } }) => <Badge s={r.track_status} /> },
    ];

    const stats = {
        total: rows.length,
        onTrack: rows.filter((r) => r.track_status === "ON_TRACK").length,
        delayed: rows.filter((r) => r.track_status === "DELAYED").length,
        arrived: rows.filter((r) => r.track_status === "ARRIVED").length,
    };

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-4 gap-3">
                {[
                    { label: "Total PO", value: stats.total, cls: "text-foreground" },
                    { label: "Tepat Waktu", value: stats.onTrack, cls: "text-green-600" },
                    { label: "Terlambat", value: stats.delayed, cls: "text-red-600" },
                    { label: "Tiba", value: stats.arrived, cls: "text-blue-600" },
                ].map((s) => (
                    <Card key={s.label} className="rounded-md border border-border">
                        <CardContent className="px-4 py-3">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">{s.label}</p>
                            <p className={cn("text-2xl font-extrabold", s.cls)}>{s.value}</p>
                        </CardContent>
                    </Card>
                ))}
            </div>
            <Card className="rounded-md border border-border">
                <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-3">
                    <div>
                        <h2 className="text-sm font-extrabold uppercase">Tracking Pesanan</h2>
                        <p className="text-xs text-muted-foreground">{filtered.length} PO aktif</p>
                    </div>
                    <InputGroup className="h-7 w-48">
                        <InputGroupAddon><Search className="h-3.5 w-3.5 text-muted-foreground" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari no. atau supplier..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-7 text-xs" />
                    </InputGroup>
                </CardHeader>
                <CardContent className="px-4 pb-4 pt-0">
                    <DataTable<TrackRow, unknown>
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
