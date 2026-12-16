import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm, type FieldErrors, type FieldPath, type UseFormSetError } from "react-hook-form";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import type { ResponseProductionRecipeLookupItemDTO } from "@erp/shared/production/recipe/recipe.schema";
import type { RecipeLineLabel } from "@/features/production/recipe/components/recipe-sheet-lines";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { SheetFooter } from "@/components/ui/sheet";
import { Stepper } from "@/components/ui/stepper";
import { useGroup } from "@/features/forecast/settings/use.settings";
import { usePermissions } from "@/features/auth/use.permissions";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { PERMISSIONS } from "@/shared/permissions";
import { handleApiFormError } from "@/lib/utils/error";
import { ItemPanelGuardDialogs, ItemUncertainCloseDialog } from "@/features/item/components/item-panel-guard-dialogs";
import {
  componentUsedMessage, componentUsedRefusal, FAILED_SAVE_MESSAGE, RELOAD_FAILED_MESSAGE, SKU_TAKEN_MESSAGE,
  SKU_TAKEN_UNCERTAIN_MESSAGE, staleVersionMessage, UNCERTAIN_MESSAGE, UNCERTAIN_TITLE, type ItemSaveOutcome, itemSaveFailure,
  unitInRecipeLineText,
} from "@/features/item/item-messages";
import { useCheckItemData } from "@/features/item/use-check-item-data";
import { savedRefreshFailedMessage } from "@/features/item/item-refresh-notice";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { canEditItemSuppliers } from "@/features/item/item-supplier-form";
import { useFgBuilderRecipe, useFormFgItem } from "@/features/item/fg/use.fg";
import {
  forecastFieldPath, GROUP_CONFLICT_MESSAGE, isForecastGroupConflict, toForecastCreateBody, toForecastFormValues,
  toForecastUpdateBody, type ForecastBaseline,
} from "../builder-forecast";
import { fgBuilderResolver, type FgBuilderFormValues } from "../builder.schema";
import {
  EMPTY_RECIPE_VALUES, isRecipeFieldPath, isSaveDenied, recipeRefusal, SAVE_DENIED_MESSAGE, skuTakenIssues,
  toFgBuilderRecipeBody, toRecipeFormValues, toRecipeLineLabels,
} from "../builder-recipe";
import {
  FG_BUILDER_STEP_FIELDS, builderStepsFor, stepForError, toFgBuilderFormValues, toFgBuilderRequest,
  toFgBuilderUpdateRequest, type FgBuilderStep,
} from "../builder.utils";
import { FgBuilderPanelShell } from "./fg-builder-panel-shell";
import { FgBuilderProdevNote } from "./fg-builder-prodev-note";
import { FgBuilderStepDetail } from "./fg-builder-step-detail";
import { FgBuilderStepForecast } from "./fg-builder-step-forecast";
import { FgBuilderStepIdentitas } from "./fg-builder-step-identitas";
import { FgBuilderStepPembelian } from "./fg-builder-step-pembelian";
import { FgBuilderStepResep, type FgBuilderRecipeLoad } from "./fg-builder-step-resep";
import { FgBuilderStepReview } from "./fg-builder-step-review";

const DISCARD_DESCRIPTION = "Perubahan pada produk belum disimpan.";
const IDLE: ItemSaveOutcome = { status: "idle" };

const STEP_LABELS: Record<FgBuilderStep, string> = {
  identitas: "Identitas",
  detail: "Detail",
  forecast: "Forecast",
  resep: "Resep",
  pembelian: "Pembelian",
  tinjau: "Tinjau",
};

interface FgBuilderFormProps {
  /** The item to edit, or null to create one. The type is fixed to FG (BR1). */
  item: ResponseItemDTO | null;
  /** Closes the panel after a save or on a confirmed close. The form asks first when it has changes. */
  onClose: () => void;
  /** Reports a confirmed save whose list refetch failed; the list container shows the notice (DS-M07). */
  onSavedRefreshFailed: (message: string) => void;
}

/**
 * The FG Builder steps in the side panel: Identitas, Detail, Forecast, Resep, Pembelian, and Tinjau (ui.md → FG Builder, F2, S8).
 * Forecast shows only to a user with `forecast:read` and `forecast:settings` (BR12, AC17).
 * Resep shows only to a user with `production:recipe:write` (BR49).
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
  // A RECIPE_LOOP refusal names a chain for the whole step, not one row (AC115).
  const [recipeAlert, setRecipeAlert] = useState<string | null>(null);
  // The components the editor picked in the step; the stored lines bring their own labels (N6).
  const [picked, setPicked] = useState<Record<string, RecipeLineLabel>>({});
  // The name of the group the editor picked, for Tinjau. Undefined: no pick yet, so the stored group name shows.
  const [pickedGroupName, setPickedGroupName] = useState<string>();
  // D12 / F-1: the item and its version are taken with the field values at mount. A refetch does not move them.
  // Only Muat Ulang after a stale version replaces them.
  const [loadedItem, setLoadedItem] = useState(item);
  const checkData = useCheckItemData("fg");
  const permissions = usePermissions();
  const canReadItems = permissions.has(PERMISSIONS.item.fgRead);
  // BR49: the step "Resep" needs production:recipe:write. BR51: a new RM row needs item:rm:write. The API checks both again.
  const canWriteRecipe = permissions.has(PERMISSIONS.production.recipeWrite);
  const canCreateRm = permissions.has(PERMISSIONS.item.rmWrite);
  // BR12, AC17: the step "Forecast" and its fields need both keys. Without them the form has no forecast value and the save sends none.
  const canForecast = permissions.hasAll([PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage]);

  // N5: an edit reads the stored recipe through the production queries. The form takes it as its default values,
  // so the step counts as changed only against the loaded recipe. A field the editor already changed stays.
  const recipeQuery = useFgBuilderRecipe(loadedItem?.id, canWriteRecipe);
  const storedRecipe = recipeQuery.data;
  const loadedRecipe = useMemo(() => (storedRecipe ? toRecipeFormValues(storedRecipe) : null), [storedRecipe]);
  const formValues = useMemo(
    () => (storedRecipe ? { ...toFgBuilderFormValues(loadedItem), recipe: toRecipeFormValues(storedRecipe) } : undefined),
    [loadedItem, storedRecipe],
  );
  // AC110: the Builder never deletes a recipe, so an edit of a stored recipe needs 1 line.
  const requireRecipeLine = loadedRecipe !== null && loadedRecipe.items.length > 0;
  // BR12: the edit needs the stored version of the item's group to send a group change. The item response has none, so the
  // group is read once. Until it arrives the group stays locked and the edit sends no group change.
  const storedGroup = loadedItem?.forecast?.group ?? null;
  const groupQuery = useGroup(canForecast ? storedGroup?.id : undefined);
  const storedGroupVersion = groupQuery.data?.version;
  const baseline: ForecastBaseline | undefined = storedGroup === null
    ? null
    : storedGroupVersion === undefined ? undefined : { id: storedGroup.id, version: storedGroupVersion, role: storedGroup.role };
  const groupLocked = canForecast && storedGroup !== null && baseline === undefined;
  const resolver = useMemo(() => fgBuilderResolver(requireRecipeLine, canWriteRecipe), [requireRecipeLine, canWriteRecipe]);

  const form = useForm<FgBuilderFormValues>({
    resolver,
    defaultValues: {
      ...toFgBuilderFormValues(item),
      recipe: EMPTY_RECIPE_VALUES,
      ...(canForecast ? { forecast: toForecastFormValues(item) } : {}),
    },
  });
  // The stored recipe arrives after the first render: it becomes the default values, and a field the editor changed stays (N5).
  useEffect(() => {
    if (formValues) form.reset(formValues, { keepDirtyValues: true });
  }, [form, formValues]);
  // The stored group version arrives after the first render. A group and role the editor did not change take it as their default.
  useEffect(() => {
    if (storedGroupVersion === undefined || storedGroup === null) return;
    const current = form.getValues("forecast.group");
    if (current?.id !== storedGroup.id || current.role !== storedGroup.role) return;
    form.resetField("forecast.group", { defaultValue: { id: storedGroup.id, version: storedGroupVersion, role: storedGroup.role } });
  }, [form, storedGroup, storedGroupVersion]);
  const locked = form.watch("status") === "NEW_LAUNCHING";
  const recipeLoad: FgBuilderRecipeLoad = {
    status: loadedItem === null || storedRecipe !== undefined ? "ready" : recipeQuery.isError ? "error" : "loading",
    onRetry: () => void recipeQuery.refetch(),
  };
  const labelById = useMemo(
    () => ({ ...(storedRecipe ? toRecipeLineLabels(storedRecipe) : {}), ...picked }),
    [storedRecipe, picked],
  );
  const steps = builderStepsFor(canWriteRecipe, canForecast);
  const stepItems = steps.map((id) => ({ id, label: STEP_LABELS[id] }));
  // The field ids of the supplier rows, read only: the Tinjau list keys its rows by them (R2-1).
  const supplierFields = useFieldArray({ control: form.control, name: "suppliers" }).fields;
  // The field ids of the recipe lines, read only: the Tinjau list keys the form lines by them (FT08).
  const recipeFields = useFieldArray({ control: form.control, name: "recipe.items" }).fields;
  // F-3: an uncertain save keeps the guard on, even with no changed field, so Back asks first (DS-M07, DS-O05).
  const uncertain = outcome.status === "uncertain";
  const guard = usePanelGuard({ dirty: form.formState.isDirty || uncertain, onClose });

  const pending = create.isPending || update.isPending;
  const canEditSuppliers = canEditItemSuppliers(loadedItem);
  const stepIndex = steps.indexOf(step);
  const reviewGroupId = form.getValues("forecast.group")?.id;
  const reviewGroupName = pickedGroupName ?? (reviewGroupId === storedGroup?.id ? storedGroup?.name : undefined);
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

  // Lanjut and Tinjau check only the fields of the current step. The step Resep is optional: it asks for a line only
  // when the editor emptied a stored recipe (AC110).
  const handleNext = async () => {
    const valid = await form.trigger(FG_BUILDER_STEP_FIELDS[step]);
    const next = steps[stepIndex + 1];
    if (valid && next !== undefined) setStep(next);
  };

  // The component the editor picked: keep its label for the row and reset the unit to the item unit (BR43). The quantity stays.
  const pickComponent = (picks: ResponseProductionRecipeLookupItemDTO, index: number) => {
    setPicked((prev) => ({
      ...prev,
      [picks.item_id]: {
        sku: picks.sku, name: picks.name, type: picks.type, unit: picks.unit, unitOptions: picks.unit_options ?? [],
        valid: true, invalidReason: null,
      },
    }));
    form.setValue(`recipe.items.${index}.unit_id`, null, { shouldDirty: true });
  };

  // The recipe that the save sends, or none (BR50, BR55, N5). An edit whose recipe did not load sends none.
  const recipeBody = (values: FgBuilderFormValues) =>
    toFgBuilderRecipeBody(values, { canWrite: canWriteRecipe, edit: loadedItem !== null, loaded: loadedRecipe });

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
      // AC55: one issue per taken SKU. The FG SKU opens Identitas; a new RM row shows at its own SKU in the step "Resep".
      // A body without details keeps the FG SKU error.
      const issues = skuTakenIssues(error);
      const fgSkuTaken = issues.length === 0 || issues.some((issue) => issue.path === "sku");
      if (fgSkuTaken) form.setError("sku", { type: "server", message: SKU_TAKEN_MESSAGE });
      for (const issue of issues) {
        if (isRecipeFieldPath(issue.path)) form.setError(issue.path, { type: "server", message: issue.message });
      }
      setStep(fgSkuTaken ? "identitas" : "resep");
      return;
    }
    const refusal = recipeRefusal(error);
    if (refusal !== null) {
      // AC115, AC116: a refused line shows at its row; a loop or a refusal without an index shows in the step (DS-M01).
      if (refusal.kind === "loop" || refusal.indexes.length === 0) {
        setRecipeAlert(refusal.message);
      } else {
        const field = refusal.kind === "unit" ? "unit_id" : "component_item_id";
        for (const index of refusal.indexes) form.setError(`recipe.items.${index}.${field}`, { type: "server", message: refusal.message });
      }
      setStep("resep");
      return;
    }
    const unitInRecipeLine = unitInRecipeLineText(error);
    if (unitInRecipeLine !== undefined) {
      // BR47: the field "Konversi" sits on Identitas, so the panel moves there and shows the message (DS-M01).
      setFormMessage(unitInRecipeLine);
      setStep("identitas");
      return;
    }
    if (isSaveDenied(error)) {
      // AB17, AB24: the keys are checked before any write. No field is wrong, so the panel keeps its step.
      setFormMessage(SAVE_DENIED_MESSAGE);
      return;
    }
    if (canForecast && isForecastGroupConflict(error)) {
      // BR12: the group version changed, or the item is in another group. The group field shows it (ui.md → Field error).
      form.setError("forecast.group.version", { type: "server", message: GROUP_CONFLICT_MESSAGE });
      setStep("forecast");
      return;
    }
    let firstPath: string | undefined;
    const setFieldError: UseFormSetError<FgBuilderFormValues> = (name, fieldError) => {
      // The edit names the forecast fields `z_value` and `forecast_change.*`; the form holds them under `forecast` (FF03).
      // reason: forecastFieldPath returns a path of this form, or the path it got
      const path = forecastFieldPath(String(name)) as FieldPath<FgBuilderFormValues>;
      firstPath ??= path;
      form.setError(path, fieldError);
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
    setRecipeAlert(null);
    try {
      const recipe = recipeBody(input);
      if (loadedItem) {
        await update.mutateAsync({
          id: loadedItem.id,
          body: {
            ...toFgBuilderUpdateRequest(input, loadedItem.version, canEditSuppliers, recipe),
            ...(canForecast && input.forecast ? toForecastUpdateBody(input.forecast, baseline) : {}),
          },
        });
      } else {
        await create.mutateAsync({
          ...toFgBuilderRequest(input, canEditSuppliers, recipe),
          ...(canForecast && input.forecast ? { forecast: toForecastCreateBody(input.forecast) } : {}),
        });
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
      // BR53: the version covers the recipe, so the recipe reloads with the item. A failed recipe load keeps the notice.
      const fresh = await reload(loadedItem.id);
      const freshRecipe = canWriteRecipe ? (await recipeQuery.refetch()).data : undefined;
      if (canWriteRecipe && freshRecipe === undefined) {
        setFormMessage(RELOAD_FAILED_MESSAGE);
        return;
      }
      setLoadedItem(fresh);
      // The group read again: a same group keeps one cache entry, so its fresh version is the baseline of the next save.
      const freshGroupId = fresh.forecast?.group?.id;
      const freshGroupVersion = canForecast && freshGroupId !== undefined && freshGroupId === storedGroup?.id
        ? (await groupQuery.refetch()).data?.version
        : undefined;
      form.reset({
        ...toFgBuilderFormValues(fresh),
        recipe: freshRecipe ? toRecipeFormValues(freshRecipe) : EMPTY_RECIPE_VALUES,
        ...(canForecast ? { forecast: toForecastFormValues(fresh, freshGroupVersion) } : {}),
      });
      setPickedGroupName(undefined);
      setRecipeAlert(null);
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
            <FgBuilderProdevNote projection={loadedItem?.prodev_projection} />
            <Stepper
              steps={stepItems}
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
              {step === "forecast" && (
                <FgBuilderStepForecast storedGroupName={storedGroup?.name} locked={groupLocked} onPickGroup={setPickedGroupName} />
              )}
              {step === "resep" && (
                <FgBuilderStepResep
                  control={form.control}
                  itemId={loadedItem?.id}
                  edit={loadedItem !== null}
                  locked={locked}
                  canCreateRm={canCreateRm}
                  load={recipeLoad}
                  labelById={labelById}
                  onPick={pickComponent}
                  recipeAlert={recipeAlert}
                />
              )}
              {step === "pembelian" && (
                <FgBuilderStepPembelian canEditSuppliers={canEditSuppliers} loadedSuppliers={loadedItem?.suppliers} />
              )}
              {step === "tinjau" && (
                <FgBuilderStepReview
                  values={form.getValues()}
                  forecast={canForecast ? { groupName: reviewGroupName } : undefined}
                  recipe={canWriteRecipe
                    ? {
                      labelById,
                      edit: loadedItem !== null,
                      sends: recipeBody(form.getValues()) !== undefined,
                      stored: loadedRecipe,
                      keys: recipeFields.map((field) => field.id),
                      storedLineIds: storedRecipe?.lines.map((line) => line.id) ?? [],
                    }
                    : undefined}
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
              onClick={() => setStep(steps[Math.max(stepIndex - 1, 0)] ?? "identitas")}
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
                {step === "forecast" && <Button type="button" onClick={() => void handleNext()}>Lanjut</Button>}
                {step === "resep" && <Button type="button" onClick={() => void handleNext()}>Lanjut</Button>}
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
