import { useRef, useState, type ComponentProps } from "react";
import { Ellipsis, History, ListChecks, PackageMinus, PackagePlus, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { ITEM_STATUS, type ItemStatusEnumDTO } from "@erp/shared";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent,
    DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FG_STATUS_LABEL } from "../../../fg/fg.labels";
import { deleteDescription } from "../rm-trash-text";

type RowAction = (slug: string) => Promise<unknown>;

type RowMaterial = Pick<ResponseRMDTO, "slug" | "sku" | "name" | "status" | "roles" | "can_edit">;

// Each callback exists only when the user holds the key of its action (ui.md "Screens"). The server stays the authority.
export interface RMRowActionsProps {
    material: RowMaterial;
    onEdit?: (slug: string, triggerId: string) => void;
    onStatus?: (slug: string, status: ItemStatusEnumDTO) => void;
    /** `inventory:fg:write`. Shown only while the item has no FG role. */
    onAddFgRole?: (material: RowMaterial, triggerId: string) => void;
    /** `inventory:fg:delete`. Shown only while the item has the FG role. */
    onRemoveFgRole?: RowAction;
    onDelete?: RowAction;
    onRestore?: RowAction;
    onHardDelete?: RowAction;
    onResync?: RowAction;
    isTrashMode?: boolean;
}

type Confirmation = Pick<ComponentProps<typeof ConfirmDialog>, "title" | "description" | "confirmLabel" | "variant" | "onConfirm">;

export function RMRowActions({
    material, onEdit, onStatus, onAddFgRole, onRemoveFgRole, onDelete, onRestore, onHardDelete, onResync, isTrashMode,
}: RMRowActionsProps) {
    const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const afterMenuClose = useRef<(() => void) | null>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const { slug, sku, name, status, roles, can_edit: canEdit } = material;
    const triggerId = `rm-row-action-${slug}`;
    const live = !isTrashMode;
    const hasFgRole = roles.includes("FG");
    const edit = live && canEdit !== false ? onEdit : undefined;
    const changeStatus = live && canEdit !== false ? onStatus : undefined;
    const addRole = live && !hasFgRole ? onAddFgRole : undefined;
    const removeRole = live && hasFgRole ? onRemoveFgRole : undefined;
    const resync = live ? onResync : undefined;
    const restore = isTrashMode ? onRestore : undefined;
    const remove = isTrashMode ? onHardDelete : onDelete;

    function scheduleConfirmation(action: RowAction, details: Omit<Confirmation, "onConfirm">) {
        afterMenuClose.current = () => {
            setConfirmation({ ...details, onConfirm: async () => { await action(slug); } });
            setConfirmOpen(true);
        };
    }

    if (!edit && !changeStatus && !addRole && !removeRole && !resync && !restore && !remove) return null;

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
                            <Pencil aria-hidden="true" /> Ubah
                        </DropdownMenuItem>
                    )}
                    {changeStatus && (
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger>
                                <ListChecks aria-hidden="true" /> Ubah status
                            </DropdownMenuSubTrigger>
                            <DropdownMenuSubContent>
                                {ITEM_STATUS.filter((option) => option !== status).map((option) => (
                                    <DropdownMenuItem key={option} onSelect={() => changeStatus(slug, option)}>
                                        {FG_STATUS_LABEL[option]}
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuSubContent>
                        </DropdownMenuSub>
                    )}
                    {addRole && (
                        <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => addRole(material, triggerId); }}>
                            <PackagePlus aria-hidden="true" /> Tambah peran FG
                        </DropdownMenuItem>
                    )}
                    {removeRole && (
                        <DropdownMenuItem onSelect={() => scheduleConfirmation(removeRole, {
                            title: "Hapus peran FG?",
                            description: `Hapus peran FG dari ${name}? Barang tetap ada di Daftar RM.`,
                            confirmLabel: "Hapus",
                            variant: "destructive",
                        })}>
                            <PackageMinus aria-hidden="true" /> Hapus peran FG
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
                            {(edit || changeStatus || addRole || removeRole || resync || restore) && <DropdownMenuSeparator />}
                            <DropdownMenuItem variant="destructive" onSelect={() => scheduleConfirmation(remove, isTrashMode
                                ? {
                                    title: `Hapus Permanen ${name}?`,
                                    description: "Bahan baku ini akan dihapus permanen.",
                                    confirmLabel: "Hapus Permanen",
                                    variant: "destructive",
                                }
                                : {
                                    title: `Pindahkan ${sku} ke Sampah?`,
                                    description: deleteDescription(material),
                                    confirmLabel: "Pindahkan ke Sampah",
                                    variant: "destructive",
                                })}>
                                <Trash2 aria-hidden="true" /> {isTrashMode ? "Hapus Permanen" : "Pindahkan ke Sampah"}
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
