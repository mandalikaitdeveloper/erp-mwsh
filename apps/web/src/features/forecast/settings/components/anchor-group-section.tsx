import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Edit2, Trash2, Eye, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/table/data";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { formatQuantity } from "@/lib/utils";
import {
    useAnchorGroups,
    useAnchorGroupTableState,
    useActionAnchorGroup,
} from "@/features/forecast/settings/use.anchor-group";
import { AnchorGroupFormDialog } from "./anchor-group-form-dialog";
import { AnchorGroupPreviewDialog } from "./anchor-group-preview-dialog";
import type { ResponseRmAnchorGroupDTO } from "@erp/shared/forecast/rm/anchor-group.schema";

export function AnchorGroupSection() {
    const tableState = useAnchorGroupTableState();
    const { search, setSearch, queryParams, setPage, setPageSize } = tableState;

    const { data: response, isLoading, isError } = useAnchorGroups(queryParams);
    const { remove } = useActionAnchorGroup();

    // Dialog states
    const [formOpen, setFormOpen] = useState(false);
    const [editingGroup, setEditingGroup] = useState<ResponseRmAnchorGroupDTO | null>(null);

    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewGroupId, setPreviewGroupId] = useState<number | null>(null);
    const [previewGroupName, setPreviewGroupName] = useState<string>("");

    const groups = response?.items ?? [];
    const total = response?.total ?? 0;

    // C2: Auto-correct page when total decreases after delete and current page is out of bounds
    useEffect(() => {
        if (!isLoading && response) {
            const currentTotal = response.total;
            const currentTake = queryParams.take ?? 20;
            const totalPages = Math.max(1, Math.ceil(currentTotal / currentTake));
            const currentPage = queryParams.page ?? 1;
            if (currentPage > totalPages) {
                setPage(totalPages);
            }
        }
    }, [isLoading, response, queryParams.page, queryParams.take, setPage]);

    const handleOpenCreate = () => {
        setEditingGroup(null);
        setFormOpen(true);
    };

    const handleOpenEdit = useCallback((group: ResponseRmAnchorGroupDTO) => {
        setEditingGroup(group);
        setFormOpen(true);
    }, []);

    const handleOpenPreview = useCallback((group: ResponseRmAnchorGroupDTO) => {
        setPreviewGroupId(group.id);
        setPreviewGroupName(group.name);
        setPreviewOpen(true);
    }, []);

    const columns = useMemo<ColumnDef<ResponseRmAnchorGroupDTO>[]>(() => [
        {
            id: "name",
            accessorKey: "name",
            header: "Grup",
            cell: ({ row }) => (
                <span className="font-bold text-foreground">
                    {row.original.name}
                </span>
            ),
        },
        {
            id: "anchor_rm",
            header: "Anchor RM",
            cell: ({ row }) => {
                const anchorItem = row.original.items.find((i) => i.role === "ANCHOR");
                return (
                    <div>
                        <div className="text-foreground">{anchorItem?.rm_name || "—"}</div>
                        {anchorItem?.rm_barcode && (
                            <div className="font-mono text-[10px] text-muted-foreground">
                                {anchorItem.rm_barcode}
                            </div>
                        )}
                    </div>
                );
            },
        },
        {
            id: "anchor_unit_label",
            accessorKey: "anchor_unit_label",
            header: "Satuan",
            cell: ({ row }) => (
                <span className="text-muted-foreground">
                    {row.original.anchor_unit_label}
                </span>
            ),
        },
        {
            id: "conversion",
            meta: { label: "Konversi" },
            header: () => <div className="text-right">Konversi</div>,
            cell: ({ row }) => (
                <div className="text-right font-mono tabular-nums text-foreground">
                    <div>{row.original.units_per_pack} / pack</div>
                    <div className="text-[10px] text-muted-foreground">
                        {formatQuantity(row.original.stock_per_anchor_unit, 9)} / {row.original.anchor_unit_label}
                    </div>
                </div>
            ),
        },
        {
            id: "safety_percentage",
            accessorKey: "safety_percentage",
            meta: { label: "% Safety" },
            header: () => <div className="text-right">% Safety</div>,
            cell: ({ row }) => (
                <div className="text-right font-mono tabular-nums text-foreground">
                    {row.original.safety_percentage != null
                        ? `${formatQuantity(row.original.safety_percentage, 2)}%`
                        : "—"}
                </div>
            ),
        },
        {
            id: "members",
            meta: { label: "Member" },
            header: () => <div className="text-right">Member</div>,
            cell: ({ row }) => {
                const memberCount = row.original.items.filter((i) => i.role === "MEMBER").length;
                return (
                    <div className="text-right font-medium text-foreground">
                        {memberCount} RM
                    </div>
                );
            },
        },
        {
            id: "status",
            header: "Status",
            cell: ({ row }) => {
                const group = row.original;
                if (group.is_valid) {
                    return (
                        <span className="inline-flex rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-success">
                            Valid
                        </span>
                    );
                }
                return (
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                className="h-auto inline-flex w-fit items-center gap-1 rounded-full border border-destructive/25 bg-destructive/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-destructive hover:bg-destructive/20 hover:text-destructive focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                aria-label={`Lihat alasan tidak valid ${group.name}`}
                            >
                                Tidak valid
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-64 p-3 text-xs" align="start">
                            <p className="mb-1 font-semibold text-destructive">Alasan tidak valid:</p>
                            {group.invalid_reasons.length > 0 ? (
                                <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                                    {group.invalid_reasons.map((reason, idx) => (
                                        <li key={idx}>{reason}</li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="text-muted-foreground">Konfigurasi tidak memenuhi syarat.</p>
                            )}
                        </PopoverContent>
                    </Popover>
                );
            },
        },
        {
            id: "actions",
            meta: { label: "Aksi" },
            header: () => <div className="text-right">Aksi</div>,
            cell: ({ row }) => {
                const group = row.original;
                return (
                    <div className="flex items-center justify-end gap-1">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenPreview(group)}
                            className="h-8 px-2 text-xs text-primary hover:bg-primary/10"
                        >
                            <Eye className="mr-1 size-3.5" />
                            Lihat preview
                        </Button>

                        <Can perm={PERMISSIONS.forecastRm.anchorGroups}>
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Edit ${group.name}`}
                                onClick={() => handleOpenEdit(group)}
                                className="size-8 text-info hover:bg-info/10"
                            >
                                <Edit2 className="size-3.5" />
                            </Button>

                            <ConfirmDialog
                                trigger={
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`Hapus ${group.name}`}
                                        className="size-8 text-destructive hover:bg-destructive/10"
                                    >
                                        <Trash2 className="size-3.5" />
                                    </Button>
                                }
                                title={`Hapus ${group.name}?`}
                                description="Grup anchor akan dihapus secara permanen. Anggota RM akan kembali ke tab supplier masing-masing."
                                confirmLabel="Hapus"
                                variant="destructive"
                                onConfirm={() => remove.mutateAsync(group.id)}
                            />
                        </Can>
                    </div>
                );
            },
        },
    ], [handleOpenEdit, handleOpenPreview, remove]);

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
                <div className="relative w-full max-w-sm">
                    <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                    <Input
                        type="text"
                        placeholder="Cari grup anchor…"
                        aria-label="Cari grup anchor"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="h-9 bg-card pl-9 text-xs"
                    />
                </div>

                <div className="flex items-center gap-2">
                    <Can perm={PERMISSIONS.forecastRm.anchorGroups}>
                        <Button size="sm" onClick={handleOpenCreate} className="h-9 text-xs">
                            <Plus className="mr-1.5 size-4" />
                            Tambah Grup
                        </Button>
                    </Can>
                </div>
            </div>

            {isLoading ? (
                <Card className="rounded-md border-border p-6 shadow-none">
                    <Skeleton className="mb-2 h-8 w-full" />
                    <Skeleton className="mb-2 h-8 w-full" />
                    <Skeleton className="h-8 w-full" />
                </Card>
            ) : isError ? (
                <Card className="rounded-md border-border p-6 text-center text-xs text-destructive shadow-none">
                    Gagal memuat data grup anchor.
                </Card>
            ) : total === 0 ? (
                <Card className="rounded-md border-border p-8 text-center text-xs text-muted-foreground shadow-none">
                    Belum ada grup anchor
                </Card>
            ) : (
                <DataTable
                    tableId="forecast-settings-anchor-groups"
                    columns={columns}
                    data={groups}
                    page={queryParams.page ?? 1}
                    pageSize={queryParams.take ?? 20}
                    pageLength={[10, 20, 50, 100]}
                    total={total}
                    onPageChange={setPage}
                    onPageSizeChange={setPageSize}
                    getRowId={(row) => String(row.id)}
                />
            )}

            <AnchorGroupFormDialog
                open={formOpen}
                onOpenChange={setFormOpen}
                initialData={editingGroup}
            />

            <AnchorGroupPreviewDialog
                groupId={previewGroupId}
                groupName={previewGroupName}
                open={previewOpen}
                onOpenChange={setPreviewOpen}
            />
        </div>
    );
}
