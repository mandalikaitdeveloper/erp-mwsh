import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Button } from "@/components/ui/button";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { handleApiFormError } from "@/lib/utils/error";
import { useItemCategories } from "../../category/use-item-categories";
import { ITEM_STATUS_OPTIONS } from "../../components/item-labels";
import { ItemPanelGuardDialogs } from "../../components/item-panel-guard-dialogs";
import { STALE_VERSION_MESSAGE } from "../../item-messages";
import { useItemPanelGuard } from "../../use-item-panel-guard";
import {
  RmItemFormSchema, toRmItemFormValues, toRmItemRequest, toRmItemUpdateRequest, type RmItemFormValues,
} from "../rm-item-form.schema";
import { useFormRmItem } from "../use.rm";

const SKU_TAKEN_MESSAGE = "SKU sudah dipakai item lain";
const DISCARD_DESCRIPTION = "Perubahan pada bahan baku belum disimpan.";

interface RmItemFormSheetProps {
  /** The item to edit, or null to create one. The type is fixed to RM (BR1). */
  item: ResponseItemDTO | null;
  /** Closes the panel after a save or on a confirmed close. The panel asks first when it has changes. */
  onClose: () => void;
}

/**
 * The RM create and edit side panel (ui.md → RM create and edit side panel, DS-F04). One column; the
 * finishing action is "Tambah" (create) or "Simpan" (edit). The panel asks before it drops changes (DS-O05).
 */
export function RmItemFormSheet({ item, onClose }: RmItemFormSheetProps) {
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
  const guard = useItemPanelGuard({ dirty: form.formState.isDirty, onClose });

  const pending = create.isPending || update.isPending;
  const title = loadedItem ? `Ubah Bahan Baku ${loadedItem.sku}` : "Tambah Bahan Baku";
  const saveLabel = loadedItem ? "Simpan" : "Tambah";
  const categoryOptions = (categories.data ?? []).map((category) => ({ value: category.name, label: category.name }));
  const unitOptions = (units.data?.items ?? []).map((unit) => ({ value: unit.name, label: unit.name }));

  // 409 SKU_TAKEN and 422 details name a field; 409 STALE_VERSION keeps the panel open with a message (AC20a).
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
      // The save is ours: the guard must not ask about the data it just saved.
      guard.allowLeave();
      onClose();
    } catch (error) {
      showSubmitError(error);
    }
  });

  return (
    <>
      <Sheet open onOpenChange={(open) => { if (!open) guard.requestClose(); }}>
        <SheetContent className="sm:max-w-md">
          <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col">
            <SheetHeader>
              <SheetTitle>{title}</SheetTitle>
            </SheetHeader>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
              {loadedItem ? (
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-medium text-foreground">SKU</span>
                  <span className="break-words text-sm text-foreground">{loadedItem.sku}</span>
                </div>
              ) : (
                <InputForm name="sku" control={form.control} label="SKU" required />
              )}
              <InputForm name="name" control={form.control} label="Nama" required />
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
              {formMessage && <p role="alert" className="text-sm text-destructive">{formMessage}</p>}
            </div>

            <SheetFooter className="flex-row justify-end">
              <Button type="button" variant="outline" disabled={pending} onClick={guard.requestClose}>Batal</Button>
              <Button type="submit" variant="success" disabled={pending}>
                {pending ? "Menyimpan..." : saveLabel}
              </Button>
            </SheetFooter>
          </Form>
        </SheetContent>
      </Sheet>

      <ItemPanelGuardDialogs guard={guard} discardDescription={DISCARD_DESCRIPTION} />
    </>
  );
}
