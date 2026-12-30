import { useSyncExternalStore, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowLeft, Eye, LockKeyhole, RefreshCw, Search } from "lucide-react";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { QueryPurchaseOrderDeletionAuditSchema, type QueryPurchaseOrderDeletionAuditDTO, type ResponsePurchaseOrderDeletionAuditDTO } from "@erp/shared/purchase/po/po-deletion-audit.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { parseListSearch } from "@/lib/list-search";
import { formatNumber } from "@/lib/utils";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "../po.labels";
import { poPermission } from "../po-permissions";
import { AuditSnapshot } from "./po-deletion-audit-snapshot";
import { deletionAuditQueries } from "../po-deletion-audit.queries";

type Audit = ResponsePurchaseOrderDeletionAuditDTO;

const day = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
const time = new Intl.DateTimeFormat("id-ID", { timeStyle: "medium", timeZone: "Asia/Jakarta" });

function DeletedAt({ date }: { date: Date }) {
    return (
        <time dateTime={date.toISOString()} className="flex flex-wrap gap-x-1 tabular-nums lg:flex-col">
            <span>{day.format(date)}</span>
            <span className="text-muted-foreground">{time.format(date)} WIB</span>
        </time>
    );
}

function ReadOnly() {
    return <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted px-2 py-1 text-[11px] font-medium text-muted-foreground"><LockKeyhole className="size-3" aria-hidden="true" />Hanya baca</span>;
}

function AuditCategory({ category }: { category: Audit["category"] }) {
    return <span className="inline-flex w-fit rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{category ? PURCHASE_ORDER_CATEGORY_LABELS[category] : "Audit lama"}</span>;
}

function DetailLink({ audit, action = false }: { audit: Audit; action?: boolean }) {
    const label = audit.po_number ?? audit.po_slug;
    if (action) {
        return (
            <Button asChild variant="outline" size="sm" className="h-11 border-primary/50 text-xs text-primary max-sm:w-full lg:h-9">
                <Link to="/purchase/po/deleted-drafts/$id" params={{ id: audit.id }} search aria-label={`Lihat Detail ${label}`}>
                    <Eye aria-hidden="true" />Lihat Detail
                </Link>
            </Button>
        );
    }
    return (
        <div className="flex min-w-0 flex-col gap-0.5">
            <Link to="/purchase/po/deleted-drafts/$id" params={{ id: audit.id }} search className="text-[13px] font-bold text-primary hover:underline">
                {label}
            </Link>
            <span className="text-[11px] text-muted-foreground">{audit.po_number && audit.po_number !== audit.po_slug && `${audit.po_slug} · `}Versi {audit.po_version}</span>
        </div>
    );
}

const columns: ColumnDef<Audit>[] = [
    { id: "po", header: "Draf PO", enableHiding: false, enablePinning: false, cell: ({ row }) => (
        <div className="w-36 whitespace-normal [overflow-wrap:anywhere]"><DetailLink audit={row.original} /></div>
    ) },
    { id: "supplier", header: "Supplier / Kategori", cell: ({ row }) => (
        <div className="flex max-w-60 flex-col gap-1 whitespace-normal [overflow-wrap:anywhere]">
            <span className="font-semibold">{row.original.supplier_name ?? "Tidak tercatat"}</span>
            <AuditCategory category={row.original.category} />
        </div>
    ) },
    { id: "actor", header: "Dihapus oleh", cell: ({ row }) => <span className="block max-w-64 whitespace-normal [overflow-wrap:anywhere]">{row.original.actor_email}</span> },
    { id: "date", header: "Waktu hapus", cell: ({ row }) => <DeletedAt date={row.original.created_at} /> },
    { id: "reason", header: "Catatan penghapusan", cell: ({ row }) => <span className="block max-w-96 whitespace-pre-wrap [overflow-wrap:anywhere]">{row.original.reason ?? "Tidak diisi"}</span> },
    {
        id: "actions", header: "Aksi", enableHiding: false, enablePinning: false,
        meta: { getCellClassName: () => "text-center", headerClassName: "[&>div>div]:justify-center" },
        cell: ({ row }) => <DetailLink audit={row.original} action />,
    },
];

function AuditCard({ audit }: { audit: Audit }) {
    return (
        <article className="min-w-0 rounded-md border bg-card p-3 text-xs [overflow-wrap:anywhere]">
            <div className="flex items-center justify-between gap-3 border-b pb-2">
                <DetailLink audit={audit} />
                <AuditCategory category={audit.category} />
            </div>
            <p className="my-2 font-semibold">{audit.supplier_name ?? "Tidak tercatat"}</p>
            <dl className="grid gap-2 sm:grid-cols-2 [&_dt]:mb-0.5 [&_dt]:text-muted-foreground">
                <div><dt>Dihapus oleh</dt><dd>{audit.actor_email}</dd></div>
                <div><dt>Waktu hapus</dt><dd><DeletedAt date={audit.created_at} /></dd></div>
            </dl>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="mb-0.5 text-muted-foreground">Catatan penghapusan</p><p className="whitespace-pre-wrap">{audit.reason ?? "Tidak diisi"}</p></div>
                <DetailLink audit={audit} action />
            </div>
        </article>
    );
}

function subscribeToViewport(notify: () => void) {
    window.addEventListener("resize", notify);
    return () => window.removeEventListener("resize", notify);
}

const fixedColumns = { left: ["po"], right: ["actions"] };

export function PurchaseOrderDeletionAuditPage({ search }: { search: QueryPurchaseOrderDeletionAuditDTO }) {
    usePageTitle("Draft Logs");
    const { has } = usePermissions();
    const query = useQuery(deletionAuditQueries.list(search));
    const navigate = useNavigate({ from: "/purchase/po/deleted-drafts/" });
    const patch = (next: Partial<QueryPurchaseOrderDeletionAuditDTO>) => {
        void navigate({ search: (previous) => ({ ...previous, ...next }) });
    };
    const input = useDebouncedUrlInput(search.search ?? "", (value) => {
        const code = value.trim() || undefined;
        if (code !== search.search) patch({ search: code, page: 1 });
    });
    const narrow = useSyncExternalStore(subscribeToViewport, () => window.innerWidth < 1024, () => false);
    const categories = PurchaseOrderCategory.filter((category) => has(poPermission(category, "read")));
    const filtered = Boolean(search.search || search.category);
    const data = query.isError ? undefined : query.data;
    const rows = data?.items ?? [];
    const reset = () => {
        input.setValue("");
        patch({ search: undefined, category: undefined, page: 1 });
    };

    let alternateBody: ReactNode;
    if (query.isError) {
        alternateBody = <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 p-4 text-sm text-destructive">Riwayat gagal dimuat. Pilih Muat Ulang untuk mencoba lagi.</p>;
    } else if (query.isPending) {
        alternateBody = <div role="status" aria-label="Memuat riwayat penghapusan"><TableSkeleton /></div>;
    } else if (!rows.length) {
        alternateBody = (
            <div role="status" className="rounded-md border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
                {data?.total ? "Tidak ada catatan di halaman ini." : filtered ? "Tidak ada draf terhapus yang cocok dengan pencarian atau kategori ini." : "Belum ada draf yang dihapus."}
            </div>
        );
    } else if (narrow) {
        alternateBody = <div className="grid min-w-0 grid-cols-1 gap-3">{rows.map((audit) => <AuditCard key={audit.id} audit={audit} />)}</div>;
    }

    return (
        <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-primary max-sm:text-xl">Draf Terhapus</h1>
                <ReadOnly />
            </div>
            <div className="flex flex-wrap items-center gap-2 bg-card p-3">
                <div className="relative min-w-0 grow basis-60 max-sm:basis-full">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input aria-label="Cari kode draf PO" placeholder="Cari kode draf PO" value={input.value} maxLength={100} onChange={(event) => input.setValue(event.target.value)} className="h-11 bg-card pl-9 text-xs lg:h-9" />
                </div>
                <Select value={search.category ?? "all"} onValueChange={(value) => patch({ category: categories.find((option) => option === value), page: 1 })}>
                    <SelectTrigger aria-label="Kategori PO" className="min-h-11 grow gap-1 bg-card px-2 text-xs sm:w-44 sm:grow-0 lg:min-h-9">
                        <SelectValue placeholder="Semua kategori" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Semua kategori</SelectItem>
                        {categories.map((category) => <SelectItem key={category} value={category}>{PURCHASE_ORDER_CATEGORY_LABELS[category]}</SelectItem>)}
                    </SelectContent>
                </Select>
                {(filtered || input.value) && <Button variant="ghost" className="h-11 px-2 text-xs text-primary lg:h-9" onClick={reset}>Reset</Button>}
                <Button variant="outline" className="h-11 gap-1.5 px-2.5 text-xs text-primary max-sm:grow lg:h-9" disabled={query.isFetching} onClick={() => void query.refetch()}>
                    <RefreshCw className={query.isFetching ? "animate-spin" : ""} aria-hidden="true" />Muat Ulang
                </Button>
            </div>
            <div className="min-w-0 [&_td]:px-2 [&_td]:py-2 [&_td]:text-xs [&_td]:text-foreground [&_th]:px-2 [&_th]:py-2.5 [&_tbody]:bg-card">
                <DataTable
                    tableId="po-deleted-drafts"
                    columns={columns}
                    data={rows}
                    getRowId={(row) => row.id}
                    centerPins={fixedColumns}
                    alternateBody={alternateBody}
                    fitContent
                    total={data?.total ?? 0}
                    page={search.page}
                    pageSize={search.take}
                    pageSizeLabel="Baris per halaman"
                    showPagination={Boolean(data?.total)}
                    onPageChange={(page) => patch({ page })}
                    onPageSizeChange={(take) => patch({ take, page: 1 })}
                    renderToolbar={(settings) => (
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-card px-3 py-2.5">
                            <div className="flex items-center gap-1 text-sm">
                                <h2 className="font-bold">Riwayat penghapusan</h2>
                                <span aria-live="polite" className="font-medium text-muted-foreground">{data && `(${formatNumber(data.total)})`}</span>
                            </div>
                            {!narrow && <div className="[&_button]:h-9">{settings}</div>}
                        </div>
                    )}
                />
            </div>
        </div>
    );
}

export function PurchaseOrderDeletionAuditDetail({ id }: { id: string }) {
    usePageTitle("Detail Draf Terhapus");
    const query = useQuery(deletionAuditQueries.detail(id));
    const back = (
        <Link to="/purchase/po/deleted-drafts" search={(previous) => parseListSearch(QueryPurchaseOrderDeletionAuditSchema, previous)}
            className="inline-flex min-h-9 w-fit items-center gap-1.5 text-xs font-semibold text-primary hover:underline max-lg:min-h-11">
            <ArrowLeft className="size-4" aria-hidden="true" />Kembali ke riwayat
        </Link>
    );
    if (query.isPending) return <>{back}<TableSkeleton /></>;
    if (query.isError) return <>{back}<p role="alert" className="text-destructive">Riwayat tidak tersedia atau Anda tidak memiliki akses.</p></>;
    const audit = query.data;
    return (
        <div className="flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere]">
            <header className="border-b bg-card px-4 pb-4 pt-1">
                {back}
                <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-semibold tracking-tight max-sm:text-xl">{audit.po_number ?? audit.po_slug}</h1>
                    <ReadOnly />
                    <span className="text-xs text-muted-foreground">Versi {audit.po_version} sebelum dihapus</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold">{audit.supplier_name ?? "Supplier tidak tercatat"}</span>
                    <AuditCategory category={audit.category} />
                </div>
            </header>
            <section className="rounded-md border bg-card" aria-label="Penghapusan draf">
                <h2 className="border-b px-4 py-3 text-base font-semibold">Penghapusan draf</h2>
                <dl className="grid gap-3 p-4 text-[13px] sm:grid-cols-2 lg:grid-cols-3 [&_dt]:mb-0.5 [&_dt]:text-xs [&_dt]:text-muted-foreground">
                    <div><dt>Kode draf PO</dt><dd>{audit.po_slug}</dd></div>
                    <div><dt>Dihapus oleh</dt><dd>{audit.actor_email}</dd></div>
                    <div><dt>Waktu hapus</dt><dd><DeletedAt date={audit.created_at} /></dd></div>
                </dl>
                <p className="mx-4 whitespace-pre-wrap border-t py-3 text-[13px]">Catatan: {audit.reason ?? "Tidak diisi"}</p>
                {audit.category === null && <p className="mx-4 mb-3 text-xs text-warning">Audit lama tanpa kategori tersimpan. Hanya akun sistem yang dapat melihatnya.</p>}
            </section>
            <section aria-label="Isi draf sebelum dihapus">
                <h2 className="mb-2 text-base font-semibold">Isi draf sebelum dihapus</h2>
                <AuditSnapshot key={id} snapshot={audit.snapshot} />
            </section>
        </div>
    );
}
