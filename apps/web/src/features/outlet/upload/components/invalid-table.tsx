import { useEffect, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Loader2 } from "lucide-react";
import { DataTable } from "@/components/ui/table/data";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import type { OutletUploadKindDTO, ResponseOutletUploadInvalidDTO } from "@erp/shared/outlet/upload/upload.schema";
import { useOutletUploadPreview } from "../use.upload";

const columns: ColumnDef<ResponseOutletUploadInvalidDTO>[] = [
    { accessorKey: "row_number", header: "Baris JSON", cell: ({ row }) => <span className="font-bold tabular-nums">{row.original.row_number}</span>, enableHiding: false },
    { accessorKey: "outlet_code", header: "Kode outlet", cell: ({ row }) => <span className="break-all">{row.original.outlet_code ?? "—"}</span> },
    { accessorKey: "product_code", header: "Kode produk", cell: ({ row }) => <span className="break-all">{row.original.product_code ?? "—"}</span> },
    { accessorKey: "date", header: "Tanggal", cell: ({ row }) => row.original.date ?? "—" },
    { accessorKey: "reasons", header: "Alasan", cell: ({ row }) => <ul className="min-w-56 space-y-1 whitespace-normal text-destructive">{row.original.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>, enableHiding: false },
];

export function InvalidTable({ kind, uploadId, count, busy, onSessionInvalid }: {
    kind: OutletUploadKindDTO; uploadId: string; count: number; busy: boolean; onSessionInvalid: () => void;
}) {
    const [query, setQuery] = useState({ page: 1, take: 25 });
    const report = useOutletUploadPreview(kind, count > 0 ? uploadId : undefined, query);
    useEffect(() => {
        if (report.error instanceof ApiClientError && (report.error.status === 404 || report.error.status === 409)) onSessionInvalid();
    }, [report.error, onSessionInvalid]);
    if (!count) return <p role="status" className="rounded-md border border-success/25 bg-success/10 p-4 text-sm text-foreground">Semua baris lolos validasi.</p>;
    const error = report.error instanceof Error ? report.error.message : "Detail baris invalid gagal dimuat.";
    return <Card className="shadow-none"><CardContent className="space-y-3 p-4 md:p-6">
        <h2 className="text-base font-bold text-foreground">Baris invalid <span className="text-sm font-normal text-muted-foreground">({count.toLocaleString("id-ID")})</span></h2>
        <p className="text-xs text-muted-foreground">Nomor baris mengikuti urutan item dalam array JSON, dimulai dari 1.</p>
        {report.isLoading ? <p role="status" className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Memuat alasan invalid…</p> : report.isError ?
            <div role="alert" className="space-y-3 rounded-md border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive"><p>{error}</p><Button type="button" variant="outline" disabled={busy || report.isFetching} onClick={() => void report.refetch()}>Coba lagi</Button></div> :
            <fieldset disabled={busy} className="min-w-0 [&_td]:border [&_td]:border-border [&_th]:border [&_th]:border-border">
                <legend className="sr-only">Detail baris invalid</legend>
                <DataTable tableId="outlet-upload-invalid-table" columns={columns} data={report.data?.invalid.items ?? []} page={query.page} pageSize={query.take}
                    total={report.data?.invalid.total ?? count} enableReorder={false} pageLength={[25, 50, 100]}
                    getRowId={(row) => String(row.row_number)}
                    onPageChange={(page) => { if (!busy) setQuery((prev) => ({ ...prev, page })); }}
                    onPageSizeChange={(take) => { if (!busy) setQuery({ page: 1, take }); }} />
            </fieldset>}
    </CardContent></Card>;
}
