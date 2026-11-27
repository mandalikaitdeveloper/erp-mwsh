import { useState } from "react";
import { useForm, type FieldErrors, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "@tanstack/react-router";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { STALE_VERSION_MESSAGE } from "@/features/item/item-messages";
import { validateItemListSearch } from "@/features/item/item-search";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormFgItem } from "../../use.fg";
import { FgBuilderFormSchema, type FgBuilderFormValues } from "../builder.schema";
import {
  FG_BUILDER_STEPS, FG_BUILDER_STEP_FIELDS, stepForError, toFgBuilderFormValues, toFgBuilderRequest,
  toFgBuilderUpdateRequest, type FgBuilderStep,
} from "../builder.utils";
import { FgBuilderStepDetail } from "./fg-builder-step-detail";
import { FgBuilderStepIdentitas } from "./fg-builder-step-identitas";
import { FgBuilderStepList } from "./fg-builder-step-list";
import { FgBuilderStepReview } from "./fg-builder-step-review";

const SKU_TAKEN_MESSAGE = "SKU sudah dipakai item lain";
const FAILED_SAVE_MESSAGE = "Gagal menyimpan item.";

interface FgBuilderFormProps {
  /** The item to edit, or null to create one. The type is fixed to FG (BR1). */
  item: ResponseItemDTO | null;
}

/** The FG Builder form: the steps, the validation per step, and the save (ui.md → FG Builder). */
export function FgBuilderForm({ item }: FgBuilderFormProps) {
  const { create, update } = useFormFgItem();
  const navigate = useNavigate();
  const [step, setStep] = useState<FgBuilderStep>("identitas");
  const [formMessage, setFormMessage] = useState<string | null>(null);
  // D12 / F-1: the item and its version are taken once, with the field values at mount. A refetch does not move them.
  const [loadedItem] = useState(item);

  const form = useForm<FgBuilderFormValues>({
    resolver: zodResolver(FgBuilderFormSchema),
    defaultValues: toFgBuilderFormValues(item),
  });

  const pending = create.isPending || update.isPending;
  const stepIndex = FG_BUILDER_STEPS.indexOf(step);
  const isLastStep = stepIndex === FG_BUILDER_STEPS.length - 1;

  // Lanjut checks only the fields of the current step, so the editor sees the error where it is.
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

  // F-1: a second Simpan before the next render sends nothing.
  const save = useSingleFlight(async (input: FgBuilderFormValues) => {
    setFormMessage(null);
    try {
      if (loadedItem) {
        await update.mutateAsync({ id: loadedItem.id, body: toFgBuilderUpdateRequest(input, loadedItem.version) });
      } else {
        await create.mutateAsync(toFgBuilderRequest(input));
      }
      await navigate({ to: "/item/fg", search: validateItemListSearch({}) });
    } catch (error) {
      showSubmitError(error);
    }
  });

  // A local error that Simpan finds opens the step of its first field.
  const onInvalid = (errors: FieldErrors<FgBuilderFormValues>) => {
    const firstField = Object.keys(errors)[0];
    if (firstField) setStep(stepForError(firstField));
  };

  return (
    <>
      <FgBuilderStepList current={step} />
      <Form methods={form} onSubmit={form.handleSubmit(save, onInvalid)} className="flex w-full min-w-0 flex-col gap-5">
        {step === "identitas" && <FgBuilderStepIdentitas control={form.control} skuReadOnly={item !== null} />}
        {step === "detail" && <FgBuilderStepDetail control={form.control} />}
        {step === "review" && <FgBuilderStepReview values={form.getValues()} />}
        {formMessage && <p role="alert" className="text-sm text-destructive">{formMessage}</p>}
        <div role="group" aria-label="Navigasi form produk" className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={stepIndex === 0 || pending}
            onClick={() => setStep(FG_BUILDER_STEPS[Math.max(stepIndex - 1, 0)])}
          >
            Kembali
          </Button>
          {isLastStep ? (
            <Button type="submit" disabled={pending}>{pending ? "Menyimpan..." : "Simpan"}</Button>
          ) : (
            <Button type="button" onClick={() => void handleNext()}>Lanjut</Button>
          )}
        </div>
      </Form>
    </>
  );
}
