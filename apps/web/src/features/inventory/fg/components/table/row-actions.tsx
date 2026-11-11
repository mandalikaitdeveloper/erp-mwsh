import { useRef, useState } from "react";
import { Ellipsis, ListChecks, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { FG_STATUS, type FGStatusEnumDTO } from "@erp/shared";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ResponseFGDTO } from "../../fg.schema";
import { FG_STATUS_LABEL } from "../../fg.labels";

export interface FGRowActionsProps {
    product: Pick<ResponseFGDTO, "slug" | "code" | "name" | "status">;
    onEdit?: (slug: string, triggerId: string) => void;
    onStatus?: (slug: string, status: FGStatusEnumDTO) => void;
    onResync?: (slug: string) => void;
    onDelete?: (slug: string) => Promise<void>;
    isResyncing?: boolean;
}

export function FGRowActions({ product, onEdit, onStatus, onResync, onDelete, isResyncing }: FGRowActionsProps) {
    const [deleteOpen, setDeleteOpen] = useState(false);
    const actionTrigger = useRef<HTMLButtonElement>(null);
    const openAfterMenuClose = useRef<(() => void) | null>(null);
    const { slug, code, name, status } = product;
    const triggerId = `fg-row-action-${slug}`;

    return (
        <>
            <DropdownMenu>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <DropdownMenuTrigger asChild>
                            <Button id={triggerId} ref={actionTrigger} type="button" variant="ghost" size="icon" aria-label={`Pilih Aksi untuk ${code}`}>
                                <Ellipsis aria-hidden="true" />
                            </Button>
                        </DropdownMenuTrigger>
                    </TooltipTrigger>
                    <TooltipContent>Pilih aksi</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
                    const openDialog = openAfterMenuClose.current;
                    if (!openDialog) return;
                    event.preventDefault();
                    openAfterMenuClose.current = null;
                    openDialog();
                }}>
                    {onEdit && (
                        <DropdownMenuItem onSelect={() => {
                            openAfterMenuClose.current = () => onEdit(slug, triggerId);
                        }}>
                            <Pencil aria-hidden="true" /> Edit Produk
                        </DropdownMenuItem>
                    )}
                    {onStatus && (
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger>
                                <ListChecks aria-hidden="true" />
                                Ubah Status
                            </DropdownMenuSubTrigger>
                            <DropdownMenuSubContent>
                                {FG_STATUS.filter((option) => option !== status).map((option) => (
                                    <DropdownMenuItem key={option} onSelect={() => onStatus(slug, option)}>
                                        {FG_STATUS_LABEL[option]}
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuSubContent>
                        </DropdownMenuSub>
                    )}
                    {onResync && (
                        <DropdownMenuItem disabled={isResyncing} onSelect={() => onResync(slug)}>
                            <RefreshCw aria-hidden="true" /> Sinkronkan Sheet
                        </DropdownMenuItem>
                    )}
                    {onDelete && (
                        <>
                            {(onEdit || onStatus || onResync) && <DropdownMenuSeparator />}
                            <DropdownMenuItem variant="destructive" onSelect={() => {
                                openAfterMenuClose.current = () => setDeleteOpen(true);
                            }}>
                                <Trash2 aria-hidden="true" /> Hapus Produk
                            </DropdownMenuItem>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
            {onDelete && (
                <ConfirmDialog
                    open={deleteOpen}
                    onOpenChange={setDeleteOpen}
                    onCloseAutoFocus={(event) => {
                        event.preventDefault();
                        actionTrigger.current?.focus();
                    }}
                    title={`Hapus Produk ${code}?`}
                    description={`Produk ${name} akan dipindahkan ke Sampah.`}
                    confirmLabel="Hapus"
                    variant="destructive"
                    onConfirm={() => onDelete(slug)}
                />
            )}
        </>
    );
}
