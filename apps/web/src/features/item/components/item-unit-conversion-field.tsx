import type { ComponentProps } from "react";
import { Controller, useFormContext, useWatch } from "react-hook-form";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { SelectFilter } from "@/components/ui/form/select";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { formatUnitConversionDecimal } from "@/features/master/unit-conversion/unit-conversion-format";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { itemUnitConversionQueries } from "../item-unit-conversion.queries";

type ConversionForm = { unit: string; unit_conversion_id?: number | null };
type SummaryProps = { id: number | null | undefined };
export function ItemUnitConversionSummary({ id }: SummaryProps) {
  const detail = useQuery(itemUnitConversionQueries.detail(id ?? null));
  if (!id) return <span>Tanpa konversi</span>;
  if (detail.isLoading) return <span>Memuat konversi...</span>;
  if (detail.isError) return <span role="alert" className="text-sm text-destructive">Konversi tidak dapat dimuat.</span>;
  if (!detail.data) return null;
  return <div className="space-y-1">
    <p>{detail.data.name}</p>
    {detail.data.units.filter(({ unit }) => unit.id !== detail.data.base_unit.id).map(({ unit, value_in_base }) => (
      <p key={unit.id} className="text-sm text-muted-foreground">
        1 {unit.name} = {formatUnitConversionDecimal(value_in_base)} {detail.data.base_unit.name}
      </p>
    ))}
  </div>;
}
export function ItemUnitField(props: ComponentProps<typeof EnhancedCreatableCombobox>) {
  const { control, setValue } = useFormContext<ConversionForm>();
  const id = useWatch({ control, name: "unit_conversion_id" });
  const selected = useQuery(itemUnitConversionQueries.detail(id ?? null));
  const changeUnit = (value: string) => {
    const base = selected.data?.base_unit.name;
    if (id != null && (!base || base.trim().toLowerCase() !== value.trim().toLowerCase())) {
      setValue("unit_conversion_id", null, { shouldDirty: true, shouldValidate: true });
    }
    return value;
  };
  return <EnhancedCreatableCombobox {...props} valueParser={changeUnit} />;
}
export function ItemUnitConversionField() {
  const { control, formState: { errors } } = useFormContext<ConversionForm>();
  const unit = useWatch({ control, name: "unit" });
  const id = useWatch({ control, name: "unit_conversion_id" });
  const units = useUnitSelector({ search: unit || undefined, take: 100 });
  const normalizedUnit = (unit ?? "").trim().toLowerCase();
  const unitId = units.data?.items.find((item) => item.name.trim().toLowerCase() === normalizedUnit)?.id ?? null;
  const list = useInfiniteQuery(itemUnitConversionQueries.list(unitId));
  const selected = useQuery(itemUnitConversionQueries.detail(id ?? null));
  const options = list.data?.pages.flatMap((page) => page.items) ?? [];
  return <div className="space-y-2">
    <Controller
      name="unit_conversion_id"
      control={control}
      render={({ field }) => <div className="space-y-1.5">
        <label htmlFor="unit_conversion_id" className="block uppercase text-[10px] font-extrabold text-muted-foreground">Konversi</label>
        <SelectFilter
          id="unit_conversion_id"
          variant="outline"
          aria-invalid={Boolean(errors.unit_conversion_id)}
          className={errors.unit_conversion_id ? "[&_button]:border-destructive" : undefined}
          value={field.value == null ? "none" : String(field.value)}
          onChange={(value) => field.onChange(value === "none" ? null : Number(value))}
          options={[
            { value: "none", label: "Tanpa konversi" },
            ...(selected.data && selected.data.base_unit.id === unitId && !options.some((option) => option.id === selected.data.id)
              ? [{ value: String(selected.data.id), label: selected.data.name }]
              : []),
            ...options.map((option) => ({ value: String(option.id), label: option.name })),
          ]}
        />
        {errors.unit_conversion_id?.message && <p role="alert" className="text-sm text-destructive">{errors.unit_conversion_id.message}</p>}
      </div>}
    />
    {units.isLoading || (unitId !== null && list.isLoading) ? <p>Memuat konversi...</p>
      : list.isError || units.isError ? <p role="alert" className="text-sm text-destructive">Konversi tidak dapat dimuat.</p>
      : unit && options.length === 0 && !list.hasNextPage && id == null && (
        <p className="text-sm text-muted-foreground">Belum ada konversi dengan satuan dasar {unit}</p>
      )}
    {list.hasNextPage && (
      <Button
        type="button"
        variant="outline"
        onClick={() => void list.fetchNextPage()}
        disabled={list.isFetchingNextPage}
      >
        Muat lagi
      </Button>
    )}
    {id != null && <ItemUnitConversionSummary id={id} />}
  </div>;
}
