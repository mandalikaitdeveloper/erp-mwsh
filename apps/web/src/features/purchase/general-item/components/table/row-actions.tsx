import { useRef, useState } from "react";
import { ChevronDown, ListChecks, Pencil, Store, Trash2 } from "lucide-react";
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
import { GENERAL_ITEM_STATUS, type ResponseGeneralItemDTO } from "@erp/shared/purchase/general-item/general-item.schema";
import { GENERAL_ITEM_STATUS_LABEL } from "../../general-item.labels";

type Status = ResponseGeneralItemDTO["status"];

// Each callback exists only when the user holds the key of its action (ui.md "Barang Umum"). The server stays the authority.
export interface GeneralItemRowActionsProps {
    item: ResponseGeneralItemDTO;
    /** `inventory:item:write` */
    onEdit?: (item: ResponseGeneralItemDTO, triggerId: string) => void;
    /** `inventory:item:write` */
    onStatus?: (slug: string, status: Status) => void;
    /** `inventory:item:write` */
    onSuppliers?: (item: ResponseGeneralItemDTO, triggerId: string) => void;
    /** `inventory:item:delete` */
    onDelete?: (slug: string) => Promise<unknown>;
}

export function GeneralItemRowActions({ item, onEdit, onStatus, onSuppliers, onDelete }: GeneralItemRowActionsProps) {
    const [trashOpen, setTrashOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    // Close the menu first, then open the next dialog; focus returns to this row's trigger (DS-B).
    const openAfterMenuClose = useRef<(() => void) | null>(null);
    const triggerId = `general-item-row-action-${item.slug}`;

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button id={triggerId} ref={trigger} type="button" variant="outline" size="xs" className="gap-1" aria-label={`Pilih Aksi untuk ${item.sku}`}>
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
                        <DropdownMenuItem onSelect={() => { openAfterMenuClose.current = () => onEdit(item, triggerId); }}>
                            <Pencil aria-hidden="true" /> Ubah
                        </DropdownMenuItem>
                    )}
                    {onStatus && (
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger><ListChecks aria-hidden="true" /> Ubah status</DropdownMenuSubTrigger>
                            <DropdownMenuSubContent>
                                {GENERAL_ITEM_STATUS.filter((option) => option !== item.status).map((option) => (
                                    <DropdownMenuItem key={option} onSelect={() => onStatus(item.slug, option)}>
                                        {GENERAL_ITEM_STATUS_LABEL[option]}
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuSubContent>
                        </DropdownMenuSub>
                    )}
                    {onSuppliers && (
                        <DropdownMenuItem onSelect={() => { openAfterMenuClose.current = () => onSuppliers(item, triggerId); }}>
                            <Store aria-hidden="true" /> Supplier & Harga
                        </DropdownMenuItem>
                    )}
                    {onDelete && (
                        <>
                            {(onEdit || onStatus || onSuppliers) && <DropdownMenuSeparator />}
                            <DropdownMenuItem variant="destructive" onSelect={() => { openAfterMenuClose.current = () => setTrashOpen(true); }}>
                                <Trash2 aria-hidden="true" /> Pindahkan ke Sampah
                            </DropdownMenuItem>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
            {onDelete && (
                <ConfirmDialog
                    open={trashOpen}
                    onOpenChange={setTrashOpen}
                    onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus(); }}
                    title={`Pindahkan ${item.sku} ke Sampah?`}
                    description={`${item.name} hilang dari daftar dan tidak bisa dipilih di PO. Anda bisa memulihkannya dari Sampah.`}
                    confirmLabel="Pindahkan ke Sampah"
                    variant="destructive"
                    onConfirm={async () => { await onDelete(item.slug); }}
                />
            )}
        </>
    );
}
