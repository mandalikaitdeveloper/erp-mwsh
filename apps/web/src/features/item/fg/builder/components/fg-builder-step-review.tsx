import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { formatProductSize } from "@/lib/utils/product-size";
import { formatQuantity, formatUnitPrice } from "@/lib/utils";
import { parseRecipeQuantity } from "@/features/production/recipe/recipe-form";
import { previewInItemUnit, selectedUnitOption } from "@/features/production/recipe/recipe-unit";
import type { RecipeLineLabel } from "@/features/production/recipe/components/recipe-sheet-lines";
import type { ResponseItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import { FORECAST_ROLE_LABEL } from "@erp/shared";
import { ITEM_GENDER_LABEL, ITEM_STATUS_LABEL } from "@/features/item/components/item-labels";
import { useItemSupplierOptions } from "@/features/item/use-item-supplier-options";
import type { SupplierOption } from "@/features/suppliers/components/supplier-picker";
import type { ItemSupplierFormRow } from "@/features/item/item-supplier-form";
import { ItemUnitConversionSummary } from "@/features/item/components/item-unit-conversion-field";
import type { FgBuilderFormValues } from "../builder.schema";
import type { FgBuilderRecipeValues } from "../builder-recipe";

type EditableStep = "identitas" | "detail" | "forecast" | "resep" | "pembelian";

/** What the section "Resep" needs beyond the form values (BR54). Absent without `production:recipe:write` (BR49). */
export interface FgBuilderRecipeReview {
  /** SKU, name, and units of the components, by component id. */
  labelById: Record<string, RecipeLineLabel>;
  /** An edit: an unchanged step keeps the stored recipe. */
  edit: boolean;
  /** The save sends the recipe (a changed step, or a create with a line). */
  sends: boolean;
  /** The stored recipe of an edit; null while it is not loaded or its load failed. An edit that sends no recipe shows these lines. */
  stored: FgBuilderRecipeValues | null;
  /** One stable key per form line, in line order: the useFieldArray field id (FT08). A component can repeat. */
  keys: readonly string[];
  /** The stored line id of each line of `stored`, in the same order (FT08). */
  storedLineIds: readonly (number | undefined)[];
}

/** The name of the picked group, for the section "Forecast". The section shows only for an editor with the forecast keys (BR12). */
export interface FgBuilderForecastReview {
  groupName: string | undefined;
}

interface FgBuilderStepReviewProps {
  values: FgBuilderFormValues;
  forecast?: FgBuilderForecastReview;
  recipe?: FgBuilderRecipeReview;
  /** The stored rows of the item, so the names of the rows show when the supplier list does not hold them. */
  loadedSuppliers?: readonly ResponseItemSupplierDTO[];
  /** One stable key per supplier row, in row order: the useFieldArray field id (R2-1). Names can repeat or change. */
  supplierKeys: readonly string[];
  /** Goes back to the step of one summary section. Nothing is saved here. */
  onEdit: (step: EditableStep) => void;
}

/** Step Tinjau: a read-only summary per section, each with Ubah back to its step. Tambah or Simpan saves it. */
export function FgBuilderStepReview({ values, forecast, recipe, loadedSuppliers, supplierKeys, onEdit }: FgBuilderStepReviewProps) {
  const supplierOptions = useItemSupplierOptions(loadedSuppliers);
  const identitas: Array<[string, string]> = [
    ["SKU", values.sku],
    ["Nama", values.name],
    ["Kategori", values.category],
    ["Satuan", values.unit],
  ];
  const planned = values.plan_purchase === true;
  const detail: Array<[string, string]> = [
    ["Ukuran", formatProductSize(values.size)],
    ["Gender", values.gender ? ITEM_GENDER_LABEL[values.gender] : "—"],
    ["Others", values.is_others ? "Ya" : "Tidak"],
    ["Status", values.status ? ITEM_STATUS_LABEL[values.status] : "—"],
    ["Deskripsi", values.description || "—"],
  ];
  const rows = values.suppliers ?? [];

  return (
    <section aria-label="Tinjau" className="flex flex-col gap-4">
      <ReviewSection title="Identitas" rows={identitas} onEdit={() => onEdit("identitas")}>
        <div className="text-sm">
          <p className="text-muted-foreground">Konversi</p>
          <ItemUnitConversionSummary id={values.unit_conversion_id} />
        </div>
      </ReviewSection>
      <ReviewSection title="Detail" rows={detail} onEdit={() => onEdit("detail")} />
      {forecast && values.forecast && (
        <ReviewSection title="Forecast" rows={forecastRows(values.forecast, forecast.groupName)} onEdit={() => onEdit("forecast")} />
      )}
      {recipe && (
        <ReviewSection title="Resep" rows={[]} onEdit={() => onEdit("resep")}>
          <RecipeLines values={values} recipe={recipe} />
        </ReviewSection>
      )}
      <ReviewSection
        title="Pembelian"
        rows={[
          ["Rencanakan Pembelian", planned ? "Ya" : "Tidak"],
          ["Wajib uji khusus", planned && values.special_test_required === true ? "Ya" : "Tidak"],
        ]}
        onEdit={() => onEdit("pembelian")}
      >
        {planned && <SupplierLines rows={rows} keys={supplierKeys} options={supplierOptions} />}
      </ReviewSection>
    </section>
  );
}

function forecastRows(values: NonNullable<FgBuilderFormValues["forecast"]>, groupName: string | undefined): Array<[string, string]> {
  const group = values.group;
  return [
    ["Grup Forecast", group ? (groupName ?? "Grup terpilih") : "Tanpa grup"],
    ["Peran", group?.role ? FORECAST_ROLE_LABEL[group.role] : "—"],
    ["Z value", values.z_value],
    ["Lead time (hari)", values.lead_time],
    ["Safety %", values.safety_percentage],
  ];
}

interface RecipeLinesProps {
  values: FgBuilderFormValues;
  recipe: FgBuilderRecipeReview;
}

// BR54: per line the SKU and name, the quantity with its unit, the value in the item unit, "Size-Calc", and "Baru" for a new RM item.
// An edit that did not change the step shows "Resep tidak diubah" above the stored lines (Q-F2-7).
function RecipeLines({ values, recipe }: RecipeLinesProps) {
  // FS09: an edit that does not send the recipe keeps the stored one, so the section shows the stored lines, not the form values.
  const keepsStored = recipe.edit && !recipe.sends;
  // The recipe did not load: the stored lines are unknown, so the section shows no line.
  if (keepsStored && recipe.stored === null) return <p className="text-sm text-muted-foreground">Resep tidak diubah</p>;
  const shown = keepsStored ? recipe.stored : (values.recipe ?? null);
  const lines = shown?.items ?? [];
  if (lines.length === 0) return <p className="text-sm text-muted-foreground">Tanpa resep</p>;
  // A create that does not send its lines (status New Launching) saves no recipe.
  if (!recipe.edit && !recipe.sends) return <p className="text-sm text-muted-foreground">Tanpa resep</p>;
  const description = shown?.description.trim() ?? "";

  return (
    <div className="flex flex-col gap-3">
      {keepsStored && <p className="text-sm text-muted-foreground">Resep tidak diubah</p>}
      <ul className="flex flex-col gap-2 text-sm text-foreground">
        {lines.map((line, index) => {
          // FT08: a stored line is keyed by its line id, a form line by its field id. `index` only reads the parallel key list.
          const key = keepsStored ? `stored-${recipe.storedLineIds[index]}` : `field-${recipe.keys[index]}`;
          const label = recipe.labelById[line.component_item_id];
          const quantity = formatQuantity(parseRecipeQuantity(line.quantity), 6);
          const unitName = line.new_item
            ? line.new_item.unit
            : (selectedUnitOption(label?.unitOptions ?? [], line.unit_id)?.name ?? label?.unit ?? "");
          const preview = line.new_item || !label ? null : previewInItemUnit(line.quantity, line.unit_id, label.unitOptions);
          const sku = line.new_item ? line.new_item.sku : (label?.sku ?? "—");
          const name = line.new_item ? line.new_item.name : (label?.name ?? "");
          return (
            <li key={key} className="flex min-w-0 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2 break-words font-medium">
                <span className="font-mono text-xs font-bold">{sku}</span>
                <span>{name}</span>
                {line.new_item && <StatusPill className="border-success/25 bg-success/10 text-success">Baru</StatusPill>}
              </span>
              <span className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                <span className="tabular-nums">{`${quantity} ${unitName}`}</span>
                {preview && label && <span className="tabular-nums">{`= ${preview} ${label.unit}`}</span>}
                <span>{line.use_size_calc ? "× ukuran FG" : "per FG"}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <dl className="flex min-w-0 flex-col gap-0.5">
        <dt className="text-xs text-muted-foreground">Keterangan</dt>
        <dd className="break-words text-sm font-medium text-foreground">{description || "—"}</dd>
      </dl>
    </div>
  );
}

interface SupplierLinesProps {
  rows: ItemSupplierFormRow[];
  keys: readonly string[];
  options: readonly SupplierOption[];
}

// One line per supplier row: the name, "Utama" for the preferred row, and the unit price in its currency.
// The key is the row's field id, so two rows with one inline name keep apart (R2-1).
function SupplierLines({ rows, keys, options }: SupplierLinesProps) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Belum ada supplier.</p>;
  return (
    <ul className="flex flex-col gap-1 text-sm text-foreground">
      {rows.map((row, index) => {
        const name = row.new_supplier?.name || options.find((option) => option.slug === row.supplier_slug)?.name || "—";
        const price = row.currency === "" || row.unit_price === "" ? "—" : formatUnitPrice(Number(row.unit_price), row.currency);
        return (
          <li key={keys[index]} className="break-words">
            {name}{row.is_preferred ? " · Utama" : ""} · {price}
          </li>
        );
      })}
    </ul>
  );
}

interface ReviewSectionProps {
  title: string;
  rows: Array<[string, string]>;
  onEdit: () => void;
  children?: ReactNode;
}

function ReviewSection({ title, rows, onEdit, children }: ReviewSectionProps) {
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground">{title}</h3>
        <Button type="button" variant="ghost" size="sm" onClick={onEdit}>Ubah</Button>
      </div>
      {rows.length > 0 && (
        <dl className="grid grid-cols-1 gap-3">
          {rows.map(([label, value]) => (
            <div key={label} className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="break-words text-sm font-medium text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children && <div className={rows.length > 0 ? "mt-3" : undefined}>{children}</div>}
    </div>
  );
}
