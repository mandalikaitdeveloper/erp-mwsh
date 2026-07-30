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

interface Option {
    value: string | number;
    label: string;
}

interface FilterValues {
    category_slug?: string;
    unit_slug?: string;
    supplier_slug?: string;
}

interface Props extends FilterValues {
    categoryOptions: Option[];
    unitOptions: Option[];
    supplierOptions: Option[];
    isLoading?: boolean;
    activeCount: number;
    onApply: (filters: FilterValues) => void;
    onReset: () => void;
}

export function RMFilterDialog({
    category_slug,
    unit_slug,
    supplier_slug,
    categoryOptions,
    unitOptions,
    supplierOptions,
    isLoading,
    activeCount,
    onApply,
    onReset,
}: Props) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<FilterValues>({ category_slug, unit_slug, supplier_slug });

    const handleOpenChange = (next: boolean) => {
        if (next) setDraft({ category_slug, unit_slug, supplier_slug });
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
                            Filter Raw Material
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            Saring data berdasarkan kategori, unit, atau supplier
                        </p>
                    </div>
                </DialogHeader>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                    <div className="flex flex-col gap-1.5">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Kategori
                        </label>
                        <SelectFilter
                            canSearching
                            placeholder="Semua kategori"
                            className="h-9 text-xs font-bold w-full"
                            value={draft.category_slug ?? null}
                            onChange={(val) =>
                                setDraft({ ...draft, category_slug: val ? String(val) : undefined })
                            }
                            onReset={() => setDraft({ ...draft, category_slug: undefined })}
                            options={categoryOptions}
                            isLoading={isLoading}
                        />
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Unit (UOM)
                        </label>
                        <SelectFilter
                            canSearching
                            placeholder="Semua unit"
                            className="h-9 text-xs font-bold w-full"
                            value={draft.unit_slug ?? null}
                            onChange={(val) =>
                                setDraft({ ...draft, unit_slug: val ? String(val) : undefined })
                            }
                            onReset={() => setDraft({ ...draft, unit_slug: undefined })}
                            options={unitOptions}
                            isLoading={isLoading}
                        />
                    </div>

                    <div className="flex flex-col gap-1.5 md:col-span-2">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Supplier / Vendor
                        </label>
                        <SelectFilter
                            canSearching
                            placeholder="Semua supplier"
                            className="h-9 text-xs font-bold w-full"
                            value={draft.supplier_slug ?? null}
                            onChange={(val) =>
                                setDraft({ ...draft, supplier_slug: val ? String(val) : undefined })
                            }
                            onReset={() => setDraft({ ...draft, supplier_slug: undefined })}
                            options={supplierOptions}
                            isLoading={isLoading}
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
