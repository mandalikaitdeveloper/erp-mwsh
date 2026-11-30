import type { Control } from "react-hook-form";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ITEM_GENDER_OPTIONS, ITEM_STATUS_OPTIONS } from "@/features/item/components/item-labels";
import { SIZE_NOT_FOUND_MESSAGE } from "@/features/item/item-messages";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import type { FgBuilderFormValues } from "../builder.schema";

// BR9: a new size is a whole number above 0. The same rule as the schema of builder.schema.ts (sizeText).
const isNewSize = (text: string) => /^\d+$/.test(text.trim()) && Number(text.trim()) > 0;

interface FgBuilderStepDetailProps {
  control: Control<FgBuilderFormValues>;
}

/** Step Detail: Ukuran, Gender, Others, Status and Deskripsi. Ukuran takes a new whole number above 0 (BR9). */
export function FgBuilderStepDetail({ control }: FgBuilderStepDetailProps) {
  const sizes = useSizeSelector();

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
        canCreate={isNewSize}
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
      <SelectForm name="status" control={control} label="Status" options={[...ITEM_STATUS_OPTIONS]} />
      <TextareaForm name="description" control={control} label="Deskripsi" />
    </section>
  );
}
