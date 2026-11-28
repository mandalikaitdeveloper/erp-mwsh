import { useRef, useState } from "react";
import { Ellipsis, History, Pencil, Trash2 } from "lucide-react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface WarehouseRowActionsProps {
    warehouse: Pick<ResponseWarehouseDTO, "slug" | "name">;
    isTrashMode: boolean;
    /** Each callback is present only when the user holds its keys; a missing one hides the action. */
    onEdit?: (slug: string) => void;
    onDelete?: (slug: string) => Promise<unknown>;
    onRestore?: (slug: string) => void;
    isRestoring?: boolean;
}

/** Row actions of Daftar Gudang (list-and-table.md → Row actions; DS-G04). */
export function WarehouseRowActions({ warehouse, isTrashMode, onEdit, onDelete, onRestore, isRestoring }: WarehouseRowActionsProps) {
    const [confirmOpen, setConfirmOpen] = useState(false);
    const openConfirmAfterClose = useRef(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const { slug, name } = warehouse;

    // Trash offers one row action, so it is a direct button. Restoring loses no data: no confirmation.
    if (isTrashMode) {
        if (!onRestore) return null;
        return (
            <Button variant="outline" size="xs" disabled={isRestoring} onClick={() => onRestore(slug)}>
                <History aria-hidden="true" /> Pulihkan
            </Button>
        );
    }
    if (!onEdit && !onDelete) return null;

    return (
        <>
            <DropdownMenu>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <DropdownMenuTrigger asChild>
                            <Button ref={trigger} type="button" variant="ghost" size="icon" aria-label={`Pilih Aksi untuk ${name}`}>
                                <Ellipsis aria-hidden="true" />
                            </Button>
                        </DropdownMenuTrigger>
                    </TooltipTrigger>
                    <TooltipContent>Pilih aksi</TooltipContent>
                </Tooltip>
                <DropdownMenuContent
                    align="end"
                    onCloseAutoFocus={(event) => {
                        // Close the menu before its dialog opens (list-and-table.md → Row actions).
                        if (!openConfirmAfterClose.current) return;
                        event.preventDefault();
                        openConfirmAfterClose.current = false;
                        setConfirmOpen(true);
                    }}
                >
                    {onEdit && (
                        <DropdownMenuItem onSelect={() => onEdit(slug)}>
                            <Pencil aria-hidden="true" /> Ubah Gudang
                        </DropdownMenuItem>
                    )}
                    {onDelete && (
                        <>
                            {onEdit && <DropdownMenuSeparator />}
                            <DropdownMenuItem variant="destructive" onSelect={() => { openConfirmAfterClose.current = true; }}>
                                <Trash2 aria-hidden="true" /> Hapus Gudang
                            </DropdownMenuItem>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
            {onDelete && (
                <ConfirmDialog
                    open={confirmOpen}
                    onOpenChange={setConfirmOpen}
                    onCloseAutoFocus={(event) => {
                        event.preventDefault();
                        trigger.current?.focus({ preventScroll: true });
                    }}
                    title={`Hapus gudang ${name}?`}
                    description="Gudang pindah ke Sampah. Anda masih bisa memulihkannya dari tampilan Sampah."
                    confirmLabel="Hapus"
                    variant="destructive"
                    onConfirm={async () => { await onDelete(slug); }}
                />
            )}
        </>
    );
}
