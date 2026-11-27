import { useRef } from "react";
import { Ellipsis, History, Pencil, RefreshCw, Trash2 } from "lucide-react";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export type ItemRowTarget = Pick<ResponseItemDTO, "id" | "sku" | "name">;

export interface ItemRowActionsProps {
  row: ResponseItemDTO;
  isTrash: boolean;
  canWrite: boolean;
  canDelete: boolean;
  /** Opens the edit dialog of the row. Absent when the row has no Edit action (FG in plan 1, Sampah). */
  onEdit?: (row: ResponseItemDTO) => void;
  /** Opens the status dialog for this one item (BR26). Used in the main views only. */
  onChangeStatus: (row: ItemRowTarget) => void;
  onTrash: (row: ItemRowTarget) => void;
  onRestore: (row: ItemRowTarget) => void;
  /** Permanent delete of one item in Sampah (BR26, AC28). */
  onDeletePermanent: (row: ItemRowTarget) => void;
}

/**
 * One row menu. Ubah when the list has Edit, Ubah Status in the main views, Hapus in the main views,
 * Pulihkan and Hapus Permanen in Sampah. The action opens after the menu closes.
 */
export function ItemRowActions({
  row, isTrash, canWrite, canDelete, onEdit, onChangeStatus, onTrash, onRestore, onDeletePermanent,
}: ItemRowActionsProps) {
  const afterMenuClose = useRef<(() => void) | null>(null);
  const canChangeStatus = canWrite && !isTrash;
  if (!canDelete && !onEdit && !canChangeStatus) return null;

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
        {onEdit && (
          <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => onEdit(row); }}>
            <Pencil aria-hidden="true" /> Ubah
          </DropdownMenuItem>
        )}
        {canChangeStatus && (
          <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => onChangeStatus(row); }}>
            <RefreshCw aria-hidden="true" /> Ubah Status
          </DropdownMenuItem>
        )}
        {canDelete && (isTrash ? (
          <>
            <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => onRestore(row); }}>
              <History aria-hidden="true" /> Pulihkan
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => { afterMenuClose.current = () => onDeletePermanent(row); }}>
              <Trash2 aria-hidden="true" /> Hapus Permanen
            </DropdownMenuItem>
          </>
        ) : (
          <DropdownMenuItem variant="destructive" onSelect={() => { afterMenuClose.current = () => onTrash(row); }}>
            <Trash2 aria-hidden="true" /> Hapus
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
