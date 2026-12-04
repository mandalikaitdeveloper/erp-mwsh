import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { useActionRecipe } from "../use.recipe";

export type DeleteRecipeTarget = { item_id: string; sku: string; name: string };

type Props = {
  item: DeleteRecipeTarget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Confirms the delete of one recipe; the FG item stays (BR10, DS-O06, DS-W04). The dialog stays open on a failure. */
export function DeleteRecipeDialog({ item, open, onOpenChange }: Props) {
  const { destroy } = useActionRecipe();
  const uncertain = destroy.error !== null && classifyMutationOutcome(destroy.error) === "uncertain";

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Hapus resep ${item.sku}?`}
      description="Semua baris bahan resep ini dihapus. Produknya tetap ada."
      confirmLabel="Hapus"
      cancelLabel="Batal"
      variant="destructive"
      isPending={destroy.isPending}
      onConfirm={async () => {
        await destroy.mutateAsync({ itemId: item.item_id, sku: item.sku });
      }}
    >
      {uncertain && (
        <MutationOutcomeNotice
          title="Status penghapusan belum pasti"
          description="Daftar resep sudah dimuat ulang. Periksa resep sebelum mengulang hapus."
        />
      )}
    </ConfirmDialog>
  );
}
