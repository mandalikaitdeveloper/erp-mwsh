import { GENDER, ITEM_STATUS } from "@erp/shared";
import type { QueryFGDTO } from "@erp/shared/inventory/fg/fg.schema";
import { Button } from "@/components/ui/button";
import { SelectFilter } from "@/components/ui/form/select";
import { useFGCategorySelector } from "@/features/master/fg-category/use.fg-category-picker";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { formatProductSize } from "@/lib/utils/product-size";
import { FG_STATUS_LABEL } from "../fg.labels";

interface Option {
    value: string | number;
    label: string;
}

type FilterValues = Pick<QueryFGDTO, "gender" | "status" | "category_slug" | "size">;

interface Props extends FilterValues {
    showStatus: boolean;
    isTrashMode: boolean;
    onChange: (filters: FilterValues) => void;
}

const STATUS_OPTIONS = ITEM_STATUS.map((status) => ({ value: status, label: FG_STATUS_LABEL[status] }));
const GENDER_OPTIONS = GENDER.map((gender) => ({ value: gender, label: gender }));

function retainSelected(options: Option[], selected?: string | number, label = String(selected)): Option[] {
    return selected !== undefined && !options.some((option) => String(option.value) === String(selected))
        ? [{ value: selected, label }, ...options]
        : options;
}

export function FGFilters({ gender, status, category_slug, size, showStatus, isTrashMode, onChange }: Props) {
    const categories = useFGCategorySelector({ take: 500 });
    const sizes = useSizeSelector({ take: 500 });

    return (
        <>
            <div className="min-w-0">
                <SelectFilter
                    aria-label="Kategori Produk"
                    placeholder="Semua Kategori"
                    value={category_slug ?? null}
                    options={retainSelected(categories.options, category_slug)}
                    isLoading={categories.isLoading}
                    canSearching
                    onChange={(value) => onChange({ category_slug: String(value) })}
                    onReset={() => onChange({ category_slug: undefined })}
                />
                {categories.isError && (
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => void categories.refetch()}>
                        Muat Ulang Kategori
                    </Button>
                )}
            </div>
            <div className="min-w-0">
                <SelectFilter
                    aria-label="Ukuran"
                    placeholder="Semua Ukuran"
                    value={size ?? null}
                    options={retainSelected(sizes.options, size, formatProductSize(size))}
                    isLoading={sizes.isLoading}
                    canSearching
                    onChange={(value) => onChange({ size: Number(value) })}
                    onReset={() => onChange({ size: undefined })}
                />
                {sizes.isError && (
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => void sizes.refetch()}>
                        Muat Ulang Ukuran
                    </Button>
                )}
            </div>
            {showStatus && (
                <SelectFilter
                    aria-label="Status Produk"
                    placeholder="Semua Status"
                    value={status ?? null}
                    options={isTrashMode ? STATUS_OPTIONS : STATUS_OPTIONS.filter(({ value }) => value !== "DISCONTINUE")}
                    onChange={(value) => onChange({ status: ITEM_STATUS.find((option) => option === value) })}
                    onReset={() => onChange({ status: undefined })}
                />
            )}
            <SelectFilter
                aria-label="Gender"
                placeholder="Semua Gender"
                value={gender ?? null}
                options={GENDER_OPTIONS}
                onChange={(value) => onChange({ gender: GENDER.find((option) => option === value) })}
                onReset={() => onChange({ gender: undefined })}
            />
        </>
    );
}
