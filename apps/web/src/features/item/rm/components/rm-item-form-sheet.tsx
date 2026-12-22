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
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useRmIssuanceEnabled } from "@/features/auth/use.auth";
import { usePermissions } from "@/features/auth/use.permissions";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { PERMISSIONS } from "@/shared/permissions";
import { handleApiFormError } from "@/lib/utils/error";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { ItemUnitConversionField, ItemUnitField } from "@/features/item/components/item-unit-conversion-field";
import { ITEM_STATUS_OPTIONS } from "@/features/item/components/item-labels";
import { ItemPanelGuardDialogs, ItemUncertainCloseDialog } from "@/features/item/components/item-panel-guard-dialogs";
import {
  FAILED_SAVE_MESSAGE, RELOAD_FAILED_MESSAGE, SKU_TAKEN_MESSAGE, SKU_TAKEN_UNCERTAIN_MESSAGE,
  staleVersionMessage, UNCERTAIN_MESSAGE, UNCERTAIN_TITLE, type ItemSaveOutcome, itemSaveFailure, unitInRecipeLineText,
} from "@/features/item/item-messages";
import { useCheckItemData } from "@/features/item/use-check-item-data";
import { savedRefreshFailedMessage } from "@/features/item/item-refresh-notice";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import {
  RmItemFormSchema, toRmItemFormValues, toRmItemRequest, toRmItemUpdateRequest, type RmItemFormValues,
} from "../rm-item-form.schema";
import { useFormRmItem } from "../use.rm";
import { ItemSupplierSection } from "@/features/item/components/item-supplier-section";
import { canEditItemSuppliers } from "@/features/item/item-supplier-form";

const DISCARD_DESCRIPTION = "Perubahan pada bahan baku belum disimpan.";
const IDLE: ItemSaveOutcome = { status: "idle" };

interface RmItemFormSheetProps {
  /** The item to edit, or null to create one. The type is fixed to RM (BR1). */
  item: ResponseItemDTO | null;
  /** Closes the panel after a save or on a confirmed close. The panel asks first when it has changes. */
  onClose: () => void;
  /** Reports a confirmed save whose list refetch failed; the list container shows the notice (DS-M07). */
  onSavedRefreshFailed: (message: string) => void;
}

/**
 * The RM create and edit side panel (ui.md → RM create and edit side panel, DS-F04). One column; the
 * finishing action is "Tambah" (create) or "Simpan" (edit). The panel asks before it drops changes (DS-O05).
 * A lost save answer keeps the panel read-only until "Kirim Ulang" or a close (DS-M07).
 */
export function RmItemFormSheet({ item, onClose, onSavedRefreshFailed }: RmItemFormSheetProps) {
  const { create, update, reload, refreshAfterSave } = useFormRmItem();
  // D12 / F-1: the row and its version are taken at open. A newer version in a later render is not used.
  // Only Muat Ulang after a stale version replaces them.
  const [loadedItem, setLoadedItem] = useState(item);
  const [unitSearch, setUnitSearch] = useState("");
  const units = useUnitSelector({ take: 100, search: unitSearch || undefined });
  const [categorySearch, setCategorySearch] = useState("");
  const categories = useItemCategories(categorySearch);
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ItemSaveOutcome>(IDLE);
  const [askUncertainClose, setAskUncertainClose] = useState(false);
  const checkData = useCheckItemData("rm");
  const canReadItems = usePermissions().has(PERMISSIONS.item.rmRead);
  // BR5: the Others checkbox shows only while RM Issuance is on. While it is hidden, the save sends the loaded value (see `send`).
  const showOthers = useRmIssuanceEnabled();

  const form = useForm<RmItemFormValues>({
    resolver: zodResolver(RmItemFormSchema),
    defaultValues: toRmItemFormValues(item),
  });
  // F-3: an uncertain save keeps the guard on, even with no changed field, so Back asks first (DS-M07, DS-O05).
  const uncertain = outcome.status === "uncertain";
  const guard = usePanelGuard({ dirty: form.formState.isDirty || uncertain, onClose });

  const pending = create.isPending || update.isPending;
  const canEditSuppliers = canEditItemSuppliers(loadedItem);
  const title = loadedItem ? `Ubah Bahan Baku ${loadedItem.sku}` : "Tambah Bahan Baku";
  const saveLabel = loadedItem ? "Simpan" : "Tambah";
  const categoryOptions = (categories.data ?? []).map((category) => ({ value: category.name, label: category.name }));
  const unitOptions = (units.data?.items ?? []).map((unit) => ({ value: unit.name, label: unit.name }));

  // A close while the save outcome is uncertain asks first. Other closes follow the unsaved-changes guard.
  const closePanel = () => {
    if (uncertain) {
      setAskUncertainClose(true);
      return;
    }
    guard.requestClose();
  };

  // 409 SKU_TAKEN and 422 details name a field. A resend that answers SKU_TAKEN stays uncertain (DS-M07).
  const showSubmitError = (error: unknown, resend: boolean) => {
    const failure = itemSaveFailure(error);
    if (failure === "uncertain") {
      setOutcome({ status: "uncertain", skuTaken: false });
      return;
    }
    if (failure === "stale") {
      setOutcome({ status: "stale", resend });
      return;
    }
    if (failure === "sku-taken" && resend) {
      setOutcome({ status: "uncertain", skuTaken: true });
      return;
    }
    setOutcome(IDLE);
    if (failure === "sku-taken") {
      form.setError("sku", { type: "server", message: SKU_TAKEN_MESSAGE });
      return;
    }
    const unitInRecipeLine = unitInRecipeLineText(error);
    if (unitInRecipeLine !== undefined) {
      setFormMessage(unitInRecipeLine);
      return;
    }
    if (handleApiFormError(error, form.setError, { onUnmappedIssue: setFormMessage })) return;
    setFormMessage(FAILED_SAVE_MESSAGE);
  };

  // F-1: a second submit before the next render sends nothing (the mutation pending state updates too late).
  // A resend sends the same payload and version: the server decides whether the first send saved (DS-M07).
  const send = useSingleFlight(async (formValues: RmItemFormValues, resend: boolean) => {
    // BR5: while the checkbox is hidden, the save sends the loaded Others, not a value the user changed before the flag turned false.
    const input = showOthers ? formValues : { ...formValues, is_others: loadedItem?.is_others ?? false };
    setFormMessage(null);
    try {
      if (loadedItem) {
        await update.mutateAsync({
          id: loadedItem.id,
          body: toRmItemUpdateRequest(input, loadedItem.version, canEditSuppliers),
        });
      } else {
        await create.mutateAsync(toRmItemRequest(input, canEditSuppliers));
      }
      // The save is confirmed. A failed list refetch goes to the list as a notice, never as an error toast (DS-M07).
      const refreshed = await refreshAfterSave();
      if (!refreshed) {
        onSavedRefreshFailed(savedRefreshFailedMessage("Bahan baku", loadedItem ? loadedItem.sku : input.sku));
      }
      // The save is ours: the guard must not ask about the data it just saved.
      guard.allowLeave();
      onClose();
    } catch (error) {
      showSubmitError(error, resend);
    }
  });

  const reloadItem = async () => {
    if (!loadedItem) return;
    try {
      // F-1: the form shows the reloaded values, so the next save sends what the user sees with the reloaded version.
      const fresh = await reload(loadedItem.id);
      setLoadedItem(fresh);
      form.reset(toRmItemFormValues(fresh));
      setOutcome(IDLE);
    } catch {
      setFormMessage(RELOAD_FAILED_MESSAGE);
    }
  };

  // The SKU of the item: the saved one on edit, the typed one on create. Its list opens from Periksa Data.
  const checkSku = loadedItem ? loadedItem.sku : form.getValues("sku");
  const openCheck = () => {
    guard.allowLeave();
    onClose();
    checkData(checkSku);
  };

  return (
    <>
      <Sheet open onOpenChange={(open) => { if (!open) closePanel(); }}>
        <SheetContent className="sm:max-w-md">
          <Form methods={form} noValidate onSubmit={form.handleSubmit((values) => send(values, false))} className="flex min-h-0 flex-1 flex-col">
            <SheetHeader>
              <SheetTitle>{title}</SheetTitle>
            </SheetHeader>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
              {uncertain && (
                <MutationOutcomeNotice
                  title={UNCERTAIN_TITLE}
                  description={outcome.status === "uncertain" && outcome.skuTaken ? SKU_TAKEN_UNCERTAIN_MESSAGE : UNCERTAIN_MESSAGE}
                  actionLabel={canReadItems ? "Periksa Data" : undefined}
                  onAction={openCheck}
                />
              )}
              {outcome.status === "stale" && (
                <div role="alert" className="flex flex-col items-start gap-3 text-sm text-destructive">
                  <p>{staleVersionMessage(outcome.resend)}</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => void reloadItem()}>Muat Ulang</Button>
                </div>
              )}
              {/* F2-2: no edit while a save is pending, so the saved payload is what the editor shows. */}
              <fieldset disabled={pending || uncertain} className="contents">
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
                <ItemUnitField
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
                <ItemUnitConversionField />
                <SelectForm name="status" control={form.control} label="Status" options={[...ITEM_STATUS_OPTIONS]} />
                <TextareaForm name="description" control={form.control} label="Deskripsi" />
                <InputForm name="min_stock" control={form.control} label="Min Stock" inputMode="decimal" />
                {showOthers && <CheckboxForm name="is_others" control={form.control} label="Others" />}
                <div className="flex flex-col gap-1">
                  <CheckboxForm name="special_test_required" control={form.control} label="Wajib uji khusus" />
                  <p className="text-xs text-muted-foreground">QC wajib mencatat uji khusus saat Cek Kualitas item ini.</p>
                </div>
                <ItemSupplierSection canEditSuppliers={canEditSuppliers} loadedSuppliers={loadedItem?.suppliers} />
              </fieldset>
              {formMessage && <p role="alert" className="text-sm text-destructive">{formMessage}</p>}
            </div>

            <SheetFooter className="flex-row justify-end">
              <Button type="button" variant="outline" disabled={pending} onClick={closePanel}>Batal</Button>
              {uncertain ? (
                <Button type="button" variant="success" disabled={pending} onClick={() => void send(form.getValues(), true)}>
                  {pending ? "Menyimpan..." : "Kirim Ulang"}
                </Button>
              ) : (
                <Button type="submit" variant="success" disabled={pending}>
                  {pending ? "Menyimpan..." : saveLabel}
                </Button>
              )}
            </SheetFooter>
          </Form>
        </SheetContent>
      </Sheet>

      <ItemPanelGuardDialogs guard={guard} discardDescription={DISCARD_DESCRIPTION} />
      <ItemUncertainCloseDialog
        open={askUncertainClose}
        onOpenChange={setAskUncertainClose}
        onConfirm={() => { guard.allowLeave(); onClose(); }}
      />
    </>
  );
}
