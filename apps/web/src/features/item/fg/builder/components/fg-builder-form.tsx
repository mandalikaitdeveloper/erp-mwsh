import { useState } from "react";
import { useForm, type FieldErrors, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { SheetFooter } from "@/components/ui/sheet";
import { Stepper } from "@/components/ui/stepper";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { STALE_VERSION_MESSAGE } from "@/features/item/item-messages";
import { ItemPanelGuardDialogs } from "@/features/item/components/item-panel-guard-dialogs";
import { useItemPanelGuard } from "@/features/item/use-item-panel-guard";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormFgItem } from "../../use.fg";
import { FgBuilderFormSchema, type FgBuilderFormValues } from "../builder.schema";
import {
  FG_BUILDER_STEPS, FG_BUILDER_STEP_FIELDS, stepForError, toFgBuilderFormValues, toFgBuilderRequest,
  toFgBuilderUpdateRequest, type FgBuilderStep,
} from "../builder.utils";
import { FgBuilderPanelShell } from "./fg-builder-panel-shell";
import { FgBuilderStepDetail } from "./fg-builder-step-detail";
import { FgBuilderStepIdentitas } from "./fg-builder-step-identitas";
import { FgBuilderStepReview } from "./fg-builder-step-review";

const SKU_TAKEN_MESSAGE = "SKU sudah dipakai item lain";
const FAILED_SAVE_MESSAGE = "Gagal menyimpan item.";
const DISCARD_DESCRIPTION = "Perubahan pada produk belum disimpan.";

const STEP_ITEMS = [
  { id: "identitas", label: "Identitas" },
  { id: "detail", label: "Detail" },
  { id: "tinjau", label: "Tinjau" },
] satisfies Array<{ id: FgBuilderStep; label: string }>;

interface FgBuilderFormProps {
  /** The item to edit, or null to create one. The type is fixed to FG (BR1). */
  item: ResponseItemDTO | null;
  /** Closes the panel after a save or on a confirmed close. The form asks first when it has changes. */
  onClose: () => void;
}

/**
 * The FG Builder steps in the side panel: Identitas, Detail, and Tinjau (ui.md → FG Builder).
 * Only Tambah or Simpan on Tinjau saves (QA A1, A2). The panel asks before it drops changes (DS-O05).
 */
export function FgBuilderForm({ item, onClose }: FgBuilderFormProps) {
  const { create, update } = useFormFgItem();
  const [step, setStep] = useState<FgBuilderStep>("identitas");
  const [formMessage, setFormMessage] = useState<string | null>(null);
  // D12 / F-1: the item and its version are taken once, with the field values at mount. A refetch does not move them.
  const [loadedItem] = useState(item);

  const form = useForm<FgBuilderFormValues>({
    resolver: zodResolver(FgBuilderFormSchema),
    defaultValues: toFgBuilderFormValues(item),
  });
  const guard = useItemPanelGuard({ dirty: form.formState.isDirty, onClose });

  const pending = create.isPending || update.isPending;
  const stepIndex = FG_BUILDER_STEPS.indexOf(step);
  const title = loadedItem ? `Ubah Produk ${loadedItem.sku}` : "Produk Baru";
  const saveLabel = loadedItem ? "Simpan" : "Tambah";

  // Lanjut (Identitas) and Tinjau (Detail) check only the fields of the current step.
  const handleNext = async () => {
    const valid = await form.trigger(FG_BUILDER_STEP_FIELDS[step]);
    if (valid) setStep(FG_BUILDER_STEPS[stepIndex + 1]);
  };

  // A server error opens the step of its field. Unmapped messages show above the buttons.
  const showSubmitError = (error: unknown) => {
    const code = apiErrorCode(error);
    if (code === "STALE_VERSION") {
      setFormMessage(STALE_VERSION_MESSAGE);
      return;
    }
    if (code === "SKU_TAKEN") {
      form.setError("sku", { type: "server", message: error instanceof ApiClientError ? error.message : SKU_TAKEN_MESSAGE });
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
    setFormMessage(error instanceof ApiClientError ? error.message : FAILED_SAVE_MESSAGE);
  };

  // F-1: a second Tambah or Simpan before the next render sends nothing.
  const save = useSingleFlight(async (input: FgBuilderFormValues) => {
    setFormMessage(null);
    try {
      if (loadedItem) {
        await update.mutateAsync({ id: loadedItem.id, body: toFgBuilderUpdateRequest(input, loadedItem.version) });
      } else {
        await create.mutateAsync(toFgBuilderRequest(input));
      }
      // The save is ours: the guard must not ask about the data it just saved.
      guard.allowLeave();
      onClose();
    } catch (error) {
      showSubmitError(error);
    }
  });

  // A local error that Tambah or Simpan finds opens the step of its first field.
  const onInvalid = (errors: FieldErrors<FgBuilderFormValues>) => {
    const firstField = Object.keys(errors)[0];
    if (firstField) setStep(stepForError(firstField));
  };

  return (
    <>
      <FgBuilderPanelShell title={title} onRequestClose={guard.requestClose}>
        <Form methods={form} onSubmit={form.handleSubmit(save, onInvalid)} className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4">
            <Stepper
              steps={STEP_ITEMS}
              current={stepIndex}
              aria-label="Langkah pembuatan produk"
              className="gap-2"
            />
            {step === "identitas" && (
              <FgBuilderStepIdentitas control={form.control} savedSku={loadedItem?.sku} />
            )}
            {step === "detail" && <FgBuilderStepDetail control={form.control} />}
            {step === "tinjau" && (
              <FgBuilderStepReview values={form.getValues()} onEdit={setStep} />
            )}
            {formMessage && <p role="alert" className="text-sm text-destructive">{formMessage}</p>}
          </div>
          <SheetFooter className="flex-row justify-end">
            <Button type="button" variant="outline" disabled={pending} onClick={guard.requestClose}>Batal</Button>
            <Button
              type="button"
              variant="outline"
              disabled={stepIndex === 0 || pending}
              onClick={() => setStep(FG_BUILDER_STEPS[Math.max(stepIndex - 1, 0)])}
            >
              Kembali
            </Button>
            {step === "identitas" && <Button type="button" onClick={() => void handleNext()}>Lanjut</Button>}
            {step === "detail" && <Button type="button" onClick={() => void handleNext()}>Tinjau</Button>}
            {step === "tinjau" && (
              <Button type="submit" variant="success" disabled={pending}>
                {pending ? "Menyimpan..." : saveLabel}
              </Button>
            )}
          </SheetFooter>
        </Form>
      </FgBuilderPanelShell>
      <ItemPanelGuardDialogs guard={guard} discardDescription={DISCARD_DESCRIPTION} />
    </>
  );
}
