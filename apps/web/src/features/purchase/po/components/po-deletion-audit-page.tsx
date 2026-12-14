import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { QueryPurchaseOrderDeletionAuditDTO, ResponsePurchaseOrderDeletionAuditDTO } from "@erp/shared/purchase/po/po-deletion-audit.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { History, LockKeyhole, Search, RotateCcw, RefreshCw, Eye, ArchiveX, CircleAlert } from "lucide-react";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { deletionAuditQueries } from "../po-deletion-audit.queries";

const columns: ColumnDef<ResponsePurchaseOrderDeletionAuditDTO>[] = [
    { id: "po", header: "Draf PO", cell: ({ row }) => <div className="flex flex-col gap-1">
        <Link className="font-mono text-sm font-bold tabular-nums text-info hover:underline" to="/purchase/po/deleted-drafts/$id" params={{ id: row.original.id }}>{row.original.po_number ?? row.original.po_slug}</Link>
        <span className="text-[9px] text-muted-foreground">Versi {row.original.po_version} sebelum dihapus</span>
    </div> },
    { id: "supplier", header: "Supplier / Kategori", cell: ({ row }) => <div className="flex flex-col items-start gap-1.5">
        <span className="text-sm font-bold text-foreground">{row.original.supplier_name ?? "Tidak tercatat"}</span>
        <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground">{row.original.category ?? "Audit lama"}</span>
    </div> },
    { id: "actor", header: "Dihapus oleh", cell: ({ row }) => <span className="text-sm font-bold text-foreground">{row.original.actor_email}</span> },
    { id: "date", header: "Waktu hapus", cell: ({ row }) => <div className="flex flex-col gap-1">
        <span className="font-mono text-sm font-bold tabular-nums text-foreground">{row.original.created_at.toLocaleDateString("id-ID")}</span>
        <span className="font-mono text-[9px] tabular-nums text-muted-foreground">{row.original.created_at.toLocaleTimeString("id-ID")}</span>
    </div> },
    { id: "reason", header: "Catatan penghapusan", cell: ({ row }) => <span className="whitespace-pre-wrap break-words text-sm text-foreground">{row.original.reason ?? "Tidak diisi"}</span> },
    { id: "actions", header: "Detail", cell: ({ row }) => <Button asChild variant="outline" size="icon" className="size-8 rounded-md border-info/25 text-info hover:bg-info/10">
        <Link to="/purchase/po/deleted-drafts/$id" params={{ id: row.original.id }} aria-label={`Lihat riwayat ${row.original.po_number ?? row.original.po_slug}`}><Eye className="size-4" /></Link>
    </Button> },
];

export function PurchaseOrderDeletionAuditPage({ search }: { search: QueryPurchaseOrderDeletionAuditDTO }) {
    usePageTitle("Draft Logs");
    const query = useQuery(deletionAuditQueries.list(search));
    const navigate = useNavigate({ from: "/purchase/po/deleted-drafts/" });
    const [input, setInput] = useState(search.search ?? "");
    const patch = (next: Partial<QueryPurchaseOrderDeletionAuditDTO>) => { void navigate({ search: previous => ({ ...previous, ...next }) }); };
    return <div className="flex w-full flex-col gap-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3">
                <div className="rounded-md bg-primary/10 p-2.5 text-primary"><History className="size-5" aria-hidden="true" /></div>
                <div><h1 className="text-2xl font-bold tracking-tight text-foreground">Draf Terhapus</h1><p className="mt-1 text-sm text-muted-foreground">Jejak penghapusan draft dan isi dokumen sebelum dihapus.</p></div>
            </div>
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-info/25 bg-info/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-info"><LockKeyhole className="size-3" aria-hidden="true" />Hanya baca</span>
        </div>
        <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex flex-col gap-1.5"><label htmlFor="deleted-po-search" className="text-[10px] font-extrabold uppercase text-muted-foreground">Identitas draft PO</label>
                    <div className="relative"><Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" aria-hidden="true" />
                        <Input id="deleted-po-search" placeholder="Cari nomor atau identitas draft…" value={input} maxLength={100} onChange={event => setInput(event.target.value)} className="h-9 bg-card pl-9 text-xs sm:w-72" />
                    </div>
                </div>
                <Button className="h-9 text-xs" onClick={() => patch({ search: input.trim() || undefined, page: 1 })}><Search className="size-4" />Cari</Button>
                {(search.search || search.category || input) && <Button variant="outline" className="h-9 text-xs" onClick={() => { setInput(""); patch({ search: undefined, category: undefined, page: 1 }); }}><RotateCcw className="size-4" />Reset</Button>}
            </div>
            <Button variant="outline" className="h-9 bg-card text-xs md:self-end" disabled={query.isFetching} onClick={() => { void query.refetch(); }}><RefreshCw className={`size-4 ${query.isFetching ? "animate-spin" : ""}`} />Muat ulang</Button>
        </div>
        <Card className="gap-0 py-0 shadow-none">
            <CardHeader className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                <div><h2 className="text-sm font-bold text-foreground">Riwayat penghapusan</h2><p className="mt-1 text-[11px] text-muted-foreground">Riwayat bersifat permanen dan tidak dapat dipulihkan dari halaman ini.</p></div>
                {query.data && !query.isError && <span className="w-fit rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground" aria-live="polite">{query.data.total.toLocaleString("id-ID")} catatan</span>}
            </CardHeader>
            <CardContent className="p-4 [&_thead_th]:text-[9px]">
                {query.isError ? <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive"><CircleAlert className="size-5 shrink-0" /><div><p className="text-sm font-bold">Riwayat gagal dimuat</p><p className="mt-1 text-sm">Gunakan tombol Muat ulang untuk mencoba kembali.</p></div></div> : query.isPending ? <TableSkeleton /> :
                    <><DataTable tableId="po-deleted-drafts" columns={columns} data={query.data.items} total={query.data.total} page={search.page} pageSize={search.take}
                        onPageChange={page => patch({ page })} onPageSizeChange={take => patch({ take, page: 1 })} />
                        {query.data.total === 0 && <div className="mt-3 flex items-start gap-3 rounded-md border border-border bg-muted/50 p-4"><ArchiveX className="size-5 shrink-0 text-muted-foreground" /><p className="text-sm text-muted-foreground">{search.search || search.category ? "Tidak ada catatan yang cocok. Ubah pencarian atau reset filter." : "Draft yang dihapus akan tercatat di sini sesuai akses kategori Anda."}</p></div>}
                    </>}
            </CardContent>
        </Card>
    </div>;
}

type Snapshot = Exclude<ResponsePurchaseOrderDeletionAuditDTO["snapshot"], undefined>;
const labels: Record<string, string> = { po: "Dokumen PO", items: "Bahan baku", charges: "Biaya tambahan", payment_terms: "Termin pembayaran", changes: "Riwayat perubahan", approvals: "Riwayat approval", category: "Kategori", supplier_name: "Supplier", rm_name_snapshot: "Nama bahan", rm_code_snapshot: "Kode bahan", rm_uom_snapshot: "Satuan", ordered_qty: "Jumlah pesanan", unit_price: "Harga satuan", notes: "Catatan", allocations: "Alokasi" };

function SnapshotValue({ value }: { value: Snapshot }) {
    if (value === null || typeof value !== "object") return <span className="whitespace-pre-wrap break-words text-sm">{value === null ? "—" : String(value)}</span>;
    if (Array.isArray(value)) return value.length ? <div className="flex flex-col gap-3">{value.map((entry, index) => <div key={index} className="rounded-md border border-border p-3"><SnapshotValue value={entry} /></div>)}</div> : <span className="text-sm text-muted-foreground">Tidak ada data</span>;
    return <dl className="grid gap-2">{Object.entries(value).map(([key, entry]) => <div key={key} className="grid gap-1 border-b border-border py-2 md:grid-cols-[12rem_1fr]"><dt className="break-words text-xs font-bold text-muted-foreground">{labels[key] ?? key.replaceAll("_", " ")}</dt><dd className="min-w-0"><SnapshotValue value={entry} /></dd></div>)}</dl>;
}

export function PurchaseOrderDeletionAuditDetail({ id }: { id: string }) {
    usePageTitle("Detail Draft Terhapus");
    const query = useQuery(deletionAuditQueries.detail(id));
    if (query.isPending) return <TableSkeleton />;
    if (query.isError) return <p role="alert" className="text-destructive">Riwayat tidak tersedia atau Anda tidak memiliki akses.</p>;
    const audit = query.data;
    return <div className="flex w-full flex-col gap-5">
        <Link to="/purchase/po/deleted-drafts" search={{ page: 1, take: 20 }} className="text-sm text-info hover:underline">← Kembali ke riwayat</Link>
        <div><h1 className="break-words text-2xl font-bold tracking-tight">{audit.po_number ?? audit.po_slug}</h1><p className="text-sm text-muted-foreground">Snapshot draft versi {audit.po_version} sebelum dihapus — hanya baca.</p></div>
        <div className="rounded-md border border-border bg-card p-4 text-sm"><p>Dihapus oleh: {audit.actor_email}</p><p>Waktu: {audit.created_at.toLocaleString("id-ID")}</p><p className="whitespace-pre-wrap">Catatan: {audit.reason ?? "Tidak diisi"}</p>{audit.category === null && <p className="mt-2 text-warning">Audit lama tanpa kategori tersimpan; hanya tersedia untuk akun sistem.</p>}</div>
        <section aria-label="Isi draft sebelum dihapus" className="rounded-md border border-border bg-card p-4"><h2 className="mb-3 font-bold">Isi draft sebelum dihapus</h2><SnapshotValue value={audit.snapshot ?? null} /></section>
    </div>;
}
