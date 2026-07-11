import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Search, Plus, Download } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";

export const Route = createFileRoute("/(application)/manufacturing-v2/schedule/")({
    component: SchedulePage,
});

type Status = "DRAFT" | "PLANNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
type Row = { id: number; no: string; produk: string; qty_plan: number; mulai: string; selesai: string; status: Status };

const S_CLS: Record<Status, string> = {
    DRAFT: "bg-zinc-100 text-zinc-700", PLANNED: "bg-blue-100 text-blue-700",
    IN_PROGRESS: "bg-amber-100 text-amber-800", COMPLETED: "bg-green-100 text-green-700", CANCELLED: "bg-slate-100 text-slate-500",
};
const S_LBL: Record<Status, string> = { DRAFT: "Draft", PLANNED: "Dijadwalkan", IN_PROGRESS: "Berjalan", COMPLETED: "Selesai", CANCELLED: "Dibatalkan" };
const Badge = ({ s }: { s: Status }) => <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide", S_CLS[s])}>{S_LBL[s]}</span>;

const COLS: ColumnDef<Row>[] = [
    { accessorKey: "no", header: "No. Jadwal", cell: ({ row }) => <span className="font-mono text-xs font-bold">{row.original.no}</span> },
    { accessorKey: "produk", header: "Produk" },
    { accessorKey: "qty_plan", header: "Qty Plan", cell: ({ row }) => <span className="font-mono">{row.original.qty_plan}</span> },
    { accessorKey: "mulai", header: "Mulai" },
    { accessorKey: "selesai", header: "Selesai" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <Badge s={row.original.status} /> },
];

function SchedulePage() {
    usePageTitle("Jadwal Produksi");
    const [search, setSearch] = useState("");
    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Jadwal Produksi</h1>
                    <p className="text-sm text-muted-foreground font-medium">Rencanakan dan pantau jadwal produksi.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" disabled><Plus className="h-4 w-4 mr-2" />Buat Jadwal</Button>
                </div>
            </div>
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <InputGroup className="w-full md:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari no. atau produk..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                    </InputGroup>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={COLS} data={[]} page={1} pageSize={25} total={0} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>
        </div>
    );
}
