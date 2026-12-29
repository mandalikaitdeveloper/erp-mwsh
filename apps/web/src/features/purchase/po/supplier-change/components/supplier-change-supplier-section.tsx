import { useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import type { ResponseSupplierOptionsDTO } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";

type SupplierOption = ResponseSupplierOptionsDTO["suppliers"][number];

export const SUPPLIER_CHANGE_NO_SUPPLIER_TEXT = "Belum ada supplier lain yang terhubung dengan RM ini. Tambahkan di master item.";

interface SupplierChangeSupplierSectionProps {
    options: ResponseSupplierOptionsDTO | undefined;
    isLoading: boolean;
    error: unknown;
    onRetry: () => void;
    /** Item name of a line slug, for "Preferred untuk <item>". */
    itemNameOf: (lineSlug: string) => string;
    value: string;
    disabled: boolean;
    fieldError?: string;
    onChange: (slug: string) => void;
}

/** One option: name, category, currency, how many RM it supports, and the RM it is preferred for (BR3). */
function optionText(option: SupplierOption, lineCount: number, itemNameOf: (lineSlug: string) => string): string {
    const base = `${option.name} · ${option.category} · ${option.currency} · Mendukung ${option.covered_line_count} dari ${lineCount} RM`;
    return option.is_preferred_for.length > 0 ? `${base} (Preferred untuk ${option.is_preferred_for.map(itemNameOf).join(", ")})` : base;
}

/** "Supplier baru" (ui.md): a searchable picker of the active suppliers that hold a link to a moved RM. */
export function SupplierChangeSupplierSection({ options, isLoading, error, onRetry, itemNameOf, value, disabled, fieldError, onChange }: SupplierChangeSupplierSectionProps) {
    const [open, setOpen] = useState(false);
    const suppliers = options?.suppliers ?? [];
    const selected = suppliers.find((supplier) => supplier.slug === value);
    return (
        <section aria-labelledby="supplier-change-supplier" className="flex flex-col gap-3">
            <h2 id="supplier-change-supplier" className="text-sm font-semibold">Supplier baru<span className="ml-1 text-destructive">*</span></h2>
            {isLoading && <Skeleton className="h-9 w-full" />}
            {!isLoading && error !== null && error !== undefined && (
                <Alert variant="destructive">
                    <AlertDescription className="flex flex-wrap items-center gap-3">
                        Daftar supplier gagal dimuat.
                        <Button type="button" size="sm" variant="outline" onClick={onRetry}>Coba Lagi</Button>
                    </AlertDescription>
                </Alert>
            )}
            {!isLoading && options !== undefined && suppliers.length === 0 && <p className="text-sm text-muted-foreground">{SUPPLIER_CHANGE_NO_SUPPLIER_TEXT}</p>}
            {!isLoading && suppliers.length > 0 && (
                <Popover open={open} onOpenChange={setOpen}>
                    <PopoverTrigger asChild>
                        <Button
                            type="button" variant="outline" role="combobox" aria-expanded={open} aria-label="Supplier baru" aria-invalid={fieldError !== undefined}
                            disabled={disabled} className="h-9 w-full justify-between text-sm font-normal"
                        >
                            <span className="truncate">{selected ? `${selected.name} · ${selected.category} · ${selected.currency}` : "Pilih supplier"}</span>
                            <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
                        </Button>
                    </PopoverTrigger>
                    <PopoverContent className="p-0" align="start" style={{ width: "var(--radix-popover-trigger-width)" }}>
                        <Command label="Daftar supplier">
                            <CommandInput placeholder="Cari supplier..." />
                            <CommandList label="Supplier">
                                <CommandEmpty>Supplier tidak ditemukan</CommandEmpty>
                                <CommandGroup>
                                    {suppliers.map((supplier) => (
                                        <CommandItem
                                            key={supplier.slug}
                                            value={`${supplier.name} ${supplier.category} ${supplier.currency}`}
                                            onSelect={() => { setOpen(false); onChange(supplier.slug); }}
                                        >
                                            {optionText(supplier, options?.line_count ?? 0, itemNameOf)}
                                        </CommandItem>
                                    ))}
                                </CommandGroup>
                            </CommandList>
                        </Command>
                    </PopoverContent>
                </Popover>
            )}
            {fieldError && <p role="alert" className="text-xs text-destructive">{fieldError}</p>}
        </section>
    );
}
