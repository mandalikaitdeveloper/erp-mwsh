import { useEffect, useRef } from "react";
import { Controller, useFormContext, useWatch } from "react-hook-form";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { itemUnitConversionQueries } from "../item-unit-conversion.queries";

type ConversionForm = { unit: string; unit_conversion_id?: number | null };
function formatDecimal(value: string): string {
  const [integer, fraction] = value.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return fraction ? `${grouped},${fraction}` : grouped;
}
export function ItemUnitConversionSummary({ id }: { id: number | null | undefined }) {
  const detail = useQuery(itemUnitConversionQueries.detail(id ?? null));
  if (!id) return <span>Tanpa konversi</span>;
  if (detail.isLoading) return <span>Memuat konversi...</span>;
  if (detail.isError) return <span role="alert">Konversi tidak dapat dimuat.</span>;
  if (!detail.data) return null;
  return <div className="space-y-1">
    <p>{detail.data.name}</p>
    {detail.data.units.filter(({ unit }) => unit.id !== detail.data.base_unit.id).map(({ unit, value_in_base }) => (
      <p key={unit.id} className="text-sm text-muted-foreground">
        1 {unit.name} = {formatDecimal(value_in_base)} {detail.data.base_unit.name}
      </p>
    ))}
  </div>;
}
export function ItemUnitConversionField() {
  const { control, setValue, formState: { errors } } = useFormContext<ConversionForm>();
  const unit = useWatch({ control, name: "unit" });
  const id = useWatch({ control, name: "unit_conversion_id" });
  const previous = useRef({ unit, id });
  const units = useUnitSelector({ search: unit || undefined, take: 100 });
  const unitId = units.data?.items.find((item) => item.name === unit)?.id ?? null;
  const list = useInfiniteQuery(itemUnitConversionQueries.list(unitId));
  const selected = useQuery(itemUnitConversionQueries.detail(id ?? null));
  const options = list.data?.pages.flatMap((page) => page.items) ?? [];
  useEffect(() => {
    if (previous.current.unit !== unit && id != null && previous.current.id === id) {
      setValue("unit_conversion_id", null, { shouldDirty: true, shouldValidate: true });
    }
    previous.current = { unit, id };
  }, [unit, id, setValue]);
  return <div className="space-y-2">
    <label htmlFor="item-unit-conversion" className="text-sm font-medium">Konversi</label>
    <Controller
      control={control}
      name="unit_conversion_id"
      render={({ field }) => (
        <Select
          value={field.value == null ? "none" : String(field.value)}
          onValueChange={(value) => field.onChange(value === "none" ? null : Number(value))}
        >
          <SelectTrigger
            id="item-unit-conversion"
            className="w-full"
            aria-invalid={!!errors.unit_conversion_id}
          >
            <SelectValue placeholder="Tanpa konversi" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Tanpa konversi</SelectItem>
            {selected.data && selected.data.base_unit.id === unitId && !options.some((option) => option.id === selected.data.id) && (
              <SelectItem value={String(selected.data.id)}>{selected.data.name}</SelectItem>
            )}
            {options.map((option) => (
              <SelectItem key={option.id} value={String(option.id)}>{option.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
    {errors.unit_conversion_id?.message && (
      <p role="alert" className="text-sm text-destructive">{errors.unit_conversion_id.message}</p>
    )}
    {units.isLoading || (unitId !== null && list.isLoading) ? <p>Memuat konversi...</p>
      : list.isError || units.isError ? <p role="alert">Konversi tidak dapat dimuat.</p>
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
