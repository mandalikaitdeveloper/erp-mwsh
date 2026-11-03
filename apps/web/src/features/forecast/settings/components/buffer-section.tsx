import { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Edit2, Plus, Search, Trash2 } from "lucide-react";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { DataTable } from "@/components/ui/table/data";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { formatQuantity, formatWib } from "@/lib/utils";
import { useActionForecastBuffer, useForecastBuffers } from "@/features/forecast/rm/use.buffer";
import { useBufferTableState } from "@/features/forecast/settings/use.settings";
import { BufferFormDialog } from "./buffer-form-dialog";
import type { ResponseRmForecastBufferDTO } from "@erp/shared/forecast/rm/buffer.schema";

const STATUS_FILTER_ALL = "all";

const statusFilterValue = (isActive: boolean | undefined): string =>
    isActive === undefined ? STATUS_FILTER_ALL : String(isActive);

const parseStatusFilter = (value: string): boolean | undefined =>
    value === STATUS_FILTER_ALL ? undefined : value === "true";

export function BufferSection() {
    const { search, setSearch, queryParams, setIsActive, setPage, setPageSize } = useBufferTableState();
    const { data: response, isLoading, isError } = useForecastBuffers(queryParams);
    const { activate, deactivate, remove } = useActionForecastBuffer();
    const setError = useSetAtom(errorAtom);

    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<ResponseRmForecastBufferDTO | null>(null);
    // Switch state follows the server; this holds the id under change so the row can revert on error.
    const [pendingToggleId, setPendingToggleId] = useState<number | null>(null);

    const buffers = response?.items ?? [];
    const total = response?.total ?? 0;

    // Delete can leave the current page past the last page: step back.
    useEffect(() => {
        if (isLoading || !response) return;
        const totalPages = Math.max(1, Math.ceil(response.total / (queryParams.take ?? 20)));
        if ((queryParams.page ?? 1) > totalPages) setPage(totalPages);
    }, [isLoading, response, queryParams.page, queryParams.take, setPage]);

    const toggle = async (buffer: ResponseRmForecastBufferDTO, next: boolean) => {
        setPendingToggleId(buffer.id);
        try {
            if (next) await activate.mutateAsync(buffer.id);
            else await deactivate.mutateAsync(buffer.id);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : "";
            setError({ message: message || "Gagal mengubah status buffer" });
        } finally {
            setPendingToggleId(null);
        }
    };

    const columns = useMemo<ColumnDef<ResponseRmForecastBufferDTO>[]>(() => [
        {
            id: "name",
            header: "Nama",
            cell: ({ row }) => <span className="font-bold text-foreground">{row.original.name}</span>,
        },
        {
            id: "percentage",
            header: () => <div className="text-right">Buffer %</div>,
            cell: ({ row }) => (
                <div className="text-right font-mono tabular-nums text-foreground">
                    {formatQuantity(row.original.percentage, 2)}%
                </div>
            ),
        },
        {
            id: "is_active",
            header: "Aktif",
            cell: ({ row }) => {
                const buffer = row.original;
                const switchEl = (
                    <Switch
                        checked={buffer.is_active}
                        disabled={pendingToggleId === buffer.id}
                        aria-label={`Aktifkan ${buffer.name}`}
                        onCheckedChange={(next) => void toggle(buffer, next)}
                    />
                );
                return (
                    <Can
                        perm={PERMISSIONS.forecastRm.buffer}
                        fallback={
                            <span className="text-xs text-muted-foreground">
                                {buffer.is_active ? "Aktif" : "Non-aktif"}
                            </span>
                        }
                    >
                        {switchEl}
                    </Can>
                );
            },
        },
        {
            id: "updated_at",
            header: "Diperbarui",
            cell: ({ row }) => (
                <span className="text-muted-foreground">{formatWib(row.original.updated_at)}</span>
            ),
        },
        {
            id: "actions",
            header: () => <div className="text-right">Aksi</div>,
            cell: ({ row }) => {
                const buffer = row.original;
                return (
                    <Can perm={PERMISSIONS.forecastRm.buffer}>
                        <div className="flex items-center justify-end gap-1">
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Edit ${buffer.name}`}
                                onClick={() => {
                                    setEditing(buffer);
                                    setFormOpen(true);
                                }}
                                className="size-8 text-info hover:bg-info/10"
                            >
                                <Edit2 className="size-3.5" />
                            </Button>
                            <ConfirmDialog
                                trigger={
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`Hapus ${buffer.name}`}
                                        className="size-8 text-destructive hover:bg-destructive/10"
                                    >
                                        <Trash2 className="size-3.5" />
                                    </Button>
                                }
                                title={`Hapus buffer ${buffer.name}?`}
                                description={
                                    buffer.is_active
                                        ? "Buffer akan dihapus permanen. Tidak ada buffer aktif setelah ini."
                                        : "Buffer akan dihapus permanen."
                                }
                                confirmLabel="Hapus"
                                variant="destructive"
                                onConfirm={() => remove.mutateAsync(buffer.id)}
                            />
                        </div>
                    </Can>
                );
            },
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- toggle only reads stable mutation handles
    ], [pendingToggleId, remove]);

    return (
        <div className="flex w-full flex-col gap-5">
            <p className="text-xs text-muted-foreground">Buffer belum memengaruhi angka forecast.</p>

            <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
                <div className="flex w-full flex-col gap-3 md:flex-row md:items-center">
                    <div className="relative w-full max-w-sm">
                        <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
                        <Input
                            type="text"
                            placeholder="Cari nama buffer…"
                            aria-label="Cari nama buffer"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="h-9 bg-card pl-9 text-xs"
                        />
                    </div>
                    <Select
                        value={statusFilterValue(queryParams.is_active)}
                        onValueChange={(value) => setIsActive(parseStatusFilter(value))}
                    >
                        <SelectTrigger aria-label="Filter status buffer" className="h-9 w-full bg-card text-xs md:w-40">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={STATUS_FILTER_ALL}>Semua</SelectItem>
                            <SelectItem value="true">Aktif</SelectItem>
                            <SelectItem value="false">Non-aktif</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                <Can perm={PERMISSIONS.forecastRm.buffer}>
                    <Button
                        size="sm"
                        onClick={() => {
                            setEditing(null);
                            setFormOpen(true);
                        }}
                        className="h-9 text-xs"
                    >
                        <Plus className="mr-1.5 size-4" />
                        Tambah Buffer
                    </Button>
                </Can>
            </div>

            {isLoading ? (
                <Card className="rounded-md border-border p-6 shadow-none">
                    <Skeleton className="mb-2 h-8 w-full" />
                    <Skeleton className="mb-2 h-8 w-full" />
                    <Skeleton className="h-8 w-full" />
                </Card>
            ) : isError ? (
                <Card className="rounded-md border-border p-6 text-center text-xs text-destructive shadow-none">
                    Gagal memuat data buffer forecast RM.
                </Card>
            ) : total === 0 ? (
                <Card className="rounded-md border-border p-8 text-center text-xs text-muted-foreground shadow-none">
                    Belum ada buffer forecast RM
                </Card>
            ) : (
                <DataTable
                    tableId="forecast-settings-buffers"
                    columns={columns}
                    data={buffers}
                    page={queryParams.page ?? 1}
                    pageSize={queryParams.take ?? 20}
                    pageLength={[10, 20, 50, 100]}
                    total={total}
                    onPageChange={setPage}
                    onPageSizeChange={setPageSize}
                    getRowId={(row) => String(row.id)}
                />
            )}

            <BufferFormDialog open={formOpen} onOpenChange={setFormOpen} initialData={editing} />
        </div>
    );
}
