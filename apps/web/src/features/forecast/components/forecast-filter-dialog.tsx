import { useState } from "react";
import { Check, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { SelectFilter } from "@/components/ui/form/select";
import { formatProductSize } from "@/lib/utils/product-size";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { GENDER } from "@erp/shared";
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Option = { value: string | number; label: string };
export type ForecastFilterValues = Pick<QueryForecastDTO, "category_slug" | "size" | "gender">;

export const countForecastFilters = (values: ForecastFilterValues): number =>
    [values.category_slug, values.size, values.gender].filter((value) => value !== undefined && value !== null).length;

function retainSelected(options: Option[], selected?: string, label = selected): Option[] {
    return selected && !options.some((option) => String(option.value) === selected)
        ? [{ value: selected, label: label ?? selected }, ...options]
        : options;
}

/** Product filters for the Forecast FG table; applied together, kept in the URL like search/status. */
export function ForecastFilterDialog({ values, onApply, onReset }: {
    values: ForecastFilterValues;
    onApply: (filters: ForecastFilterValues) => void;
    onReset: () => void;
}) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<ForecastFilterValues>(values);
    const categories = useItemCategories();
    const categoryOptions = (categories.data ?? []).map((category) => ({ value: category.slug, label: category.name }));
    const sizes = useSizeSelector({ take: 500 });
    const activeCount = countForecastFilters(values);

    const handleOpenChange = (next: boolean) => {
        if (next) setDraft(values);
        setOpen(next);
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button
                    variant={activeCount > 0 ? "default" : "outline"}
                    size="sm"
                    aria-label="Filter produk"
                    className={activeCount > 0 ? "h-9 font-bold shadow-none" : "h-9 font-bold border-border bg-card"}
                >
                    <SlidersHorizontal className="mr-2 h-4 w-4" />
                    Filter
                    {activeCount > 0 && (
                        <Badge variant="secondary" className="ml-2 h-5 min-w-5 border border-primary/30 bg-card px-1.5 text-[10px] font-black text-primary">
                            {activeCount}
                        </Badge>
                    )}
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <SlidersHorizontal className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Filter Produk</DialogTitle>
                        <p className="text-[11px] text-muted-foreground">Saring Forecast berdasarkan kategori, ukuran, atau gender FG</p>
                    </div>
                </DialogHeader>

                <div className="grid grid-cols-1 gap-4 py-4 md:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-extrabold uppercase text-muted-foreground">Kategori / tipe produk</label>
                        <SelectFilter
                            aria-label="Kategori / tipe produk"
                            placeholder="Semua kategori"
                            className="h-9 w-full text-xs font-bold"
                            value={draft.category_slug ?? null}
                            options={retainSelected(categoryOptions, draft.category_slug)}
                            isLoading={categories.isLoading}
                            canSearching
                            onChange={(value) => setDraft({ ...draft, category_slug: String(value) })}
                            onReset={() => setDraft({ ...draft, category_slug: undefined })}
                        />
                        {categories.isError && (
                            <div role="alert" className="text-xs text-destructive">
                                Gagal memuat kategori.
                                <Button variant="ghost" size="sm" onClick={() => void categories.refetch()}>Coba lagi</Button>
                            </div>
                        )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-extrabold uppercase text-muted-foreground">Ukuran</label>
                        <SelectFilter
                            aria-label="Ukuran"
                            placeholder="Semua ukuran"
                            className="h-9 w-full text-xs font-bold"
                            value={draft.size ?? null}
                            options={retainSelected(sizes.options, draft.size === undefined ? undefined : String(draft.size), formatProductSize(draft.size))}
                            isLoading={sizes.isLoading}
                            canSearching
                            onChange={(value) => setDraft({ ...draft, size: Number(value) })}
                            onReset={() => setDraft({ ...draft, size: undefined })}
                        />
                        {sizes.isError && (
                            <div role="alert" className="text-xs text-destructive">
                                Gagal memuat ukuran.
                                <Button variant="ghost" size="sm" onClick={() => void sizes.refetch()}>Coba lagi</Button>
                            </div>
                        )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-extrabold uppercase text-muted-foreground">Gender</label>
                        <SelectFilter
                            aria-label="Gender"
                            placeholder="Semua gender"
                            className="h-9 w-full text-xs font-bold"
                            value={draft.gender ?? null}
                            options={GENDER.map((gender) => ({ value: gender, label: gender }))}
                            onChange={(value) => setDraft({ ...draft, gender: value as (typeof GENDER)[number] })}
                            onReset={() => setDraft({ ...draft, gender: undefined })}
                        />
                    </div>
                </div>

                <DialogFooter className="mt-2 flex flex-row items-center justify-between gap-2 border-t pt-4 sm:justify-between">
                    <Button
                        variant="ghost"
                        size="sm"
                        disabled={activeCount === 0 && countForecastFilters(draft) === 0}
                        onClick={() => { setDraft({}); onReset(); setOpen(false); }}
                        className="h-9 font-bold text-muted-foreground hover:text-foreground disabled:opacity-40"
                    >
                        <RotateCcw className="mr-2 h-4 w-4" /> Reset Semua
                    </Button>
                    <div className="flex items-center gap-2">
                        <Button variant="ghost" size="sm" onClick={() => setOpen(false)} className="h-9 font-bold text-muted-foreground">Batal</Button>
                        <Button size="sm" onClick={() => { onApply(draft); setOpen(false); }} className="h-9 bg-success px-6 font-bold text-success-foreground shadow-none hover:bg-success">
                            <Check className="mr-2 h-4 w-4" /> Terapkan
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
