import { useRef, useState } from "react";
import { ChevronDown, ListChecks, PackagePlus, PackageMinus, Pencil, RefreshCw, Store, Trash2 } from "lucide-react";
import { ITEM_STATUS, type ItemStatusEnumDTO } from "@erp/shared";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ResponseFGDTO } from "../../fg.schema";
import { FG_STATUS_LABEL } from "../../fg.labels";
import { deleteDescription } from "../../fg-trash-text";

// Each callback exists only when the user holds the key of its action (ui.md "Screens"). The server stays the authority.
export interface FGRowActionsProps {
    product: ResponseFGDTO;
    onEdit?: (slug: string, triggerId: string) => void;
    onStatus?: (slug: string, status: ItemStatusEnumDTO) => void;
    /** `inventory:rm:write`. Shown only while the item has no RM role. */
    onAddRmRole?: (product: ResponseFGDTO, triggerId: string) => void;
    /** `inventory:rm:delete`. Shown only while the item has the RM role. */
    onRemoveRmRole?: (slug: string) => Promise<void>;
    onResync?: (slug: string) => void;
    /** `inventory:fg:write`. Shown only for an FG-only item: an item with the RM role keeps its suppliers in the RM menu (IM26). */
    onSuppliers?: (product: ResponseFGDTO, triggerId: string) => void;
    onDelete?: (slug: string) => Promise<void>;
    isResyncing?: boolean;
}

type PendingDialog = "remove-role" | "trash" | null;

export function FGRowActions({ product, onEdit, onStatus, onAddRmRole, onRemoveRmRole, onResync, onSuppliers, onDelete, isResyncing }: FGRowActionsProps) {
    const [dialog, setDialog] = useState<PendingDialog>(null);
    const actionTrigger = useRef<HTMLButtonElement>(null);
    const openAfterMenuClose = useRef<(() => void) | null>(null);
    const { slug, sku, name, status, roles } = product;
    const triggerId = `fg-row-action-${slug}`;
    const hasRmRole = roles.includes("RM");
    const addRole = onAddRmRole && !hasRmRole ? onAddRmRole : undefined;
    const removeRole = onRemoveRmRole && hasRmRole ? onRemoveRmRole : undefined;
    const suppliers = onSuppliers && !hasRmRole ? onSuppliers : undefined;
    const closeDialog = (open: boolean) => { if (!open) setDialog(null); };
    const restoreFocus = (event: Event) => {
        event.preventDefault();
        actionTrigger.current?.focus();
    };

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button id={triggerId} ref={actionTrigger} type="button" variant="outline" size="xs" className="gap-1" aria-label={`Pilih Aksi untuk ${sku}`}>
                        Pilih Aksi <ChevronDown aria-hidden="true" className="size-3.5" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
                    const openNext = openAfterMenuClose.current;
                    if (!openNext) return;
                    event.preventDefault();
                    openAfterMenuClose.current = null;
                    openNext();
                }}>
                    {onEdit && (
                        <DropdownMenuItem onSelect={() => {
                            openAfterMenuClose.current = () => onEdit(slug, triggerId);
                        }}>
                            <Pencil aria-hidden="true" /> Ubah
                        </DropdownMenuItem>
                    )}
                    {onStatus && (
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger>
                                <ListChecks aria-hidden="true" />
                                Ubah status
                            </DropdownMenuSubTrigger>
                            <DropdownMenuSubContent>
                                {ITEM_STATUS.filter((option) => option !== status).map((option) => (
                                    <DropdownMenuItem key={option} onSelect={() => onStatus(slug, option)}>
                                        {FG_STATUS_LABEL[option]}
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuSubContent>
                        </DropdownMenuSub>
                    )}
                    {suppliers && (
                        <DropdownMenuItem onSelect={() => {
                            openAfterMenuClose.current = () => suppliers(product, triggerId);
                        }}>
                            <Store aria-hidden="true" /> Supplier & Harga
                        </DropdownMenuItem>
                    )}
                    {addRole && (
                        <DropdownMenuItem onSelect={() => {
                            openAfterMenuClose.current = () => addRole(product, triggerId);
                        }}>
                            <PackagePlus aria-hidden="true" /> Tambah peran RM
                        </DropdownMenuItem>
                    )}
                    {removeRole && (
                        <DropdownMenuItem onSelect={() => {
                            openAfterMenuClose.current = () => setDialog("remove-role");
                        }}>
                            <PackageMinus aria-hidden="true" /> Hapus peran RM
                        </DropdownMenuItem>
                    )}
                    {onResync && (
                        <DropdownMenuItem disabled={isResyncing} onSelect={() => onResync(slug)}>
                            <RefreshCw aria-hidden="true" /> Sinkronkan Sheet
                        </DropdownMenuItem>
                    )}
                    {onDelete && (
                        <>
                            {(onEdit || onStatus || suppliers || addRole || removeRole || onResync) && <DropdownMenuSeparator />}
                            <DropdownMenuItem variant="destructive" onSelect={() => {
                                openAfterMenuClose.current = () => setDialog("trash");
                            }}>
                                <Trash2 aria-hidden="true" /> Pindahkan ke Sampah
                            </DropdownMenuItem>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
            {removeRole && (
                <ConfirmDialog
                    open={dialog === "remove-role"}
                    onOpenChange={closeDialog}
                    onCloseAutoFocus={restoreFocus}
                    title="Hapus peran RM?"
                    description={`Hapus peran RM dari ${name}? Barang tetap ada di Daftar Produk.`}
                    confirmLabel="Hapus"
                    variant="destructive"
                    onConfirm={() => removeRole(slug)}
                />
            )}
            {onDelete && (
                <ConfirmDialog
                    open={dialog === "trash"}
                    onOpenChange={closeDialog}
                    onCloseAutoFocus={restoreFocus}
                    title={`Pindahkan ${sku} ke Sampah?`}
                    description={deleteDescription(product)}
                    confirmLabel="Pindahkan ke Sampah"
                    variant="destructive"
                    onConfirm={() => onDelete(slug)}
                />
            )}
        </>
    );
}
