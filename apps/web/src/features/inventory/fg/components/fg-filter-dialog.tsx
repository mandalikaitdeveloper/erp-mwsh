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

interface Option {
    value: string | number;
    label: string;
}

interface FilterValues {
    gender?: (typeof GENDER)[number];
    status?: FGStatusEnumDTO;
}

interface Props extends FilterValues {
    activeCount: number;
    onApply: (filters: FilterValues) => void;
    onReset: () => void;
}

// category/size/unit filters were dropped: the flamboyan inventory router exposes
// only `/fg` (no category/size/unit list endpoints to populate id-based dropdowns,
// and category/unit are free-text strings the BE getOrCreate-s by name).
const STATUS_OPTIONS: Option[] = FG_STATUS.map((s) => ({ value: s, label: s }));

export function FGFilterDialog({
    gender,
    status,
    activeCount,
    onApply,
    onReset,
}: Props) {
    const [open, setOpen] = useState(false);
    const initial = (): FilterValues => ({ gender, status });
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
                            Saring data berdasarkan status atau gender
                        </p>
                    </div>
                </DialogHeader>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                    <div className="flex flex-col gap-1.5">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Status
                        </label>
                        <SelectFilter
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
