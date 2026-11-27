import { useRef } from "react";
import { Ellipsis, History, Trash2 } from "lucide-react";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export type ItemRowTarget = Pick<ResponseItemDTO, "id" | "sku" | "name">;

export interface ItemRowActionsProps {
  row: ItemRowTarget;
  isTrash: boolean;
  canDelete: boolean;
  onTrash: (row: ItemRowTarget) => void;
  onRestore: (row: ItemRowTarget) => void;
}

/** One row menu. Hapus in the main views, Pulihkan in Sampah. The action opens after the menu closes. */
export function ItemRowActions({ row, isTrash, canDelete, onTrash, onRestore }: ItemRowActionsProps) {
  const afterMenuClose = useRef<(() => void) | null>(null);
  if (!canDelete) return null;

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" aria-label={`Pilih Aksi untuk ${row.name}`}>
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
        {isTrash ? (
          <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => onRestore(row); }}>
            <History aria-hidden="true" /> Pulihkan
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem variant="destructive" onSelect={() => { afterMenuClose.current = () => onTrash(row); }}>
            <Trash2 aria-hidden="true" /> Hapus
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
