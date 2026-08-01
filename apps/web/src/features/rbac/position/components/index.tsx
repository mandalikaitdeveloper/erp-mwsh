import { useEffect, useMemo, useState } from "react";
import { Plus, Search, Pencil, KeyRound, Trash2, Lock } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useDebounce } from "@/shared/hooks";
import { divisionQueries } from "@/features/rbac/division/division.queries";
import { usePositions, useActionPosition } from "../use.position";
import { PositionFormDialog } from "./position-form";
import { PermissionsDialog } from "./permissions-dialog";
import type { ResponsePositionDTO } from "../position.schema";

const TAKE = 20;

export function PositionPanel() {
    const { has } = usePermissions();
    const canManage = has(PERMISSIONS.system.positionManage);

    const [searchInput, setSearchInput] = useState("");
    const search = useDebounce(searchInput, 500);
    const [divisionId, setDivisionId] = useState<string>("");
    const [page, setPage] = useState(1);
    useEffect(() => { setPage(1); }, [search, divisionId]);

    const { data, total, isLoading, isFetching } = usePositions({
        page,
        take: TAKE,
        search: search || undefined,
        division_id: divisionId || undefined,
    });
    const { softDelete } = useActionPosition();
    const { data: divisionData } = useQuery(divisionQueries.list({ take: 100 }));

    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<ResponsePositionDTO | null>(null);
    const [permTarget, setPermTarget] = useState<ResponsePositionDTO | null>(null);

    const columns = useMemo<ColumnDef<ResponsePositionDTO>[]>(() => {
        const cols: ColumnDef<ResponsePositionDTO>[] = [
            {
                id: "name",
                header: () => <span className="text-[9px] font-black uppercase">POSISI</span>,
                cell: ({ row }) => (
                    <div className="flex items-center gap-1.5">
                        <div>
                            <p className="text-sm font-bold capitalize">{row.original.name}</p>
                            <p className="font-mono text-[10px] text-muted-foreground">{row.original.slug}</p>
                        </div>
                        {row.original.is_system && (
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <span>
                                        <Lock className="h-3 w-3 text-warning" />
                                    </span>
                                </TooltipTrigger>
                                <TooltipContent side="top">Posisi sistem</TooltipContent>
                            </Tooltip>
                        )}
                    </div>
                ),
            },
            {
                id: "division",
                header: () => <span className="text-[9px] font-black uppercase">DIVISI</span>,
                cell: ({ row }) => (
                    <span className="text-xs">{row.original.division?.name ?? "—"}</span>
                ),
            },
            {
                id: "perms",
                header: () => <span className="text-[9px] font-black uppercase">HAK AKSES</span>,
                cell: ({ row }) => (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary text-secondary-foreground border">
                        {row.original.permissions.length} perm
                    </span>
                ),
            },
        ];
        if (canManage) {
            cols.push({
                id: "actions",
                header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
                cell: ({ row }) => (
                    <div className="flex items-center gap-1">
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 px-2 text-[10px] font-bold"
                                    onClick={() => setPermTarget(row.original)}
                                >
                                    <KeyRound className="h-3.5 w-3.5 mr-1" /> Hak Akses
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">Atur hak akses</TooltipContent>
                        </Tooltip>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-[10px] font-bold text-info hover:bg-info/10 border-info/25"
                            onClick={() => setEditing(row.original)}
                        >
                            <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                        </Button>
                        {!row.original.is_system && (
                            <ConfirmDialog
                                title="Hapus Posisi"
                                description={`Hapus posisi "${row.original.name}"? Akun yang memakai posisi ini akan kehilangan posisinya.`}
                                confirmLabel="Hapus"
                                variant="destructive"
                                onConfirm={async () => { await softDelete.mutateAsync(row.original.id); }}
                                trigger={
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10 border-destructive/30"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent side="top">Hapus posisi</TooltipContent>
                                    </Tooltip>
                                }
                            />
                        )}
                    </div>
                ),
            });
        }
        return cols;
        // mutation objects aren't stable refs in RQ v5; .mutateAsync is — gate on canManage only.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [canManage]);

    const divisionOptions = divisionData?.items ?? [];

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <InputGroup className="w-full sm:w-64">
                        <InputGroupAddon><Search className="h-4 w-4" /></InputGroupAddon>
                        <InputGroupInput
                            placeholder="Cari posisi..."
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                        />
                    </InputGroup>
                    <select
                        className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                        value={divisionId}
                        onChange={(e) => setDivisionId(e.target.value)}
                    >
                        <option value="">Semua Divisi</option>
                        {divisionOptions.map((d) => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                    </select>
                </div>
                <Can perm={PERMISSIONS.system.positionManage}>
                    <Button size="sm" className="font-bold bg-primary text-primary-foreground w-fit" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" /> Tambah Posisi
                    </Button>
                </Can>
            </div>

            {isLoading || isFetching ? (
                <TableSkeleton />
            ) : (
                <DataTable<ResponsePositionDTO, unknown>
                    tableId="rbac-position-table"
                    columns={columns}
                    data={data}
                    page={page}
                    pageSize={TAKE}
                    total={total}
                    onPageChange={setPage}
                    onPageSizeChange={() => {}}
                />
            )}

            <PositionFormDialog open={createOpen} onOpenChange={setCreateOpen} title="Tambah Posisi" />
            <PositionFormDialog
                open={editing !== null}
                onOpenChange={(v) => { if (!v) setEditing(null); }}
                title="Edit Posisi"
                defaultValues={editing ?? undefined}
            />
            <PermissionsDialog
                open={permTarget !== null}
                onOpenChange={(v) => { if (!v) setPermTarget(null); }}
                position={permTarget}
            />
        </div>
    );
}
