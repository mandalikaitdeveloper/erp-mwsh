import { useId, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Label } from "@/components/ui/label";
import { apiErrorCode } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { recipeNoteText, trashRecipeOutcomeText } from "@/features/item/item-messages";
import type { ItemRowTarget } from "./table/row-actions";

/** The recipe question of an FG row. Null means the dialog asks nothing about a recipe (BR36, AC78, AC80). */
export interface TrashRecipeNote {
  lineCount: number;
  /** True for a user with `production:recipe:write`; only then the choice is offered (BR36). */
  canDelete: boolean;
}

interface ItemTrashConfirmProps {
  /** The lowercase entity name of the title: "produk" or "bahan baku". */
  noun: string;
  row: ItemRowTarget;
  recipe: TrashRecipeNote | null;
  /** Sends the Trash. A recipe delete passes the item version the row shows (BR36, AC84). */
  onTrash: (recipe?: { version: number }) => Promise<unknown>;
  onReload: () => void;
  onClose: () => void;
}

interface Notice {
  text: string;
  /** A stale version or a lost answer needs a fresh list before a retry (BR33, AC81, FS12). */
  reload: boolean;
}

/**
 * The Hapus confirm of one item (DS-O06). An FG item with a recipe adds the line count. A user with the
 * recipe write key also gets the choice "Hapus juga Resep (BOM)", unticked at the start (BR36, AC84).
 * A refused recipe delete keeps the dialog open with an Alert (AC79, AC81).
 */
export function ItemTrashConfirm({ noun, row, recipe, onTrash, onReload, onClose }: ItemTrashConfirmProps) {
  const checkboxId = useId();
  const [deleteRecipe, setDeleteRecipe] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const withRecipe = deleteRecipe && recipe?.canDelete === true;

  const handleConfirm = async () => {
    setNotice(null);
    try {
      await onTrash(withRecipe ? { version: row.version } : undefined);
    } catch (error) {
      const text = withRecipe ? trashRecipeOutcomeText(error) : undefined;
      const reload = apiErrorCode(error) === "STALE_VERSION" || classifyMutationOutcome(error) === "uncertain";
      if (text !== undefined) setNotice({ text, reload });
      // The dialog stays open on any failure; the action hook shows the toast of the other errors.
      throw error;
    }
  };

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={`Hapus ${noun} ${row.sku}?`}
      description={`"${row.name}" pindah ke Sampah. Pulihkan dari Sampah bila perlu.`}
      confirmLabel="Hapus"
      variant="destructive"
      onConfirm={handleConfirm}
    >
      {recipe !== null && (
        <div className="flex flex-col gap-3">
          <p className="text-sm">{recipeNoteText(recipe.lineCount, recipe.canDelete)}</p>
          {recipe.canDelete && (
            <div className="flex items-center gap-2">
              <Checkbox
                id={checkboxId}
                checked={deleteRecipe}
                onCheckedChange={(checked) => setDeleteRecipe(checked === true)}
              />
              <Label htmlFor={checkboxId}>Hapus juga Resep (BOM)</Label>
            </div>
          )}
          {withRecipe && <p className="text-sm text-destructive">Resep dihapus permanen.</p>}
        </div>
      )}
      {notice !== null && (
        <Alert variant="destructive" className="rounded-md">
          <AlertDescription className="flex flex-col items-start gap-2">
            <p>{notice.text}</p>
            {notice.reload && (
              <Button type="button" variant="outline" size="sm" onClick={() => { onReload(); onClose(); }}>
                Muat Ulang Daftar
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}
    </ConfirmDialog>
  );
}
