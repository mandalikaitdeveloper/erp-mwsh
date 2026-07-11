import { Plus, X, ArrowUp, ArrowDown, AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useFgWarehouseOptions } from "../use.outlet";

interface Props {
    /** Ordered warehouse slugs. Array ORDER is the supply priority (index + 1). */
    value: string[];
    onChange: (next: string[]) => void;
    error?: string;
    disabled?: boolean;
}

/**
 * Ordered multi-picker for an outlet's mandatory FG-warehouse supply route.
 *
 * The BE derives `priority` from the array index (1-based), so ordering is
 * meaningful, not cosmetic — hence add/remove plus explicit move up/down rather
 * than a plain checkbox set. Only active FINISH_GOODS warehouses are offered;
 * the BE rejects anything else with a 400.
 */
export function SupplyWarehousePicker({ value, onChange, error, disabled }: Props) {
    const { options, isLoading, isError } = useFgWarehouseOptions();

    const bySlug = new Map(options.map((w) => [w.slug, w]));
    const available = options.filter((w) => !value.includes(w.slug));

    const add = (slug: string) => onChange([...value, slug]);
    const remove = (slug: string) => onChange(value.filter((s) => s !== slug));

    // Swap with the neighbour — immutable, mirrors the codebase's no-mutation rule.
    const move = (index: number, delta: number) => {
        const target = index + delta;
        if (target < 0 || target >= value.length) return;
        const next = [...value];
        [next[index], next[target]] = [next[target], next[index]];
        onChange(next);
    };

    return (
        <div>
            <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                WAREHOUSE PEMASOK (FG) <span className="text-red-500">*</span>
                <span className="ml-1 font-medium normal-case tracking-normal text-muted-foreground/70">
                    — urutan menentukan prioritas
                </span>
            </label>

            {isLoading && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memuat warehouse FG...
                </div>
            )}

            {isError && (
                <p className="text-[11px] font-medium text-destructive py-2">
                    Gagal memuat daftar warehouse FG.
                </p>
            )}

            {!isLoading && !isError && options.length === 0 && (
                <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5">
                    <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                    <p className="text-[11px] font-medium text-amber-800">
                        Belum ada gudang bertipe <b>Finished Goods</b>. Buat gudang FG dulu di menu
                        Gudang sebelum menambah outlet.
                    </p>
                </div>
            )}

            {/* Selected — ordered, priority = position */}
            {value.length > 0 && (
                <ul className="flex flex-col gap-1.5 mb-2">
                    {value.map((slug, i) => (
                        <li
                            key={slug}
                            className="flex items-center gap-2 rounded-md border border-border bg-card px-2 py-1.5"
                        >
                            <span className="text-[10px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-sm px-1.5 py-0.5 shrink-0">
                                {i + 1}
                            </span>
                            <div className="flex flex-col min-w-0 flex-1">
                                <span className="text-xs font-bold text-foreground truncate">
                                    {bySlug.get(slug)?.name ?? slug}
                                </span>
                                <span className="font-mono text-[9px] text-muted-foreground uppercase truncate">
                                    {slug}
                                </span>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={disabled || i === 0}
                                    aria-label={`Naikkan prioritas ${slug}`}
                                    className="h-6 w-6 p-0"
                                    onClick={() => move(i, -1)}
                                >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={disabled || i === value.length - 1}
                                    aria-label={`Turunkan prioritas ${slug}`}
                                    className="h-6 w-6 p-0"
                                    onClick={() => move(i, 1)}
                                >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={disabled}
                                    aria-label={`Hapus ${slug}`}
                                    className="h-6 w-6 p-0 text-destructive hover:bg-destructive/10"
                                    onClick={() => remove(slug)}
                                >
                                    <X className="h-3.5 w-3.5" />
                                </Button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            {/* Available to add */}
            {available.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {available.map((w) => (
                        <Button
                            key={w.slug}
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={disabled || value.length >= 20}
                            className={cn(
                                "h-7 text-[10px] font-bold border-border text-muted-foreground",
                                "hover:border-primary/40 hover:text-foreground",
                            )}
                            onClick={() => add(w.slug)}
                        >
                            <Plus className="h-3 w-3 mr-1" /> {w.name}
                        </Button>
                    ))}
                </div>
            )}

            {value.length >= 20 && (
                <p className="text-[11px] font-medium text-amber-700 mt-1">
                    Maksimal 20 warehouse pemasok per outlet.
                </p>
            )}

            {error && <p className="text-[11px] font-medium text-red-500 mt-1">{error}</p>}
        </div>
    );
}
