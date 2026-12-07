import { Controller, useWatch, type Control, type FieldArrayWithId, type FieldValues, type Path } from "react-hook-form";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusPill } from "@/components/ui/status-pill";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type {
  PRODUCTION_RECIPE_INVALID_REASONS,
  ProductionRecipeUnitOptionDTO,
  ResponseProductionRecipeLookupItemDTO,
} from "@erp/shared/production/recipe/recipe.schema";
import type { RecipeFormValues } from "../recipe-form";
import { previewInItemUnit, unitIdFromSelectValue, unitSelectValue } from "../recipe-unit";
import { INVALID_REASON_TEXT } from "./recipe-item-row";
import { RecipeComponentPicker } from "./recipe-component-picker";

/** What a line shows about its component. Keyed by component id; the sheet keeps it beside the form. */
export type RecipeLineLabel = {
  sku: string;
  name: string;
  type: string;
  /** The item unit of the component (BR37). */
  unit: string;
  /** The item unit first, then the other units of its conversion (BR43). Empty for an old response. */
  unitOptions: ProductionRecipeUnitOptionDTO[];
  valid: boolean;
  invalidReason: (typeof PRODUCTION_RECIPE_INVALID_REASONS)[number] | null;
};

export const RECIPE_LINE_GRID = "grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_112px_168px_72px_32px] sm:items-start sm:gap-2";

/**
 * The four field names of one line in a form. The recipe sheet names them `items.<i>.*`; the FG Builder names them
 * `recipe.items.<i>.*` (F2, N6). Each form passes its own typed names, so the row needs no cast.
 */
export type RecipeLineFieldNames<TForm extends FieldValues> = {
  component: Path<TForm>;
  quantity: Path<TForm>;
  unit: Path<TForm>;
  sizeCalc: Path<TForm>;
};

export function recipeSheetLineNames(index: number): RecipeLineFieldNames<RecipeFormValues> {
  return {
    component: `items.${index}.component_item_id`,
    quantity: `items.${index}.quantity`,
    unit: `items.${index}.unit_id`,
    sizeCalc: `items.${index}.use_size_calc`,
  };
}

/** A create has no FG item id yet. The component lookup leaves out the item with this id, so it leaves out none (BR6). */
export const NO_RECIPE_ITEM_ID = "00000000-0000-0000-0000-000000000000";

type Props = {
  control: Control<RecipeFormValues>;
  fields: FieldArrayWithId<RecipeFormValues, "items", "id">[];
  recipeItemId: string;
  labelById: Record<string, RecipeLineLabel>;
  readOnly: boolean;
  onPick: (item: ResponseProductionRecipeLookupItemDTO, index: number) => void;
  onRemove: (index: number) => void;
};

type LineProps<TForm extends FieldValues> = Omit<Props, "fields" | "control"> & {
  control: Control<TForm>;
  names: RecipeLineFieldNames<TForm>;
  index: number;
};

// A watched value arrives typed by the form; the row narrows it by what it is, so no cast is needed.
const textOf = (value: unknown): string => (typeof value === "string" ? value : "");
const unitIdOf = (value: unknown): number | null => (typeof value === "number" ? value : null);

/** One line of the recipe. The same component may appear in two lines (BR35), so each line keeps its own values. */
export function RecipeSheetLine<TForm extends FieldValues>({
  control, names, index, recipeItemId, labelById, readOnly, onPick, onRemove,
}: LineProps<TForm>) {
  // The picker reports the chosen item; the sheet keeps its label for display (BR35: lines stay separate).
  const componentId = textOf(useWatch({ control, name: names.component, exact: true }));
  const quantityText = textOf(useWatch({ control, name: names.quantity, exact: true }));
  const unitId = unitIdOf(useWatch({ control, name: names.unit, exact: true }));
  const label = labelById[componentId] ?? null;
  const unitOptions = label?.unitOptions ?? [];
  // BR39: the exact value in the item unit, only while the line uses another unit and the quantity is valid.
  const itemUnitValue = previewInItemUnit(quantityText, unitId, unitOptions);

  return (
    <div className={cn(RECIPE_LINE_GRID, "rounded-md border border-border bg-card p-3 sm:p-2")}>
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-xs font-semibold text-muted-foreground sm:hidden">Bahan</span>
        <Controller
          control={control}
          name={names.component}
          render={({ field, fieldState }) => (
            <>
              <RecipeComponentPicker
                selectedLabel={label ? `${label.sku} — ${label.name}` : null}
                recipeItemId={recipeItemId}
                disabled={readOnly}
                onSelect={(item) => {
                  field.onChange(item.item_id);
                  onPick(item, index);
                }}
              />
              {fieldState.error?.message && <p className="text-xs text-destructive">{fieldState.error.message}</p>}
            </>
          )}
        />
        {label && (
          <div className="flex flex-wrap items-center gap-1">
            <StatusPill className="border-border bg-card text-muted-foreground">{label.type}</StatusPill>
            {!label.valid && <StatusPill className="border-destructive/25 bg-destructive/10 text-destructive">Tidak valid</StatusPill>}
          </div>
        )}
        {label && !label.valid && label.invalidReason && (
          <p className="text-xs text-destructive">{INVALID_REASON_TEXT[label.invalidReason]}</p>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-xs font-semibold text-muted-foreground sm:hidden">Kuantitas</span>
        <InputForm
          name={names.quantity}
          control={control}
          numberAsString
          inputMode="decimal"
          aria-label="Kuantitas bahan"
          disabled={readOnly}
          className="h-9 text-right text-xs tabular-nums"
        />
        {label && itemUnitValue && <p className="text-xs tabular-nums text-muted-foreground">{`= ${itemUnitValue} ${label.unit}`}</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-xs font-semibold text-muted-foreground sm:hidden">Satuan</span>
        {label && unitOptions.length > 1
          ? (
            <Controller
              control={control}
              name={names.unit}
              render={({ field, fieldState }) => (
                <>
                  <Select
                    value={unitSelectValue(unitOptions, unitIdOf(field.value))}
                    onValueChange={(value) => field.onChange(unitIdFromSelectValue(unitOptions, value))}
                    disabled={readOnly}
                  >
                    <SelectTrigger aria-label="Satuan bahan" aria-invalid={fieldState.error ? true : undefined} className="h-9 w-full text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {unitOptions.map((option, optionIndex) => (
                        <SelectItem key={option.unit_id} value={String(option.unit_id)}>
                          {optionIndex === 0 ? `${option.name} (satuan item)` : option.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {fieldState.error?.message && <p className="text-xs text-destructive">{fieldState.error.message}</p>}
                </>
              )}
            />
          )
          : (
            // A component without a conversion takes its item unit only: plain text, not a select (ui.md F1).
            <span data-unit-text="" className="flex h-9 items-center text-xs text-muted-foreground">{label ? label.unit : "—"}</span>
          )}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-xs font-semibold text-muted-foreground sm:hidden">Size-Calc</span>
        <div className="flex h-9 items-center justify-center">
          <Controller
            control={control}
            name={names.sizeCalc}
            render={({ field }) => (
              <Switch checked={field.value === true} onCheckedChange={field.onChange} disabled={readOnly} aria-label="Size-Calc" />
            )}
          />
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        disabled={readOnly}
        aria-label={label ? `Keluarkan Bahan ${label.sku}` : "Keluarkan Bahan"}
        onClick={() => onRemove(index)}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

/** The header that names each column on wide screens (DS-O01). The FG Builder uses it above its own mixed list. */
export function RecipeLinesHeader() {
  return (
    <div className={cn(RECIPE_LINE_GRID, "hidden px-2 text-[10px] font-extrabold uppercase text-muted-foreground sm:grid")} aria-hidden="true">
      <span>Bahan</span>
      <span>Kuantitas</span>
      <span>Satuan</span>
      <span className="text-center">Size-Calc</span>
      <span />
    </div>
  );
}

/** The lines of the recipe sheet in saved order, with a header that names each column on wide screens (DS-O01). */
export function RecipeSheetLines({ fields, ...lineProps }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <RecipeLinesHeader />
      {fields.map((field, index) => (
        <RecipeSheetLine<RecipeFormValues> key={field.id} index={index} names={recipeSheetLineNames(index)} {...lineProps} />
      ))}
    </div>
  );
}
