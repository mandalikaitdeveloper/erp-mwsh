import { useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import type { ResponseSupplierOptionsDTO } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type SupplierOption = ResponseSupplierOptionsDTO["suppliers"][number];

export const CURRENT_SUPPLIER_TEXT = "Supplier saat ini";
export const SUPPLIER_CHANGE_NO_SUPPLIER_TEXT = "Belum ada supplier lain yang terhubung dengan item ini. Tambahkan di master item.";

/** What the picker shows of a chosen supplier. */
export type ChosenSupplier = Pick<SupplierOption, "slug" | "name" | "category" | "currency">;

interface SupplierChangeSupplierSectionProps {
    /** The supplier of the draft now: the first option (U6, BR5). */
    current: ChosenSupplier;
    /** The chosen supplier. It stays visible while the options reload, also when it is no longer among them. */
    chosen: ChosenSupplier | null;
    options: ResponseSupplierOptionsDTO | undefined;
    isLoading: boolean;
    error: unknown;
    onRetry: () => void;
    /** Item name of a line slug, for "Preferred untuk <item>". */
    itemNameOf: (lineSlug: string) => string;
    disabled: boolean;
    fieldError?: string;
    onChange: (supplier: ChosenSupplier) => void;
}

const baseText = (supplier: ChosenSupplier): string => `${supplier.name} · ${supplier.category} · ${supplier.currency}`;

/** One option: name, category, currency, how many items it supports, and the items it is preferred for (PU2 BR3). */
function optionText(option: SupplierOption, lineCount: number, itemNameOf: (lineSlug: string) => string): string {
    const base = `${baseText(option)} · Mendukung ${option.covered_line_count} dari ${lineCount} item`;
    return option.is_preferred_for.length > 0 ? `${base} (Preferred untuk ${option.is_preferred_for.map(itemNameOf).join(", ")})` : base;
}

/** "Supplier" (ui.md U6): a searchable picker. The current supplier is first; the active suppliers that hold a link to a moved item follow. */
export function SupplierChangeSupplierSection({ current, chosen, options, isLoading, error, onRetry, itemNameOf, disabled, fieldError, onChange }: SupplierChangeSupplierSectionProps) {
    const [open, setOpen] = useState(false);
    const suppliers = options?.suppliers ?? [];
    const choose = (supplier: ChosenSupplier) => {
        setOpen(false);
        onChange({ slug: supplier.slug, name: supplier.name, category: supplier.category, currency: supplier.currency });
    };
    return (
        <section aria-labelledby="supplier-change-supplier" className="flex flex-col gap-3">
            <h3 id="supplier-change-supplier" className="text-sm font-semibold">Supplier<span className="ml-1 text-destructive">*</span></h3>
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <Button
                        type="button" variant="outline" role="combobox" aria-expanded={open} aria-label="Supplier" aria-invalid={fieldError !== undefined}
                        disabled={disabled} className="h-9 w-full justify-between text-sm font-normal"
                    >
                        <span className="truncate">{chosen ? `${baseText(chosen)}${chosen.slug === current.slug ? ` · ${CURRENT_SUPPLIER_TEXT}` : ""}` : "Pilih supplier"}</span>
                        <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
                    </Button>
                </PopoverTrigger>
                <PopoverContent className="p-0" align="start" style={{ width: "var(--radix-popover-trigger-width)" }}>
                    <Command label="Daftar supplier">
                        <CommandInput placeholder="Cari supplier..." />
                        <CommandList label="Supplier">
                            <CommandEmpty>Supplier tidak ditemukan</CommandEmpty>
                            <CommandGroup>
                                <CommandItem value={`${baseText(current)} ${CURRENT_SUPPLIER_TEXT}`} onSelect={() => choose(current)}>
                                    {`${baseText(current)} · ${CURRENT_SUPPLIER_TEXT}`}
                                </CommandItem>
                                {suppliers.map((supplier) => (
                                    <CommandItem key={supplier.slug} value={baseText(supplier)} onSelect={() => choose(supplier)}>
                                        {optionText(supplier, options?.line_count ?? 0, itemNameOf)}
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>
            {isLoading && <p role="status" className="text-xs text-muted-foreground">Memuat supplier lain...</p>}
            {!isLoading && error !== null && error !== undefined && (
                <Alert variant="destructive">
                    <AlertDescription className="flex flex-wrap items-center gap-3">
                        Daftar supplier gagal dimuat.
                        <Button type="button" size="sm" variant="outline" onClick={onRetry}>Coba Lagi</Button>
                    </AlertDescription>
                </Alert>
            )}
            {!isLoading && options !== undefined && suppliers.length === 0 && <p className="text-sm text-muted-foreground">{SUPPLIER_CHANGE_NO_SUPPLIER_TEXT}</p>}
            {fieldError && <p role="alert" className="text-xs text-destructive">{fieldError}</p>}
        </section>
    );
}
