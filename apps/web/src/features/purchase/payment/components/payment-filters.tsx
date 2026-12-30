import { useId, useState } from "react";
import { ChevronsUpDown, ListFilter, Search, X } from "lucide-react";
import { PurchaseOrderCategory, SupplierCurrency } from "@erp/shared/enums";
import { PurchasePaymentTermStatus } from "@erp/shared/purchase/payment/payment-term-status";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { usePermissions } from "@/features/auth/use.permissions";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { useDebounce, useDebouncedUrlInput } from "@/shared/hooks";
import { PAYMENT_INVOICE_FILTER_LABELS, PAYMENT_STATUS_LABELS } from "../payment.labels";
import type { PaymentSearch } from "../payment-search";
import { usePaymentSuppliers } from "../use.payment";
import { formatPaymentDay } from "./payment-terms-tab";

/** A select value that stands for "no filter". It is not a domain code (L335). */
const ALL = "__all__";

/** True while a filter differs from its default; `Reset` shows only then (ui.md → filter row). */
export function isPaymentFiltered(search: PaymentSearch): boolean {
    return Boolean(
        search.search || search.category || search.supplier_slug || search.currency || search.status || search.invoice
        || search.due_from || search.due_to || search.set === "all",
    );
}

function FilterSelect({ label, value, onChange, options, allLabel }: {
    label: string;
    value: string | undefined;
    onChange: (value: string | undefined) => void;
    options: readonly { value: string; label: string }[];
    allLabel: string;
}) {
    return (
        <div className="flex min-w-0 flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">{label}</span>
            <Select value={value ?? ALL} onValueChange={(next) => onChange(next === ALL ? undefined : next)}>
                <SelectTrigger aria-label={label} className="data-[size=default]:h-auto min-h-11 w-full gap-1 bg-card px-2 text-xs lg:min-h-9 [&_span]:whitespace-normal [&_span]:text-left"><SelectValue /></SelectTrigger>
                <SelectContent>
                    <SelectItem value={ALL}>{allLabel}</SelectItem>
                    {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                </SelectContent>
            </Select>
        </div>
    );
}

/** Supplier filter: options come from the server and follow the typed text (DS-O02). */
function SupplierFilter({ value, category, onChange }: { value: string | undefined; category: PaymentSearch["category"]; onChange: (slug: string | undefined) => void }) {
    const [open, setOpen] = useState(false);
    const [text, setText] = useState("");
    const term = useDebounce(text.trim(), 300);
    const suppliers = usePaymentSuppliers({ ...(term ? { search: term } : {}), ...(category ? { category } : {}), take: 20 }, open || value !== undefined);
    const options = suppliers.data?.items ?? [];
    const selected = options.find((option) => option.slug === value);
    return (
        <div className="flex min-w-0 flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Supplier</span>
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <Button type="button" variant="outline" role="combobox" aria-expanded={open} aria-label="Supplier" className="h-11 w-full justify-between bg-card text-xs font-medium lg:h-9">
                        <span className="truncate">{value === undefined ? "Semua supplier" : (selected?.name ?? value)}</span>
                        <ChevronsUpDown className="size-4 opacity-50" aria-hidden="true" />
                    </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-[max(17rem,var(--radix-popover-trigger-width))] max-w-[calc(100vw-2rem)] p-0">
                    <Command shouldFilter={false}>
                        <CommandInput placeholder="Cari supplier..." value={text} onValueChange={setText} maxLength={100} />
                        <CommandList>
                            <CommandEmpty>{suppliers.isLoading ? "Memuat..." : "Supplier tidak ditemukan."}</CommandEmpty>
                            <CommandGroup>
                                <CommandItem value={ALL} onSelect={() => { onChange(undefined); setOpen(false); }}>Semua supplier</CommandItem>
                                {options.map((option) => (
                                    <CommandItem key={option.slug} value={option.slug} onSelect={() => { onChange(option.slug); setOpen(false); }}>
                                        <span className="min-w-0 flex-1 truncate">{option.name}</span>
                                        <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{option.code}</span>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>
        </div>
    );
}

export type PaymentFiltersProps = {
    search: PaymentSearch;
    /** Applies one change to the URL search; the page resets nothing else. */
    onChange: (patch: Partial<PaymentSearch>) => void;
    onReset: () => void;
};

/**
 * Filter row of the page (ui.md → Page header and filter row). Each change applies at once and lives in the URL (DS-G01).
 * The category list holds only the categories the token reads. `status` belongs to the tab `Termin`, `invoice` to the tab
 * `Monitoring Invoice`, and `set` is hidden on the tab `Forecast`.
 */
export function PaymentFilters({ search, onChange, onReset }: PaymentFiltersProps) {
    const { has } = usePermissions();
    const filterId = useId();
    const [expanded, setExpanded] = useState(false);
    const hasSecondary = Boolean(search.category || search.currency || search.supplier_slug || search.status || search.invoice);
    const rowFilter = [search.status && "status", search.invoice && "invoice", (search.due_from || search.due_to) && "rentang jatuh tempo"].filter(Boolean).join(" dan ");
    const input = useDebouncedUrlInput(search.search ?? "", (value) => onChange({ search: value.trim() || undefined }));
    const categories = PurchaseOrderCategory.filter((category) => has(poPermission(category, "read"))).map((value) => ({ value, label: PURCHASE_ORDER_CATEGORY_LABELS[value] }));
    const reset = () => {
        input.setValue("");
        onReset();
    };
    return (
        <div className="@container flex min-w-0 flex-col gap-2 p-3">
            <div className="flex flex-wrap items-end gap-2.5">
                <div className="flex min-w-0 grow basis-60 flex-col gap-1 max-sm:basis-full">
                    <label htmlFor="payment-search" className="text-xs font-medium text-muted-foreground">Pencarian</label>
                    <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                        <Input id="payment-search" placeholder="Cari nomor PO atau supplier" value={input.value} maxLength={100} onChange={(event) => input.setValue(event.target.value)} className="h-11 bg-card pl-9 text-xs lg:h-9" />
                    </div>
                </div>
                {!hasSecondary && (
                    <Button variant="outline" className="h-11 grow text-xs sm:hidden" aria-controls={filterId} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                        <ListFilter aria-hidden="true" />Filter
                    </Button>
                )}
                <div id={filterId} className={`${expanded || hasSecondary ? "grid" : "hidden"} min-w-0 grow basis-full gap-2.5 order-last @min-[66rem]:order-none sm:grid ${search.tab === "terms" || search.tab === "invoices" ? "sm:grid-cols-2 @min-[41rem]:grid-cols-[1fr_1.2fr_1.15fr_1.15fr]" : "sm:grid-cols-3"} @min-[66rem]:basis-[41rem]`}>
                    <FilterSelect label="Kategori" allLabel="Semua kategori" value={search.category} options={categories} onChange={(value) => onChange({ category: PurchaseOrderCategory.find((category) => category === value) })} />
                    <SupplierFilter value={search.supplier_slug} category={search.category} onChange={(supplier_slug) => onChange({ supplier_slug })} />
                    <FilterSelect label="Mata Uang" allLabel="Semua mata uang" value={search.currency} options={SupplierCurrency.map((value) => ({ value, label: value }))} onChange={(value) => onChange({ currency: SupplierCurrency.find((currency) => currency === value) })} />
                    {search.tab === "terms" && (
                        <FilterSelect label="Status" allLabel="Semua status" value={search.status} options={PurchasePaymentTermStatus.map((value) => ({ value, label: PAYMENT_STATUS_LABELS[value] }))} onChange={(value) => onChange({ status: PurchasePaymentTermStatus.find((status) => status === value) })} />
                    )}
                    {search.tab === "invoices" && (
                        <FilterSelect label="Invoice" allLabel={PAYMENT_INVOICE_FILTER_LABELS.all} value={search.invoice} options={[{ value: "missing", label: PAYMENT_INVOICE_FILTER_LABELS.missing }, { value: "present", label: PAYMENT_INVOICE_FILTER_LABELS.present }]} onChange={(value) => onChange({ invoice: value === "missing" || value === "present" ? value : undefined })} />
                    )}
                </div>
                {search.tab !== "forecast" && (
                    <ToggleGroup type="single" className="max-sm:grow [&_button]:h-11 [&_button]:flex-1 [&_button]:px-2.5 [&_button]:text-xs lg:[&_button]:h-9" variant="outline" size="sm" value={search.set ?? "open"} aria-label="Himpunan PO" onValueChange={(value) => { if (value === "open" || value === "all") onChange({ set: value }); }}>
                        <ToggleGroupItem value="open">Terbuka</ToggleGroupItem>
                        <ToggleGroupItem value="all">Semua</ToggleGroupItem>
                    </ToggleGroup>
                )}
                {isPaymentFiltered(search) && <Button variant="outline" className="h-11 px-2 text-xs lg:h-9" onClick={reset}>Reset</Button>}
            </div>
            {search.tab === "terms" && (search.due_from || search.due_to) && (
                <div className="flex">
                    <Button variant="secondary" size="sm" className="h-auto min-h-9 whitespace-normal text-xs max-lg:min-h-11" aria-label="Hapus rentang jatuh tempo" onClick={() => onChange({ due_from: undefined, due_to: undefined })}>
                        Jatuh tempo {search.due_from ? formatPaymentDay(search.due_from) : "…"} – {search.due_to ? formatPaymentDay(search.due_to) : "…"}
                        <X className="size-4" aria-hidden="true" />
                    </Button>
                </div>
            )}
            {rowFilter && <p className="text-xs text-muted-foreground">Filter {rowFilter} berlaku untuk daftar saja dan tidak mengubah ringkasan.</p>}
        </div>
    );
}
