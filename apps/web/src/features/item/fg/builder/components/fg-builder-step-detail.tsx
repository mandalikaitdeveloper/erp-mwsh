import { useWatch, type Control } from "react-hook-form";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ITEM_GENDER_OPTIONS, ITEM_STATUS_OPTIONS } from "@/features/item/components/item-labels";
import { SIZE_NOT_FOUND_MESSAGE } from "@/features/item/item-messages";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { isFgSizeText, type FgBuilderFormValues } from "../builder.schema";

// BR9: the combobox passes the raw typed text; the schema trims it first, so the rule trims too.
const canCreateSize = (text: string) => isFgSizeText(text.trim());

interface FgBuilderStepDetailProps {
  control: Control<FgBuilderFormValues>;
}

/** Step Detail: Ukuran, Gender, Others, Status and Deskripsi. Ukuran takes a new whole number above 0 (BR9). */
export function FgBuilderStepDetail({ control }: FgBuilderStepDetailProps) {
  const sizes = useSizeSelector();
  // BR2: only a purchasable FG holds the flag. The converter sends false while the setting is off.
  const planned = useWatch({ control, name: "plan_purchase" }) === true;

  return (
    <section aria-label="Detail" className="grid grid-cols-1 gap-4">
      <EnhancedCreatableCombobox
        name="size"
        label="Ukuran"
        placeholder="Pilih atau buat baru"
        options={sizes.options}
        isLoading={sizes.isLoading}
        isError={sizes.isError}
        refetch={sizes.refetch}
        canCreate={canCreateSize}
        emptyText={SIZE_NOT_FOUND_MESSAGE}
        required
      />
      <SelectForm
        name="gender"
        control={control}
        label="Gender"
        placeholder="Pilih gender"
        options={[...ITEM_GENDER_OPTIONS]}
        required
      />
      <CheckboxForm name="is_others" control={control} label="Others" />
      {planned && (
        <div className="flex flex-col gap-1">
          <CheckboxForm name="special_test_required" control={control} label="Wajib uji khusus" />
          <p className="text-xs text-muted-foreground">QC wajib mencatat uji khusus saat Cek Kualitas item ini.</p>
        </div>
      )}
      <SelectForm name="status" control={control} label="Status" options={[...ITEM_STATUS_OPTIONS]} />
      <TextareaForm name="description" control={control} label="Deskripsi" />
    </section>
  );
}
