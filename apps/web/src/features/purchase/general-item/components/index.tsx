import { useMemo, useRef, useState } from "react";
import { ArchiveRestore, Plus, Search, Trash2 } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Can } from "@/components/auth/can";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { GENERAL_ITEM_STATUS, type ResponseGeneralItemDTO } from "@erp/shared/purchase/general-item/general-item.schema";
import { GENERAL_ITEM_STATUS_LABEL } from "../general-item.labels";
import { useActionGeneralItem, useGeneralItemQuery, useGeneralItemTableState } from "../use.general-item";
import { GeneralItemFormDialog } from "./general-item-form-dialog";
import { GeneralItemSuppliersDialog, type GeneralItemSuppliersItem } from "./general-item-suppliers-dialog";
import { GeneralItemColumns } from "./table/columns";

const ALL_STATUS = "ALL";
// The API caps `take` at 100; the choices stay below it (L129).
const PAGE_LENGTH = [25, 50, 100];

// Barang Umum: list report (DS-F01), paged, 25 per page (ui.md, decided 2026-11-15).
export function GeneralItemList() {
    usePageTitle("Barang Umum");
    const table = useGeneralItemTableState();
    const { data, meta, isLoading, isFetching, isError, refetch } = useGeneralItemQuery(table.queryParams);
    const { updateStatus, remove, restore, clean } = useActionGeneralItem();
    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.inventory.itemWrite);
    const canDelete = has(PERMISSIONS.inventory.itemDelete);

    const [createOpen, setCreateOpen] = useState(false);
    const [editItem, setEditItem] = useState<ResponseGeneralItemDTO | null>(null);
    const [suppliersItem, setSuppliersItem] = useState<GeneralItemSuppliersItem | null>(null);
    const returnFocusTo = useRef<string | null>(null);
    const rememberTrigger = (triggerId: string) => { returnFocusTo.current = triggerId; };
    const restoreFocus = (event: Event) => {
        event.preventDefault();
        if (returnFocusTo.current) document.getElementById(returnFocusTo.current)?.focus({ preventScroll: true });
        returnFocusTo.current = null;
    };

    const columns = useMemo(() => GeneralItemColumns({
        sortBy: table.sortBy,
        sortOrder: table.sortOrder,
        onSort: table.onSort,
        isTrashMode: table.isTrash,
        isRestoring: restore.isPending,
        onEdit: canWrite ? (item, triggerId) => { rememberTrigger(triggerId); setEditItem(item); } : undefined,
        onStatus: canWrite ? (slug, status) => updateStatus.mutate({ slug, body: { status } }) : undefined,
        onSuppliers: canWrite ? ({ slug, sku, name }, triggerId) => { rememberTrigger(triggerId); setSuppliersItem({ slug, sku, name }); } : undefined,
        onDelete: canDelete ? (slug) => remove.mutateAsync(slug) : undefined,
        onRestore: canDelete ? (slug) => restore.mutateAsync(slug) : undefined,
    }), [table.sortBy, table.sortOrder, table.onSort, table.isTrash, canWrite, canDelete, updateStatus, remove, restore]);

    const filtered = Boolean(table.queryParams.search || table.queryParams.status);
    const total = meta?.total ?? 0;

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                    <h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-2xl font-bold uppercase tracking-tight text-transparent">
                        {table.isTrash ? "Sampah Barang Umum" : "Barang Umum"}
                    </h1>
                    <p className="text-sm font-medium text-muted-foreground">
                        Barang pembelian tanpa QC dan tanpa stok gudang, seperti ATK dan perlengkapan.
                    </p>
                </div>
                {/* DS-B06: the Trash view hides create. One primary action per page (DS-B01). */}
                {!table.isTrash && (
                    <Can perm={PERMISSIONS.inventory.itemWrite}>
                        <Button size="sm" className="font-bold shadow-none" onClick={() => setCreateOpen(true)}>
                            <Plus aria-hidden="true" className="mr-2 size-4" /> Tambah Barang Umum
                        </Button>
                    </Can>
                )}
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-6">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center">
                        <InputGroup className="w-full bg-card md:w-72">
                            <InputGroupAddon><Search aria-hidden="true" className="size-4 text-muted-foreground" /></InputGroupAddon>
                            <InputGroupInput
                                aria-label="Cari barang umum"
                                placeholder="Cari SKU / nama..."
                                value={table.search}
                                className="h-9 text-xs font-medium"
                                onChange={(event) => table.setSearch(event.target.value)}
                            />
                        </InputGroup>
                        <Select
                            value={table.queryParams.status ?? ALL_STATUS}
                            onValueChange={(value) => table.setStatus(value === ALL_STATUS ? undefined : (value as (typeof GENERAL_ITEM_STATUS)[number]))}
                        >
                            <SelectTrigger aria-label="Filter status" className="h-9 w-full text-xs md:w-44"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value={ALL_STATUS}>Semua status</SelectItem>
                                {GENERAL_ITEM_STATUS.map((status) => <SelectItem key={status} value={status}>{GENERAL_ITEM_STATUS_LABEL[status]}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <Can perm={PERMISSIONS.inventory.itemDelete}>
                        <div className="flex items-center gap-2">
                            {table.isTrash ? (
                                <>
                                    <Button variant="outline" size="sm" onClick={() => table.setTrash(false)}>
                                        <ArchiveRestore aria-hidden="true" className="mr-2 size-4" /> Kembali ke Daftar
                                    </Button>
                                    <ConfirmDialog
                                        trigger={<Button variant="outline" size="sm" className="text-destructive" disabled={clean.isPending || total === 0}>Kosongkan Sampah</Button>}
                                        title="Kosongkan Sampah?"
                                        description="Semua barang umum di Sampah dihapus permanen. Barang yang masih dipakai di PO tetap ada. SKU yang sudah dipakai tidak bisa dipakai lagi."
                                        confirmLabel="Kosongkan Sampah"
                                        variant="destructive"
                                        onConfirm={async () => { await clean.mutateAsync(); }}
                                    />
                                </>
                            ) : (
                                <Button variant="outline" size="sm" onClick={() => table.setTrash(true)}>
                                    <Trash2 aria-hidden="true" className="mr-2 size-4" /> Lihat Sampah
                                </Button>
                            )}
                        </div>
                    </Can>
                </CardHeader>
                <CardContent className="border-t border-border p-6">
                    {isError ? (
                        <Alert variant="destructive">
                            <AlertDescription className="flex items-center justify-between gap-3">
                                Daftar barang umum gagal dimuat. Periksa koneksi, lalu coba lagi.
                                <Button size="sm" variant="outline" onClick={() => void refetch()}>Coba lagi</Button>
                            </AlertDescription>
                        </Alert>
                    ) : isLoading || isFetching ? (
                        <TableSkeleton />
                    ) : data.length === 0 ? (
                        <EmptyState isTrash={table.isTrash} filtered={filtered} onCreate={canWrite ? () => setCreateOpen(true) : undefined} />
                    ) : (
                        <DataTable
                            tableId="general-item-table"
                            columns={columns}
                            data={data}
                            page={table.queryParams.page}
                            pageSize={table.queryParams.take}
                            pageLength={PAGE_LENGTH}
                            total={total}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row) => row.slug}
                        />
                    )}
                </CardContent>
            </Card>

            <GeneralItemFormDialog open={createOpen} onOpenChange={setCreateOpen} item={null} />
            <GeneralItemFormDialog
                open={editItem !== null}
                onOpenChange={(open) => { if (!open) setEditItem(null); }}
                item={editItem}
                onCloseAutoFocus={restoreFocus}
            />
            <GeneralItemSuppliersDialog item={suppliersItem} onOpenChange={(open) => { if (!open) setSuppliersItem(null); }} />
        </div>
    );
}

// DS-G06: each empty case has its own text.
function EmptyState({ isTrash, filtered, onCreate }: { isTrash: boolean; filtered: boolean; onCreate?: () => void }) {
    if (isTrash) return <p className="py-10 text-center text-sm text-muted-foreground">Sampah kosong. Barang umum yang dipindahkan ke Sampah muncul di sini.</p>;
    if (filtered) return <p className="py-10 text-center text-sm text-muted-foreground">Tidak ada barang umum yang cocok. Ubah kata kunci atau filter status.</p>;
    return (
        <div className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-sm text-muted-foreground">Belum ada barang umum.</p>
            {onCreate && <Button size="sm" variant="outline" onClick={onCreate}><Plus aria-hidden="true" className="mr-2 size-4" /> Tambah Barang Umum</Button>}
        </div>
    );
}
