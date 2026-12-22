import { useId, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { Checkbox } from "@/components/ui/checkbox";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Label } from "@/components/ui/label";
import type { ResponseItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import { ItemSupplierSection } from "@/features/item/components/item-supplier-section";
import type { FgBuilderFormValues } from "../builder.schema";

interface FgBuilderStepPembelianProps {
  /** false: the section is read-only and the setting stays on, because the stored rows stay (BR8). */
  canEditSuppliers: boolean;
  /** The rows the item holds, for the picker when the supplier list does not hold them. */
  loadedSuppliers?: readonly ResponseItemSupplierDTO[];
}

/** Step Pembelian: the setting "Rencanakan Pembelian" and, while it is on, the supplier cards (ui.md). */
export function FgBuilderStepPembelian({ canEditSuppliers, loadedSuppliers }: FgBuilderStepPembelianProps) {
  const form = useFormContext<FgBuilderFormValues>();
  const planned = useWatch({ control: form.control, name: "plan_purchase" }) ?? false;
  const rows = useWatch({ control: form.control, name: "suppliers" }) ?? [];
  const [askOff, setAskOff] = useState(false);
  const checkboxId = useId();
  const helperId = useId();

  // Turning the setting off with rows asks first (ui.md, BR6). Without rows it turns off at once.
  const changePlanned = (on: boolean) => {
    if (!on && rows.length > 0) {
      setAskOff(true);
      return;
    }
    form.setValue("plan_purchase", on, { shouldDirty: true });
    // BR2: turning the setting off clears "Wajib uji khusus", so turning it on again starts unticked.
    if (!on) form.setValue("special_test_required", false, { shouldDirty: true });
  };

  // "Matikan" clears the rows. "Simpan" then sends the setting off and an empty list in one edit (BR6, AC11).
  const turnOff = () => {
    form.setValue("suppliers", [], { shouldDirty: true });
    form.setValue("plan_purchase", false, { shouldDirty: true });
    form.setValue("special_test_required", false, { shouldDirty: true });
  };

  return (
    <section aria-label="Pembelian" className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <Checkbox
          id={checkboxId}
          aria-describedby={helperId}
          checked={planned}
          // A read-only section cannot drop its stored rows, so the setting cannot go off (BR6, BR8).
          disabled={!canEditSuppliers && planned}
          onCheckedChange={(checked) => changePlanned(checked === true)}
          className="mt-0.5"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={checkboxId}>Rencanakan Pembelian</Label>
          <p id={helperId} className="text-xs text-muted-foreground">
            Produk ini dibeli dari supplier dan masuk perencanaan Rekomendasi RM.
          </p>
        </div>
      </div>
      {planned && (
        // BR2: only a purchasable FG holds the flag. The converter sends false while the setting is off.
        <div className="flex flex-col gap-1">
          <CheckboxForm name="special_test_required" control={form.control} label="Wajib uji khusus" />
          <p className="text-xs text-muted-foreground">QC wajib mencatat uji khusus saat Cek Kualitas item ini.</p>
        </div>
      )}
      {planned && <ItemSupplierSection canEditSuppliers={canEditSuppliers} loadedSuppliers={loadedSuppliers} />}
      <ConfirmDialog
        open={askOff}
        onOpenChange={setAskOff}
        title="Matikan Rencanakan Pembelian?"
        description={`${rows.length} supplier dihapus dari produk ini saat disimpan.`}
        confirmLabel="Matikan"
        cancelLabel="Batal"
        variant="destructive"
        onConfirm={turnOff}
      />
    </section>
  );
}
