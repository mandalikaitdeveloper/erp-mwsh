import { Link } from "@tanstack/react-router";
import { Eye, Pencil, Trash2, History, Inbox } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTablePagination } from "@/components/ui/table/data-table-pagination";
import { ParseDate, cn } from "@/lib/utils";
import { WAREHOUSE_TYPE_LABELS } from "../warehouse.constants";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

interface Props {
    data: ResponseWarehouseDTO[];
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
    onEdit?: (warehouse: ResponseWarehouseDTO) => void;
    onDelete?: (slug: string) => void;
    onRestore?: (slug: string) => void;
    isTrashMode?: boolean;
    canWrite?: boolean;
    canDelete?: boolean;
    canRestore?: boolean;
}

export function WarehouseCardGrid({
    data,
    page,
    pageSize,
    total,
    onPageChange,
    onPageSizeChange,
    onEdit,
    onDelete,
    onRestore,
    isTrashMode,
    canWrite,
    canDelete,
    canRestore,
}: Props) {
    return (
        <div className="flex flex-col gap-3 w-full">
            {data.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
                    <Inbox className="h-8 w-8 opacity-30" />
                    <p className="text-sm font-medium">Tidak ada data ditemukan.</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {data.map((warehouse) => (
                        <Card key={warehouse.slug} className="rounded-md border-border shadow-none">
                            <CardContent className="p-4 flex flex-col gap-3">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex flex-col min-w-0">
                                        <span className="text-sm font-bold text-foreground leading-tight truncate">
                                            {warehouse.name}
                                        </span>
                                        <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-tight truncate">
                                            {warehouse.slug}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap gap-1 shrink-0 justify-end">
                                        {warehouse.type.map((t) => (
                                            <span
                                                key={t}
                                                className={cn(
                                                    "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border",
                                                    t === "FINISH_GOODS"
                                                        ? "bg-primary/10 text-primary border-primary/20"
                                                        : "bg-info/10 text-info border-info/25",
                                                )}
                                            >
                                                {WAREHOUSE_TYPE_LABELS[t]}
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <p className="text-xs text-muted-foreground font-medium line-clamp-2">
                                    {warehouse.address ?? "—"}
                                </p>

                                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                                    <span className="font-mono whitespace-nowrap">
                                        {warehouse.latitude ?? "—"}, {warehouse.longitude ?? "—"}
                                    </span>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <span className="font-medium whitespace-nowrap uppercase cursor-help">
                                                {ParseDate(warehouse.updated_at)}
                                            </span>
                                        </TooltipTrigger>
                                        <TooltipContent variant="light" side="top" className="w-56 overflow-hidden p-0">
                                            <div className="border-b border-border bg-muted/70 px-3 py-2">
                                                <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Diperbarui</p>
                                                <p className="mt-0.5 text-xs font-bold text-foreground">{ParseDate(warehouse.updated_at)}</p>
                                            </div>
                                            <div className="px-3 py-2">
                                                <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Diubah oleh</p>
                                                <p className="mt-0.5 font-mono text-xs font-bold text-foreground">{warehouse.updated_by ?? "—"}</p>
                                            </div>
                                        </TooltipContent>
                                    </Tooltip>
                                </div>

                                <div className="flex items-center gap-1 pt-2 border-t border-border">
                                    <Link to="/warehouse/$slug" params={{ slug: warehouse.slug }} className="shrink-0">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="h-7 text-[10px] py-0 px-2 font-black uppercase text-foreground hover:bg-muted border-border"
                                        >
                                            <Eye className="h-3.5 w-3.5 mr-1" /> Detail
                                        </Button>
                                    </Link>

                                    {isTrashMode ? (
                                        canRestore && (
                                            <ConfirmDialog
                                                trigger={
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-7 text-[10px] py-0 px-2 font-black uppercase bg-success/10 text-success hover:bg-success/10 border-success/25"
                                                    >
                                                        <History className="h-3.5 w-3.5 mr-1" /> Pulihkan
                                                    </Button>
                                                }
                                                title="Pulihkan Gudang"
                                                description={`Pulihkan gudang "${warehouse.name}" dari trash kembali ke daftar aktif?`}
                                                confirmLabel="Ya, Pulihkan"
                                                onConfirm={() => onRestore?.(warehouse.slug)}
                                            />
                                        )
                                    ) : (
                                        <>
                                            {canWrite && (
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="h-7 text-[10px] py-0 px-2 font-black uppercase text-info hover:bg-info/10 border-info/25"
                                                    onClick={() => onEdit?.(warehouse)}
                                                >
                                                    <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                                                </Button>
                                            )}
                                            {canDelete && (
                                                <ConfirmDialog
                                                    trigger={
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className="h-7 text-[10px] py-0 px-2 font-black uppercase text-destructive hover:bg-destructive/10 border-destructive/30"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5 mr-1" /> Hapus
                                                        </Button>
                                                    }
                                                    title="Hapus Gudang"
                                                    description={`Pindahkan gudang "${warehouse.name}" ke trash? Data masih bisa dipulihkan dari menu Trash.`}
                                                    confirmLabel="Ya, Hapus"
                                                    variant="destructive"
                                                    onConfirm={() => onDelete?.(warehouse.slug)}
                                                />
                                            )}
                                        </>
                                    )}
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            <DataTablePagination
                page={page}
                take={pageSize}
                total={total}
                onPageChange={onPageChange}
                onPageSizeChange={onPageSizeChange}
            />
        </div>
    );
}

export function WarehouseCardGridSkeleton() {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
                <Card key={i} className="rounded-md border-border shadow-none">
                    <CardContent className="p-4 flex flex-col gap-3">
                        <Skeleton className="h-4 w-2/3" />
                        <Skeleton className="h-3 w-1/3" />
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-6 w-full" />
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}
