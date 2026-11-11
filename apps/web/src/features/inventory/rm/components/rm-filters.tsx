import type { QueryRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { SelectFilter } from "@/components/ui/form/select";
import { useRMCategorySelector } from "@/features/master/rm-category/use.rm-category";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";

type Filters = Pick<QueryRMDTO, "category_slug" | "unit_slug" | "supplier_slug">;

interface Props {
    filters: Filters;
    onChange: (filters: Filters) => void;
}

export function RMFilters({ filters, onChange }: Props) {
    const { options: categories, isLoading: loadingCategories } = useRMCategorySelector();
    const { options: units, isLoading: loadingUnits } = useUnitSelector();
    const suppliers = useReadableSupplierOptions();

    const controls = [
        { field: "category_slug", label: "Kategori Bahan Baku", placeholder: "Semua Kategori", options: categories, isLoading: loadingCategories },
        { field: "unit_slug", label: "Satuan Bahan Baku", placeholder: "Semua Satuan", options: units, isLoading: loadingUnits },
        {
            field: "supplier_slug", label: "Supplier Bahan Baku", placeholder: "Semua Supplier",
            options: suppliers.suppliers.map(({ slug, name }) => ({ value: slug, label: name })),
            isLoading: suppliers.isLoading,
        },
    ] as const;

    return controls.map(({ field, label, placeholder, options, isLoading }) => {
        const selected = filters[field];
        const visibleOptions = selected && !options.some(({ value }) => value === selected)
            ? [{ value: selected, label: selected }, ...options]
            : options;
        return (
            <SelectFilter key={field} aria-label={label} placeholder={placeholder}
                value={selected ?? null} options={visibleOptions} isLoading={isLoading} canSearching
                onChange={(value) => onChange({ [field]: String(value) })}
                onReset={() => onChange({ [field]: undefined })}
            />
        );
    });
}
