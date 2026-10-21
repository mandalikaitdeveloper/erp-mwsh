import { useState } from "react";
import { Plus, Edit2, Trash2, Eye, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { formatNumber } from "@/lib/utils";
import { useDebounce } from "@/shared/hooks";
import {
    useAnchorGroups,
    useActionAnchorGroup,
} from "@/features/forecast/settings/use.anchor-group";
import { AnchorGroupFormDialog } from "./anchor-group-form-dialog";
import { AnchorGroupPreviewDialog } from "./anchor-group-preview-dialog";
import type { ResponseRmAnchorGroupDTO } from "@erp/shared/forecast/rm/anchor-group.schema";

export function AnchorGroupSection() {
    const [page, setPage] = useState<number>(1);
    const [searchInput, setSearchInput] = useState<string>("");
    const debouncedSearch = useDebounce(searchInput, 400);

    const { data: response, isLoading, isError } = useAnchorGroups({
        page,
        take: 20,
        search: debouncedSearch || undefined,
    });

    const { remove } = useActionAnchorGroup();

    // Dialog states
    const [formOpen, setFormOpen] = useState(false);
    const [editingGroup, setEditingGroup] = useState<ResponseRmAnchorGroupDTO | null>(null);

    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewGroupId, setPreviewGroupId] = useState<number | null>(null);
    const [previewGroupName, setPreviewGroupName] = useState<string>("");

    const groups = response?.items ?? [];
    const total = response?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / 20));

    const handleOpenCreate = () => {
        setEditingGroup(null);
        setFormOpen(true);
    };

    const handleOpenEdit = (group: ResponseRmAnchorGroupDTO) => {
        setEditingGroup(group);
        setFormOpen(true);
    };

    const handleOpenPreview = (group: ResponseRmAnchorGroupDTO) => {
        setPreviewGroupId(group.id);
        setPreviewGroupName(group.name);
        setPreviewOpen(true);
    };

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
                <div className="relative w-full max-w-sm">
                    <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                    <Input
                        type="text"
                        placeholder="Cari grup anchor…"
                        value={searchInput}
                        onChange={(e) => {
                            setSearchInput(e.target.value);
                            setPage(1);
                        }}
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

            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <Table>
                            <TableHeader className="bg-muted">
                                <TableRow>
                                    <TableHead className="text-[9px] uppercase">Grup</TableHead>
                                    <TableHead className="text-[9px] uppercase">Anchor RM</TableHead>
                                    <TableHead className="text-[9px] uppercase">Satuan</TableHead>
                                    <TableHead className="text-[9px] uppercase">Konversi</TableHead>
                                    <TableHead className="text-[9px] uppercase">Member</TableHead>
                                    <TableHead className="text-[9px] uppercase">Status</TableHead>
                                    <TableHead className="text-right text-[9px] uppercase">Aksi</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoading ? (
                                    Array.from({ length: 4 }).map((_, i) => (
                                        <TableRow key={i}>
                                            <TableCell colSpan={7} className="py-3">
                                                <Skeleton className="h-6 w-full" />
                                            </TableCell>
                                        </TableRow>
                                    ))
                                ) : isError ? (
                                    <TableRow>
                                        <TableCell colSpan={7} className="py-6 text-center text-xs text-destructive">
                                            Gagal memuat data grup anchor.
                                        </TableCell>
                                    </TableRow>
                                ) : groups.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={7} className="py-8 text-center text-xs text-muted-foreground">
                                            Belum ada grup anchor
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    groups.map((group) => {
                                        const anchorItem = group.items.find((i) => i.role === "ANCHOR");
                                        const memberCount = group.items.filter((i) => i.role === "MEMBER").length;

                                        return (
                                            <TableRow key={group.id}>
                                                <TableCell className="text-xs font-bold text-foreground">
                                                    {group.name}
                                                </TableCell>
                                                <TableCell className="text-xs text-foreground">
                                                    <div>{anchorItem?.rm_name || "—"}</div>
                                                    {anchorItem?.rm_barcode && (
                                                        <div className="font-mono text-[10px] text-muted-foreground">
                                                            {anchorItem.rm_barcode}
                                                        </div>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-xs text-muted-foreground">
                                                    {group.anchor_unit_label}
                                                </TableCell>
                                                <TableCell className="font-mono text-xs tabular-nums text-foreground">
                                                    <div>{group.units_per_pack} / pack</div>
                                                    <div className="text-[10px] text-muted-foreground">
                                                        {formatNumber(group.stock_per_anchor_unit)} / {group.anchor_unit_label}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-xs font-medium text-foreground">
                                                    {memberCount} RM
                                                </TableCell>
                                                <TableCell className="text-xs">
                                                    {group.is_valid ? (
                                                        <span className="inline-flex rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-success">
                                                            Valid
                                                        </span>
                                                    ) : (
                                                        <div className="flex flex-col gap-1">
                                                            <span className="inline-flex w-fit rounded-full border border-destructive/25 bg-destructive/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-destructive">
                                                                Tidak valid
                                                            </span>
                                                            {group.invalid_reasons.length > 0 && (
                                                                <span className="text-[10px] leading-tight text-destructive">
                                                                    {group.invalid_reasons.join(", ")}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-right">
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
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })
                                )}
                            </TableBody>
                        </Table>
                    </div>

                    {total > 20 && (
                        <div className="flex items-center justify-between border-t border-border px-4 py-3">
                            <span className="text-xs text-muted-foreground">
                                Halaman {page} dari {totalPages} ({total} total grup)
                            </span>
                            <div className="flex items-center gap-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                                    disabled={page <= 1}
                                    className="h-8 text-xs"
                                >
                                    Sebelumnya
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                    disabled={page >= totalPages}
                                    className="h-8 text-xs"
                                >
                                    Selanjutnya
                                </Button>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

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
