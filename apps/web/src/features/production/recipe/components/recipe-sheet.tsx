import { useMemo, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { usePermissions } from "@/features/auth/use.permissions";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { handleApiFormError } from "@/lib/utils/error";
import { PERMISSIONS } from "@/shared/permissions";
import type {
  RequestSaveProductionRecipeDTO,
  ResponseProductionRecipeDTO,
  ResponseProductionRecipeLookupItemDTO,
} from "@erp/shared/production/recipe/recipe.schema";
import {
  RecipeFormSchema,
  invalidRecipeUnitLines,
  isStaleRecipeVersion,
  isSubmittedLine,
  toRecipeSaveRequest,
  type RecipeFormValues,
} from "../recipe-form";
import { useFormRecipe, useRecipeDetail } from "../use.recipe";
import { RecipeSheetLines, type RecipeLineLabel } from "./recipe-sheet-lines";

/** The row the sheet opens for. `line_count` 0 means the first recipe ("Buat"). */
export type RecipeSheetTarget = { item_id: string; sku: string; name: string; line_count: number };

type Props = {
  target: RecipeSheetTarget | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** The save outcome the sheet shows (ui.md, Edit sheet; DS-M07, FS12). */
type Outcome =
  | { kind: "idle" }
  | { kind: "stale" }
  | { kind: "uncertain"; body: RequestSaveProductionRecipeDTO; resent: boolean };

function toFormValues(recipe: ResponseProductionRecipeDTO): RecipeFormValues {
  return {
    description: recipe.description ?? "",
    items: recipe.lines.map((line) => ({
      component_item_id: line.component_item_id,
      quantity: String(line.quantity),
      unit_id: line.unit_id ?? null,
      use_size_calc: line.use_size_calc,
    })),
  };
}

function labelsFromRecipe(recipe: ResponseProductionRecipeDTO | undefined): Record<string, RecipeLineLabel> {
  const labels: Record<string, RecipeLineLabel> = {};
  for (const line of recipe?.lines ?? []) {
    labels[line.component_item_id] = {
      sku: line.component_sku,
      name: line.component_name,
      type: line.component_type,
      unit: line.component_unit,
      unitOptions: line.unit_options ?? [],
      valid: line.valid,
      invalidReason: line.invalid_reason,
    };
  }
  return labels;
}

/** The quick edit sheet of one FG recipe: create the first recipe or change it (BR32, BR33, BR35). */
export function RecipeSheet({ target, open, onOpenChange }: Props) {
  if (!open || target === null) return null;
  return <RecipeSheetEditor target={target} onClose={() => onOpenChange(false)} />;
}

function RecipeSheetEditor({ target, onClose }: { target: RecipeSheetTarget; onClose: () => void }) {
  const { has } = usePermissions();
  const canWrite = has(PERMISSIONS.production.recipeWrite);
  const detail = useRecipeDetail(target.item_id);
  const { save } = useFormRecipe();
  const recipe = detail.data;
  const values = useMemo(() => (recipe ? toFormValues(recipe) : undefined), [recipe]);

  const form = useForm<RecipeFormValues>({
    resolver: zodResolver(RecipeFormSchema),
    values,
    defaultValues: { description: "", items: [] },
    resetOptions: { keepDirtyValues: true },
  });
  const { isDirty, errors } = form.formState;
  const lines = useFieldArray({ control: form.control, name: "items" });

  const [picked, setPicked] = useState<Record<string, RecipeLineLabel>>({});
  const [outcome, setOutcome] = useState<Outcome>({ kind: "idle" });
  const [serverAlert, setServerAlert] = useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [uncertainCloseOpen, setUncertainCloseOpen] = useState(false);

  const labelById = useMemo(() => ({ ...labelsFromRecipe(recipe), ...picked }), [recipe, picked]);
  // L197: no submit while the detail is in error or reloads, so the form never saves a stale copy.
  const isReady = recipe !== undefined && detail.isSuccess && !detail.isFetching;
  const editable = canWrite && outcome.kind !== "uncertain";
  const isNew = (recipe?.line_count ?? target.line_count) === 0;
  const itemsError = errors.items?.root?.message ?? errors.items?.message;

  const handleSaveError = (error: unknown, body: RequestSaveProductionRecipeDTO, resending: boolean) => {
    if (isStaleRecipeVersion(error)) {
      // A resend that gets STALE_VERSION may come from its own first save (BR33): the outcome stays uncertain.
      setOutcome(resending ? { kind: "uncertain", body, resent: true } : { kind: "stale" });
      return;
    }
    if (classifyMutationOutcome(error) === "uncertain") {
      setOutcome((prev) => ({ kind: "uncertain", body, resent: prev.kind === "uncertain" && prev.resent }));
      return;
    }
    // A confirmed failure: the save did not commit, so the form unlocks.
    setOutcome({ kind: "idle" });
    // BR38: the server message goes to the Satuan cell of each refused line (DS-M01).
    const refusedUnits = invalidRecipeUnitLines(error);
    if (refusedUnits) {
      const message = error instanceof Error ? error.message : "Satuan tidak ada di konversi bahan";
      // FS09: the editor may have changed the lines while the save was pending; a moved line gets no row error.
      const current = form.getValues("items");
      const stillThere = refusedUnits.filter((index) => isSubmittedLine(current[index], body.items[index]));
      for (const index of stillThere) form.setError(`items.${index}.unit_id`, { type: "server", message });
      if (stillThere.length < refusedUnits.length || refusedUnits.length === 0) setServerAlert(message);
      return;
    }
    if (!handleApiFormError(error, form.setError, { onUnmappedIssue: setServerAlert })) {
      setServerAlert(error instanceof Error ? error.message : "Resep tidak dapat disimpan.");
    }
  };

  const send = (body: RequestSaveProductionRecipeDTO, resending: boolean) => {
    setServerAlert(null);
    save.mutateAsync({ itemId: target.item_id, sku: target.sku, body })
      .then(() => onClose())
      .catch((error: unknown) => handleSaveError(error, body, resending));
  };

  const onSubmit = form.handleSubmit((submitted) => {
    if (!canWrite || !recipe || !isReady || save.isPending || outcome.kind !== "idle") return;
    send(toRecipeSaveRequest(submitted, recipe.version), false);
  });

  const resend = () => {
    if (outcome.kind === "uncertain") send(outcome.body, true);
  };

  // Muat Ulang loads the current recipe and drops the attempt; a failed load keeps the notice.
  const reload = async () => {
    const result = await detail.refetch();
    if (!result.data) return;
    form.reset(toFormValues(result.data));
    setOutcome({ kind: "idle" });
    setServerAlert(null);
  };

  // DS-O05: a close with changes asks first; a close during an uncertain outcome asks as well (FS12).
  const requestClose = () => {
    if (outcome.kind === "uncertain") {
      setUncertainCloseOpen(true);
      return;
    }
    if (canWrite && isDirty) {
      setDiscardOpen(true);
      return;
    }
    onClose();
  };

  const addLine = () => lines.append({ component_item_id: "", quantity: "", unit_id: null, use_size_calc: false });
  const pickComponent = (item: ResponseProductionRecipeLookupItemDTO, index: number) => {
    setPicked((prev) => ({
      ...prev,
      [item.item_id]: {
        sku: item.sku, name: item.name, type: item.type, unit: item.unit, unitOptions: item.unit_options ?? [],
        valid: true, invalidReason: null,
      },
    }));
    // BR43: a change of the component resets the unit to the item unit of the new component. The quantity stays.
    form.setValue(`items.${index}.unit_id`, null, { shouldDirty: true });
  };

  return (
    <Sheet open onOpenChange={(next) => { if (!next) requestClose(); }}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-3xl lg:max-w-4xl">
        <SheetHeader className="border-b border-border bg-card px-5 py-4 text-left">
          {isNew && <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Buat Resep</p>}
          <SheetTitle className="text-base font-bold text-foreground">{`Resep — ${target.name}`}</SheetTitle>
          <p className="font-mono text-[11px] text-muted-foreground">{target.sku}</p>
        </SheetHeader>

        <Form methods={form} onSubmit={onSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
            {detail.isError && (
              <Alert variant="destructive">
                <AlertTitle>Resep tidak dapat dimuat</AlertTitle>
                <AlertDescription>
                  <Button type="button" variant="outline" size="sm" onClick={() => void detail.refetch()}>Muat Ulang</Button>
                </AlertDescription>
              </Alert>
            )}
            {outcome.kind === "stale" && (
              <MutationOutcomeNotice
                description="Resep sudah diubah orang lain. Muat ulang untuk melihat versi terbaru."
                actionLabel="Muat Ulang"
                onAction={() => void reload()}
                disabled={detail.isFetching}
              />
            )}
            {outcome.kind === "uncertain" && (outcome.resent
              ? <MutationOutcomeNotice description="Status penyimpanan belum pasti. Resep sudah berubah sejak Anda membukanya, mungkin oleh simpanan ini." />
              : <MutationOutcomeNotice title="Status penyimpanan belum pasti" description="Tekan Kirim Ulang untuk memastikan status simpanan." />
            )}
            {serverAlert && (
              <Alert variant="destructive">
                <AlertDescription>{serverAlert}</AlertDescription>
              </Alert>
            )}

            <TextareaForm
              name="description"
              control={form.control}
              label="Keterangan"
              placeholder="Opsional — catatan singkat soal resep ini"
              error={errors.description}
              maxLength={500}
              disabled={!editable || !isReady}
            />

            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Bahan ({lines.fields.length})</p>
                {editable && isReady && (
                  <Button type="button" variant="outline" size="sm" className="w-full bg-card font-bold sm:w-auto" onClick={addLine}>
                    <Plus aria-hidden="true" />
                    Tambah Bahan
                  </Button>
                )}
              </div>

              {!isReady && !detail.isError && (
                <p className="rounded-md border border-dashed border-border bg-card p-6 text-center text-xs text-muted-foreground">Memuat resep...</p>
              )}
              {isReady && lines.fields.length === 0 && (
                <div className="rounded-md border border-dashed border-border bg-card p-6 text-center">
                  <p className="text-sm font-bold text-foreground">Belum ada bahan baku</p>
                  <p className="mt-1 text-xs text-muted-foreground">Tambahkan bahan untuk membentuk resep.</p>
                </div>
              )}
              {isReady && lines.fields.length > 0 && (
                <RecipeSheetLines
                  control={form.control}
                  fields={lines.fields}
                  recipeItemId={target.item_id}
                  labelById={labelById}
                  readOnly={!editable}
                  onPick={pickComponent}
                  onRemove={(index) => lines.remove(index)}
                />
              )}
              {itemsError && <p className="text-xs text-destructive">{itemsError}</p>}
            </div>
          </div>

          {canWrite && (
            <SheetFooter className="gap-2 border-t border-border bg-card px-5 py-3 sm:flex-row sm:justify-end">
              <Button type="button" variant="ghost" onClick={requestClose}>Batal</Button>
              {outcome.kind === "uncertain" && outcome.resent && (
                <Button type="button" onClick={() => void reload()}>Muat Ulang</Button>
              )}
              {outcome.kind === "uncertain" && !outcome.resent && (
                <Button type="button" disabled={save.isPending} onClick={resend}>Kirim Ulang</Button>
              )}
              {outcome.kind !== "uncertain" && (
                <Button type="submit" disabled={!isReady || save.isPending || outcome.kind === "stale"}>
                  {save.isPending ? "Menyimpan..." : isNew ? "Buat" : "Simpan"}
                </Button>
              )}
            </SheetFooter>
          )}
        </Form>
      </SheetContent>

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Buang perubahan?"
        description="Perubahan pada resep ini belum disimpan."
        confirmLabel="Buang"
        cancelLabel="Batal"
        onConfirm={onClose}
      />
      <ConfirmDialog
        open={uncertainCloseOpen}
        onOpenChange={setUncertainCloseOpen}
        title="Tutup tanpa memastikan status?"
        description="Status simpanan belum pasti. Resep mungkin sudah tersimpan."
        confirmLabel="Tutup"
        cancelLabel="Batal"
        onConfirm={onClose}
      />
    </Sheet>
  );
}
