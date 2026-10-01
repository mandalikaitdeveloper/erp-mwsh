import { useFormContext } from "react-hook-form";
import { SupplierFormSection } from "./supplier-form-section";
import type { FGBuilderFormValues } from "../builder.schema";

export function StepMaterials() {
  const form = useFormContext<FGBuilderFormValues>();

  const createPairedRM = form.watch("create_paired_rm");
  const items = form.watch("recipe.items") || [];

  return (
    <div className="space-y-8 py-4 max-w-4xl mx-auto">
      {createPairedRM && (
        <div className="bg-card border border-border p-4 rounded-lg">
          <h3 className="text-lg font-semibold mb-1">
            Material: {form.watch("fg.name") || "RM Pasangan"}
          </h3>
          <p className="text-xs text-muted-foreground mb-4">
            Ini adalah raw material pasangan yang akan dibuat otomatis. Tambahkan supplier bila ada.
          </p>
          <SupplierFormSection name="paired_rm_suppliers" label="Supplier RM Pasangan" />
        </div>
      )}

      {items.map((item, index) => {
        if (item.mode !== "NEW") return null;

        const rmName = item.rm?.name || `Material Baru #${index + 1}`;
        return (
          <div key={`new-rm-${index}`} className="bg-card border border-border p-4 rounded-lg">
            <h3 className="text-lg font-semibold mb-1">Material: {rmName}</h3>
            <p className="text-xs text-muted-foreground mb-4">
              Bahan baku ini belum ada di sistem dan akan dibuat baru. Tambahkan supplier untuk pembelian.
            </p>
            <SupplierFormSection
              name={`recipe.items.${index}.rm.suppliers`}
              label={`Supplier untuk ${rmName}`}
            />
          </div>
        );
      })}

      {!createPairedRM && items.every((i) => i.mode !== "NEW") && (
        <div className="p-8 text-center text-sm text-muted-foreground border-2 border-dashed border-border rounded-lg">
          Tidak ada material baru yang memerlukan setup supplier.
        </div>
      )}
    </div>
  );
}
