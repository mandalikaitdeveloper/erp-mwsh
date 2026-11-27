import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { handleApiFormError } from "@/lib/utils/error";
import { useItemCategories } from "../../category/use-item-categories";
import { ITEM_STATUS_OPTIONS } from "../../components/item-labels";
import { STALE_VERSION_MESSAGE } from "../../item-messages";
import {
  RmItemFormSchema, toRmItemFormValues, toRmItemRequest, toRmItemUpdateRequest, type RmItemFormValues,
} from "../rm-item-form.schema";
import { useFormRmItem } from "../use.rm";

const SKU_TAKEN_MESSAGE = "SKU sudah dipakai item lain";

interface RmItemFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The item to edit, or null to create one. The type is fixed to RM (BR1). */
  item: ResponseItemDTO | null;
}

/** The RM create and edit dialog (ui.md → RM create and edit dialog). The form mounts with the dialog. */
export function RmItemFormDialog({ open, onOpenChange, item }: RmItemFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <RmItemForm item={item} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function RmItemForm({ item, onClose }: { item: ResponseItemDTO | null; onClose: () => void }) {
  const { create, update } = useFormRmItem();
  // D12 / F-1: the row and its version are taken once, at open. A newer version in a later render is not used.
  const [loadedItem] = useState(item);
  const [unitSearch, setUnitSearch] = useState("");
  const units = useUnitSelector({ take: 100, search: unitSearch || undefined });
  const [categorySearch, setCategorySearch] = useState("");
  const categories = useItemCategories(categorySearch);
  const [formMessage, setFormMessage] = useState<string | null>(null);

  const form = useForm<RmItemFormValues>({
    resolver: zodResolver(RmItemFormSchema),
    defaultValues: toRmItemFormValues(item),
  });

  const pending = create.isPending || update.isPending;
  const categoryOptions = (categories.data ?? []).map((category) => ({ value: category.name, label: category.name }));
  const unitOptions = (units.data?.items ?? []).map((unit) => ({ value: unit.name, label: unit.name }));

  // 409 SKU_TAKEN and 422 details name a field; 409 STALE_VERSION keeps the dialog open with a message (AC20a).
  const showSubmitError = (error: unknown) => {
    if (apiErrorCode(error) === "SKU_TAKEN") {
      form.setError("sku", { type: "server", message: error instanceof ApiClientError ? error.message : SKU_TAKEN_MESSAGE });
      return;
    }
    if (apiErrorCode(error) === "STALE_VERSION") {
      setFormMessage(STALE_VERSION_MESSAGE);
      return;
    }
    if (handleApiFormError(error, form.setError, { onUnmappedIssue: setFormMessage })) return;
    setFormMessage(error instanceof ApiClientError ? error.message : "Gagal menyimpan item.");
  };

  // F-1: a second submit before the next render sends nothing (the mutation pending state updates too late).
  const onSubmit = useSingleFlight(async (values: RmItemFormValues) => {
    setFormMessage(null);
    try {
      if (loadedItem) {
        await update.mutateAsync({ id: loadedItem.id, body: toRmItemUpdateRequest(values, loadedItem.version) });
      } else {
        await create.mutateAsync(toRmItemRequest(values));
      }
      onClose();
    } catch (error) {
      showSubmitError(error);
    }
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{item ? "Edit Raw Material" : "Tambah Raw Material"}</DialogTitle>
        <DialogDescription>Data bahan baku. SKU harus unik di semua item.</DialogDescription>
      </DialogHeader>
      <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <InputForm name="sku" control={form.control} label="SKU" readOnly={item !== null} />
          <InputForm name="name" control={form.control} label="Nama" />
          <EnhancedCreatableCombobox
            name="category"
            label="Kategori"
            placeholder="Pilih atau buat baru"
            options={categoryOptions}
            isLoading={categories.isLoading}
            isError={categories.isError}
            refetch={categories.refetch}
            onSearchChange={setCategorySearch}
            required
          />
          <EnhancedCreatableCombobox
            name="unit"
            label="Satuan"
            placeholder="Pilih atau buat baru"
            options={unitOptions}
            isLoading={units.isLoading}
            isError={units.isError}
            refetch={units.refetch}
            onSearchChange={setUnitSearch}
            required
          />
          <SelectForm name="status" control={form.control} label="Status" options={[...ITEM_STATUS_OPTIONS]} />
          <TextareaForm name="description" control={form.control} label="Deskripsi" />
          <InputForm name="min_stock" control={form.control} label="Min Stock" inputMode="decimal" />
          <CheckboxForm name="is_others" control={form.control} label="Others" />
        </div>
        {formMessage && <p role="alert" className="text-sm text-destructive">{formMessage}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Batal</Button>
          <Button type="submit" disabled={pending}>{pending ? "Menyimpan..." : "Simpan"}</Button>
        </DialogFooter>
      </Form>
    </>
  );
}
