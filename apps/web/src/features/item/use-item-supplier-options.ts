import { useMemo } from "react";
import type { ResponseItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import { mergeSupplierOptions, type SupplierOption } from "@/features/suppliers/components/supplier-picker";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";
import { itemSupplierFallbackOptions } from "./item-supplier-form";

const NO_LINKS: readonly ResponseItemSupplierDTO[] = [];

// The suppliers a supplier row can show: the readable master list, plus the stored links of the item
// (the picker needs them even when the list page does not hold them, ui.md, RM edit).
export function useItemSupplierOptions(loadedSuppliers: readonly ResponseItemSupplierDTO[] = NO_LINKS): SupplierOption[] {
  const { suppliers: readable } = useReadableSupplierOptions();
  return useMemo<SupplierOption[]>(() => mergeSupplierOptions(
    readable.map((supplier) => ({
      slug: supplier.slug,
      name: supplier.name,
      currency: supplier.currency,
      country: supplier.country,
    })),
    itemSupplierFallbackOptions(loadedSuppliers),
  ), [readable, loadedSuppliers]);
}
