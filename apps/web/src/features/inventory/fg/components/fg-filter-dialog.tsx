import { formatProductSize } from "@/lib/utils/product-size";
import { useState } from "react";
import { SlidersHorizontal, Check, RotateCcw } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SelectFilter } from "@/components/ui/form/select";
import { GENDER, FG_STATUS, type FGStatusEnumDTO } from "@erp/shared";
import { useFGCategorySelector } from "@/features/master/fg-category/use.fg-category-picker";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import type { QueryFGDTO } from "@erp/shared/inventory/fg/fg.schema";

interface Option {
    value: string | number;
    label: string;
}

type FilterValues = Pick<QueryFGDTO, "gender" | "status" | "category_slug" | "size">;

interface Props extends FilterValues {
    activeCount: number;
    onApply: (filters: FilterValues) => void;
    onReset: () => void;
}

const STATUS_OPTIONS: Option[] = FG_STATUS.map((s) => ({ value: s, label: s }));

function retainSelected(options: Option[], selected?: string, label = selected): Option[] {
    return selected && !options.some((option) => String(option.value) === selected)
        ? [{ value: selected, label: label ?? selected }, ...options]
        : options;
}

export function FGFilterDialog({
    gender,
    status,
    category_slug,
    size,
    activeCount,
    onApply,
    onReset,
}: Props) {
    const [open, setOpen] = useState(false);
    const categories = useFGCategorySelector({ take: 500 });
    const sizes = useSizeSelector({ take: 500 });
    const initial = (): FilterValues => ({ gender, status, category_slug, size });
    const [draft, setDraft] = useState<FilterValues>(initial);

    const handleOpenChange = (next: boolean) => {
        if (next) setDraft(initial());
        setOpen(next);
    };

    const handleApply = () => {
        onApply(draft);
        setOpen(false);
    };

    const handleResetAll = () => {
        setDraft({});
        onReset();
        setOpen(false);
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button
                    variant={activeCount > 0 ? "default" : "outline"}
                    size="sm"
                    className={
                        activeCount > 0
                            ? "h-9 font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                            : "h-9 font-bold border-border"
                    }
                >
                    <SlidersHorizontal className="h-4 w-4 mr-2" />
                    Filter
                    {activeCount > 0 && (
                        <Badge
                            variant="secondary"
                            className="ml-2 h-5 min-w-5 px-1.5 bg-card text-primary border border-primary/30 font-black text-[10px]"
                        >
                            {activeCount}
                        </Badge>
                    )}
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <SlidersHorizontal className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Filter Produk
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            Saring data berdasarkan status, gender, kategori, atau ukuran
                        </p>
                    </div>
                </DialogHeader>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                    <div className="flex flex-col gap-1.5">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Kategori / tipe produk
                        </label>
                        <SelectFilter
                            aria-label="Kategori / tipe produk"
                            placeholder="Semua kategori"
                            className="h-9 text-xs font-bold w-full"
                            value={draft.category_slug ?? null}
                            options={retainSelected(categories.options, draft.category_slug)}
                            isLoading={categories.isLoading}
                            canSearching
                            onChange={(value) => setDraft({ ...draft, category_slug: String(value) })}
                            onReset={() => setDraft({ ...draft, category_slug: undefined })}
                        />
                        {categories.isLoading && <p role="status" className="text-xs text-muted-foreground">Memuat kategori...</p>}
                        {categories.isError && (
                            <div role="alert" className="text-xs text-destructive">
                                Gagal memuat kategori.
                                <Button variant="ghost" size="sm" onClick={() => void categories.refetch()}>Coba lagi kategori</Button>
                            </div>
                        )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Ukuran
                        </label>
                        <SelectFilter
                            aria-label="Ukuran"
                            placeholder="Semua ukuran"
                            className="h-9 text-xs font-bold w-full"
                            value={draft.size ?? null}
                            options={retainSelected(sizes.options, draft.size === undefined ? undefined : String(draft.size), formatProductSize(draft.size))}
                            isLoading={sizes.isLoading}
                            canSearching
                            onChange={(value) => setDraft({ ...draft, size: Number(value) })}
                            onReset={() => setDraft({ ...draft, size: undefined })}
                        />
                        {sizes.isLoading && <p role="status" className="text-xs text-muted-foreground">Memuat ukuran...</p>}
                        {sizes.isError && (
                            <div role="alert" className="text-xs text-destructive">
                                Gagal memuat ukuran.
                                <Button variant="ghost" size="sm" onClick={() => void sizes.refetch()}>Coba lagi ukuran</Button>
                            </div>
                        )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Status
                        </label>
                        <SelectFilter
                            aria-label="Status"
                            placeholder="Semua status"
                            className="h-9 text-xs font-bold w-full"
                            value={draft.status ?? null}
                            onChange={(val) =>
                                setDraft({ ...draft, status: val as FGStatusEnumDTO })
                            }
                            onReset={() => setDraft({ ...draft, status: undefined })}
                            options={STATUS_OPTIONS}
                        />
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Gender
                        </label>
                        <SelectFilter
                            placeholder="Semua gender"
                            className="h-9 text-xs font-bold w-full"
                            value={draft.gender ?? null}
                            onChange={(val) =>
                                setDraft({ ...draft, gender: val as (typeof GENDER)[number] })
                            }
                            onReset={() => setDraft({ ...draft, gender: undefined })}
                            options={GENDER.map((g) => ({ value: g, label: g }))}
                        />
                    </div>
                </div>

                <DialogFooter className="flex flex-row items-center justify-between gap-2 border-t pt-4 mt-2 sm:justify-between">
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleResetAll}
                        disabled={activeCount === 0}
                        className="h-9 font-bold text-muted-foreground hover:text-foreground disabled:opacity-40"
                    >
                        <RotateCcw className="h-4 w-4 mr-2" /> Reset Semua
                    </Button>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setOpen(false)}
                            className="h-9 font-bold text-muted-foreground"
                        >
                            Batal
                        </Button>
                        <Button
                            size="sm"
                            onClick={handleApply}
                            className="h-9 font-bold bg-success hover:bg-success text-success-foreground shadow-none px-6"
                        >
                            <Check className="h-4 w-4 mr-2" /> Terapkan
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
