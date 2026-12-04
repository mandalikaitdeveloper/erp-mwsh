import { useRef } from "react";
import { Ellipsis, History, Pencil, RefreshCw, Trash2 } from "lucide-react";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** The row fields of a row action. The Hapus confirm reads the recipe line count and the version (BR36). */
export type ItemRowTarget = Pick<ResponseItemDTO, "id" | "sku" | "name" | "version" | "recipe_line_count">;

export interface ItemRowActionsProps {
  row: ResponseItemDTO;
  isTrash: boolean;
  canWrite: boolean;
  canDelete: boolean;
  /** Opens the edit flow of the row. Absent when the row has no edit action (Sampah). */
  onEdit?: (row: ResponseItemDTO) => void;
  /** Menu label of the edit action, such as "Ubah Produk" (DS-G04). */
  editLabel: string;
  /** Opens the mass-edit side panel for this one item (BR26). Used in the main views only. */
  onChangeStatus: (row: ItemRowTarget) => void;
  onTrash: (row: ItemRowTarget) => void;
  /** Restores one item from Sampah at once; a reversible action needs no confirmation (DS-M03). */
  onRestore: (row: ItemRowTarget) => void;
  /** Permanent delete of one item in Sampah (BR26, AC28). */
  onDeletePermanent: (row: ItemRowTarget) => void;
}

/**
 * One row menu, in this order: the edit action and Ubah Status (main views), a separator, then the
 * destructive action last. Sampah shows Pulihkan, a separator, and Hapus Permanen. The confirmed action
 * runs after the menu closes.
 */
export function ItemRowActions({
  row, isTrash, canWrite, canDelete, onEdit, editLabel, onChangeStatus, onTrash, onRestore, onDeletePermanent,
}: ItemRowActionsProps) {
  const afterMenuClose = useRef<(() => void) | null>(null);
  const canChangeStatus = canWrite && !isTrash;
  if (!canDelete && !onEdit && !canChangeStatus) return null;
  const hasActionAbove = Boolean(onEdit) || canChangeStatus;

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" aria-label={`Pilih aksi untuk ${row.sku}`}>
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
            <Pencil aria-hidden="true" /> {editLabel}
          </DropdownMenuItem>
        )}
        {canChangeStatus && (
          <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => onChangeStatus(row); }}>
            <RefreshCw aria-hidden="true" /> Ubah Status
          </DropdownMenuItem>
        )}
        {canDelete && isTrash && (
          <>
            <DropdownMenuItem onSelect={() => onRestore(row)}>
              <History aria-hidden="true" /> Pulihkan
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => { afterMenuClose.current = () => onDeletePermanent(row); }}>
              <Trash2 aria-hidden="true" /> Hapus Permanen
            </DropdownMenuItem>
          </>
        )}
        {canDelete && !isTrash && (
          <>
            {hasActionAbove && <DropdownMenuSeparator />}
            <DropdownMenuItem variant="destructive" onSelect={() => { afterMenuClose.current = () => onTrash(row); }}>
              <Trash2 aria-hidden="true" /> Hapus
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
