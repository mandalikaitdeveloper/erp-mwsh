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
    onEdit?: (slug: string) => void;
    onStatus?: (slug: string, status: FGStatusEnumDTO) => void;
    onResync?: (slug: string) => void;
    onDelete?: (slug: string) => Promise<void>;
    isResyncing?: boolean;
}

export function FGRowActions({ product, onEdit, onStatus, onResync, onDelete, isResyncing }: FGRowActionsProps) {
    const [deleteOpen, setDeleteOpen] = useState(false);
    const deleteRequested = useRef(false);
    const deleteOrigin = useRef<HTMLButtonElement>(null);
    const { slug, code, name, status } = product;
    const hasOtherActions = Boolean(onStatus || onResync);
    const hasMenu = hasOtherActions || Boolean(onEdit && onDelete);

    return (
        <div className="flex items-center gap-1">
            {onEdit && (
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button type="button" variant="ghost" size="icon" aria-label={`Edit Produk ${code}`} onClick={() => onEdit(slug)}>
                            <Pencil aria-hidden="true" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>Edit produk</TooltipContent>
                </Tooltip>
            )}
            {hasMenu && (
                <DropdownMenu>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <DropdownMenuTrigger asChild>
                                <Button ref={deleteOrigin} type="button" variant="ghost" size="icon" aria-label={`Aksi Lainnya untuk ${code}`}>
                                    <Ellipsis aria-hidden="true" />
                                </Button>
                            </DropdownMenuTrigger>
                        </TooltipTrigger>
                        <TooltipContent>Aksi lainnya</TooltipContent>
                    </Tooltip>
                    <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
                        if (!deleteRequested.current) return;
                        event.preventDefault();
                        deleteRequested.current = false;
                        setDeleteOpen(true);
                    }}>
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
                                {hasOtherActions && <DropdownMenuSeparator />}
                                <DropdownMenuItem variant="destructive" onSelect={() => { deleteRequested.current = true; }}>
                                    <Trash2 aria-hidden="true" /> Hapus Produk
                                </DropdownMenuItem>
                            </>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
            {onDelete && !hasMenu && (
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button ref={deleteOrigin} type="button" variant="ghost" size="icon"
                            aria-label={`Hapus Produk ${code}`} onClick={() => setDeleteOpen(true)}>
                            <Trash2 aria-hidden="true" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>Hapus produk</TooltipContent>
                </Tooltip>
            )}
            {onDelete && (
                <ConfirmDialog
                    open={deleteOpen}
                    onOpenChange={setDeleteOpen}
                    onCloseAutoFocus={(event) => {
                        event.preventDefault();
                        deleteOrigin.current?.focus();
                    }}
                    title={`Hapus Produk ${code}?`}
                    description={`Produk ${name} akan dipindahkan ke Sampah.`}
                    confirmLabel="Hapus"
                    variant="destructive"
                    onConfirm={() => onDelete(slug)}
                />
            )}
        </div>
    );
}
