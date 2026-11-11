import { useRef, useState, type ComponentProps } from "react";
import { Ellipsis, History, Pencil, RefreshCw, Trash2 } from "lucide-react";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type RowAction = (slug: string) => Promise<unknown>;

export interface RMRowActionsProps {
    material: Pick<ResponseRMDTO, "slug" | "name" | "can_edit">;
    onEdit?: (slug: string, triggerId: string) => void;
    onDelete?: RowAction;
    onRestore?: RowAction;
    onHardDelete?: RowAction;
    onResync?: RowAction;
    isTrashMode?: boolean;
}

type Confirmation = Pick<ComponentProps<typeof ConfirmDialog>, "title" | "description" | "confirmLabel" | "variant" | "onConfirm">;

export function RMRowActions({ material, onEdit, onDelete, onRestore, onHardDelete, onResync, isTrashMode }: RMRowActionsProps) {
    const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const afterMenuClose = useRef<(() => void) | null>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const { slug, name, can_edit: canEdit } = material;
    const triggerId = `rm-row-action-${slug}`;
    const edit = !isTrashMode && canEdit !== false ? onEdit : undefined;
    const resync = isTrashMode ? undefined : onResync;
    const restore = isTrashMode ? onRestore : undefined;
    const remove = isTrashMode ? onHardDelete : onDelete;
    const removeLabel = isTrashMode ? "Hapus Permanen" : "Hapus Bahan Baku";

    function scheduleConfirmation(action: RowAction, details: Omit<Confirmation, "onConfirm">) {
        afterMenuClose.current = () => {
            setConfirmation({ ...details, onConfirm: async () => { await action(slug); } });
            setConfirmOpen(true);
        };
    }

    if (!edit && !resync && !restore && !remove) return null;

    return (
        <>
            <DropdownMenu>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <DropdownMenuTrigger asChild>
                            <Button id={triggerId} ref={trigger} type="button" variant="ghost" size="icon" aria-label={`Pilih Aksi untuk ${name}`}>
                                <Ellipsis aria-hidden="true" />
                            </Button>
                        </DropdownMenuTrigger>
                    </TooltipTrigger>
                    <TooltipContent>Pilih aksi</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
                    const action = afterMenuClose.current;
                    if (!action) return;
                    event.preventDefault();
                    afterMenuClose.current = null;
                    action();
                }}>
                    {edit && (
                        <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => edit(slug, triggerId); }}>
                            <Pencil aria-hidden="true" /> Edit Bahan Baku
                        </DropdownMenuItem>
                    )}
                    {resync && (
                        <DropdownMenuItem onSelect={() => scheduleConfirmation(resync, {
                            title: `Sinkronkan ${name} ke Sheet?`,
                            description: "Bahan baku ini akan dijadwalkan ulang untuk sinkronisasi.",
                            confirmLabel: "Sinkronkan",
                        })}>
                            <RefreshCw aria-hidden="true" /> Sinkronkan Sheet
                        </DropdownMenuItem>
                    )}
                    {restore && (
                        <DropdownMenuItem onSelect={() => scheduleConfirmation(restore, {
                            title: `Pulihkan ${name}?`,
                            description: "Bahan baku ini akan kembali ke daftar utama.",
                            confirmLabel: "Pulihkan",
                        })}>
                            <History aria-hidden="true" /> Pulihkan
                        </DropdownMenuItem>
                    )}
                    {remove && (
                        <>
                            {(edit || resync || restore) && <DropdownMenuSeparator />}
                            <DropdownMenuItem variant="destructive" onSelect={() => scheduleConfirmation(remove, {
                                title: isTrashMode ? `Hapus Permanen ${name}?` : `Hapus ${name}?`,
                                description: isTrashMode
                                    ? "Bahan baku ini akan dihapus permanen."
                                    : "Bahan baku ini akan dipindahkan ke Sampah.",
                                confirmLabel: isTrashMode ? "Hapus Permanen" : "Hapus",
                                variant: "destructive",
                            })}>
                                <Trash2 aria-hidden="true" /> {removeLabel}
                            </DropdownMenuItem>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
            {confirmation && (
                <ConfirmDialog {...confirmation} open={confirmOpen} onOpenChange={setConfirmOpen}
                    onCloseAutoFocus={(event) => {
                        event.preventDefault();
                        trigger.current?.focus({ preventScroll: true });
                        setConfirmation(null);
                    }}
                />
            )}
        </>
    );
}
