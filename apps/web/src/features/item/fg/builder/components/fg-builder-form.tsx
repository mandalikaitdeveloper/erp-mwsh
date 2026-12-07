import { useState } from "react";
import { useFieldArray, useForm, type FieldErrors, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { SheetFooter } from "@/components/ui/sheet";
import { Stepper } from "@/components/ui/stepper";
import { usePermissions } from "@/features/auth/use.permissions";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { ItemPanelGuardDialogs, ItemUncertainCloseDialog } from "@/features/item/components/item-panel-guard-dialogs";
import {
  componentUsedMessage, componentUsedRefusal, FAILED_SAVE_MESSAGE, RELOAD_FAILED_MESSAGE, SKU_TAKEN_MESSAGE,
  SKU_TAKEN_UNCERTAIN_MESSAGE, staleVersionMessage, UNCERTAIN_MESSAGE, UNCERTAIN_TITLE, type ItemSaveOutcome, itemSaveFailure,
} from "@/features/item/item-messages";
import { useCheckItemData } from "@/features/item/use-check-item-data";
import { savedRefreshFailedMessage } from "@/features/item/item-refresh-notice";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { canEditItemSuppliers } from "@/features/item/item-supplier-form";
import { useFormFgItem } from "../../use.fg";
import { FgBuilderFormSchema, type FgBuilderFormValues } from "../builder.schema";
import {
  FG_BUILDER_STEPS, FG_BUILDER_STEP_FIELDS, stepForError, toFgBuilderFormValues, toFgBuilderRequest,
  toFgBuilderUpdateRequest, type FgBuilderStep,
} from "../builder.utils";
import { FgBuilderPanelShell } from "./fg-builder-panel-shell";
import { FgBuilderStepDetail } from "./fg-builder-step-detail";
import { FgBuilderStepIdentitas } from "./fg-builder-step-identitas";
import { FgBuilderStepPembelian } from "./fg-builder-step-pembelian";
import { FgBuilderStepReview } from "./fg-builder-step-review";

const DISCARD_DESCRIPTION = "Perubahan pada produk belum disimpan.";
const IDLE: ItemSaveOutcome = { status: "idle" };

const STEP_ITEMS = [
  { id: "identitas", label: "Identitas" },
  { id: "detail", label: "Detail" },
  { id: "pembelian", label: "Pembelian" },
  { id: "tinjau", label: "Tinjau" },
] satisfies Array<{ id: FgBuilderStep; label: string }>;

// BR47: a 409 UNIT_IN_RECIPE_LINE names the recipes that still use a unit. The server message is the whole text (DS-M01).
const unitInRecipeLineMessage = (error: unknown): string | null =>
  error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === "UNIT_IN_RECIPE_LINE" ? error.message : null;

interface FgBuilderFormProps {
  /** The item to edit, or null to create one. The type is fixed to FG (BR1). */
  item: ResponseItemDTO | null;
  /** Closes the panel after a save or on a confirmed close. The form asks first when it has changes. */
  onClose: () => void;
  /** Reports a confirmed save whose list refetch failed; the list container shows the notice (DS-M07). */
  onSavedRefreshFailed: (message: string) => void;
}

/**
 * The FG Builder steps in the side panel: Identitas, Detail, and Tinjau (ui.md → FG Builder).
 * Only Tambah or Simpan on Tinjau saves (QA A1, A2). The panel asks before it drops changes (DS-O05).
 * A lost save answer keeps the steps read-only until "Kirim Ulang" or a close (DS-M07).
 */
export function FgBuilderForm({ item, onClose, onSavedRefreshFailed }: FgBuilderFormProps) {
  const { create, update, reload, refreshAfterSave } = useFormFgItem();
  const [step, setStep] = useState<FgBuilderStep>("identitas");
  const [formMessage, setFormMessage] = useState<string | null>(null);
  // A refused Rencanakan Pembelian by a recipe: the panel stays open and names the component (BR30, AC56).
  const [componentUsedNotice, setComponentUsedNotice] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ItemSaveOutcome>(IDLE);
  const [askUncertainClose, setAskUncertainClose] = useState(false);
  // D12 / F-1: the item and its version are taken with the field values at mount. A refetch does not move them.
  // Only Muat Ulang after a stale version replaces them.
  const [loadedItem, setLoadedItem] = useState(item);
  const checkData = useCheckItemData("fg");
  const canReadItems = usePermissions().has(PERMISSIONS.item.fgRead);

  const form = useForm<FgBuilderFormValues>({
    resolver: zodResolver(FgBuilderFormSchema),
    defaultValues: toFgBuilderFormValues(item),
  });
  // The field ids of the supplier rows, read only: the Tinjau list keys its rows by them (R2-1).
  const supplierFields = useFieldArray({ control: form.control, name: "suppliers" }).fields;
  // F-3: an uncertain save keeps the guard on, even with no changed field, so Back asks first (DS-M07, DS-O05).
  const uncertain = outcome.status === "uncertain";
  const guard = usePanelGuard({ dirty: form.formState.isDirty || uncertain, onClose });

  const pending = create.isPending || update.isPending;
  const canEditSuppliers = canEditItemSuppliers(loadedItem);
  const stepIndex = FG_BUILDER_STEPS.indexOf(step);
  const title = loadedItem ? `Ubah Produk ${loadedItem.sku}` : "Produk Baru";
  const saveLabel = loadedItem ? "Simpan" : "Tambah";

  // A close while the save outcome is uncertain asks first. Other closes follow the unsaved-changes guard.
  const closePanel = () => {
    if (uncertain) {
      setAskUncertainClose(true);
      return;
    }
    guard.requestClose();
  };

  // Lanjut (Identitas) and Tinjau (Detail) check only the fields of the current step.
  const handleNext = async () => {
    const valid = await form.trigger(FG_BUILDER_STEP_FIELDS[step]);
    if (valid) setStep(FG_BUILDER_STEPS[stepIndex + 1]);
  };

  // A server error opens the step of its field. Unmapped messages show above the buttons.
  // A resend that answers SKU_TAKEN stays uncertain (DS-M07). The first send opens the field.
  const showSubmitError = (error: unknown, resend: boolean) => {
    const used = componentUsedRefusal(error);
    if (used !== undefined) {
      setOutcome(IDLE);
      setComponentUsedNotice(componentUsedMessage(used));
      return;
    }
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
      setStep("identitas");
      return;
    }
    const unitInRecipeLine = unitInRecipeLineMessage(error);
    if (unitInRecipeLine !== null) {
      // BR47: the field "Konversi" sits on Identitas, so the panel moves there and shows the message (DS-M01).
      setFormMessage(unitInRecipeLine);
      setStep("identitas");
      return;
    }
    let firstPath: string | undefined;
    const setFieldError: UseFormSetError<FgBuilderFormValues> = (name, fieldError) => {
      firstPath ??= String(name);
      form.setError(name, fieldError);
    };
    if (handleApiFormError(error, setFieldError, { onUnmappedIssue: setFormMessage })) {
      if (firstPath) setStep(stepForError(firstPath));
      return;
    }
    setFormMessage(FAILED_SAVE_MESSAGE);
  };

  // F-1: a second Tambah or Simpan before the next render sends nothing.
  // A resend sends the same payload and version: the server decides whether the first send saved (DS-M07).
  const save = useSingleFlight(async (input: FgBuilderFormValues, resend: boolean) => {
    setFormMessage(null);
    setComponentUsedNotice(null);
    try {
      if (loadedItem) {
        await update.mutateAsync({
          id: loadedItem.id,
          body: toFgBuilderUpdateRequest(input, loadedItem.version, canEditSuppliers),
        });
      } else {
        await create.mutateAsync(toFgBuilderRequest(input, canEditSuppliers));
      }
      // The save is confirmed. A failed list refetch goes to the list as a notice, never as an error toast (DS-M07).
      const refreshed = await refreshAfterSave();
      if (!refreshed) {
        onSavedRefreshFailed(savedRefreshFailedMessage("Produk", loadedItem ? loadedItem.sku : input.sku));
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
      form.reset(toFgBuilderFormValues(fresh));
      setOutcome(IDLE);
    } catch {
      setFormMessage(RELOAD_FAILED_MESSAGE);
    }
  };

  // The SKU of the item: the saved one on edit, the typed one on create. Its list opens from Periksa Data.
  const checkSku = loadedItem ? loadedItem.sku : form.getValues("sku");
  const openCheck = () => {
    guard.allowLeave();
    checkData(checkSku);
  };

  // A local error that Tambah or Simpan finds opens the step of its first field.
  const onInvalid = (errors: FieldErrors<FgBuilderFormValues>) => {
    const firstField = Object.keys(errors)[0];
    if (firstField) setStep(stepForError(firstField));
  };

  return (
    <>
      <FgBuilderPanelShell title={title} onRequestClose={closePanel}>
        <Form methods={form} noValidate onSubmit={form.handleSubmit((values) => save(values, false), onInvalid)} className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4">
            {componentUsedNotice !== null && (
              <Alert variant="destructive" className="rounded-md">
                <AlertDescription>{componentUsedNotice}</AlertDescription>
              </Alert>
            )}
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
            <Stepper
              steps={STEP_ITEMS}
              current={stepIndex}
              aria-label="Langkah pembuatan produk"
              className="gap-2"
            />
            {/* F2-2: no edit while a save is pending, so the saved payload is what the editor shows. */}
            <fieldset disabled={pending || uncertain} className="contents">
              {step === "identitas" && (
                <FgBuilderStepIdentitas control={form.control} savedSku={loadedItem?.sku} />
              )}
              {step === "detail" && <FgBuilderStepDetail control={form.control} />}
              {step === "pembelian" && (
                <FgBuilderStepPembelian canEditSuppliers={canEditSuppliers} loadedSuppliers={loadedItem?.suppliers} />
              )}
              {step === "tinjau" && (
                <FgBuilderStepReview
                  values={form.getValues()}
                  loadedSuppliers={loadedItem?.suppliers}
                  supplierKeys={supplierFields.map((field) => field.id)}
                  onEdit={setStep}
                />
              )}
            </fieldset>
            {formMessage && <p role="alert" className="text-sm text-destructive">{formMessage}</p>}
          </div>
          <SheetFooter className="flex-row justify-end">
            <Button type="button" variant="outline" disabled={pending} onClick={closePanel}>Batal</Button>
            <Button
              type="button"
              variant="outline"
              disabled={stepIndex === 0 || pending || uncertain}
              onClick={() => setStep(FG_BUILDER_STEPS[Math.max(stepIndex - 1, 0)])}
            >
              Kembali
            </Button>
            {uncertain ? (
              <Button type="button" variant="success" disabled={pending} onClick={() => void save(form.getValues(), true)}>
                {pending ? "Menyimpan..." : "Kirim Ulang"}
              </Button>
            ) : (
              <>
                {step === "identitas" && <Button type="button" onClick={() => void handleNext()}>Lanjut</Button>}
                {step === "detail" && <Button type="button" onClick={() => void handleNext()}>Lanjut</Button>}
                {step === "pembelian" && <Button type="button" onClick={() => void handleNext()}>Tinjau</Button>}
                {step === "tinjau" && (
                  <Button type="submit" variant="success" disabled={pending}>
                    {pending ? "Menyimpan..." : saveLabel}
                  </Button>
                )}
              </>
            )}
          </SheetFooter>
        </Form>
      </FgBuilderPanelShell>
      <ItemPanelGuardDialogs guard={guard} discardDescription={DISCARD_DESCRIPTION} />
      <ItemUncertainCloseDialog
        open={askUncertainClose}
        onOpenChange={setAskUncertainClose}
        onConfirm={() => { guard.allowLeave(); onClose(); }}
      />
    </>
  );
}
