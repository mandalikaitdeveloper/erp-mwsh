import { useId, useRef, useState } from "react";
import { ChevronsUpDown, ListFilter, Search, X } from "lucide-react";
import { PurchaseOrderCategory, SupplierCurrency } from "@erp/shared/enums";
import { PurchasePaymentTermStatus } from "@erp/shared/purchase/payment/payment-term-status";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { MonthPicker } from "@/components/ui/form/month-picker";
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
import { paymentMonthLabel } from "./payment-forecast-tab";
import { formatPaymentDay } from "./payment-terms-tab";

/** A select value that stands for "no filter". It is not a domain code (L335). */
const ALL = "__all__";

/** True while a filter differs from its default; `Reset` shows only then (ui.md → filter row). */
export function isPaymentFiltered(search: PaymentSearch): boolean {
    return Boolean(
        search.search || search.category || search.supplier_slug || search.currency || search.status || search.invoice
        || search.due_from || search.due_to || search.due_month || search.paid_month || search.set === "all",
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
function SupplierFilter({ value, name, category, onChange }: {
    value?: string;
    name?: string;
    category: PaymentSearch["category"];
    onChange: (slug?: string, name?: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const [text, setText] = useState("");
    const term = useDebounce(text.trim(), 300);
    const suppliers = usePaymentSuppliers({ ...(term ? { search: term } : {}), ...(category ? { category } : {}), take: 20 }, open);
    const options = suppliers.data?.items ?? [];
    const selected = options.find((option) => option.slug === value);
    return (
        <div className="flex min-w-0 flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Supplier</span>
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <Button type="button" variant="outline" role="combobox" aria-expanded={open} aria-label="Supplier" className="h-11 w-full justify-between bg-card text-xs font-medium lg:h-9">
                        <span className="truncate">{value === undefined ? "Semua supplier" : (name ?? selected?.name ?? value)}</span>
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
                                    <CommandItem key={option.slug} value={option.slug} onSelect={() => { onChange(option.slug, option.name); setOpen(false); }}>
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
    /** Merge one patch into the current URL search. */
    onChange: (patch: Partial<PaymentSearch>) => void;
    onReset: () => void;
};

type FilterValues = Pick<PaymentSearch, "category" | "currency" | "supplier_slug" | "status" | "invoice" | "due_from" | "due_to">;

function filterValues({ category, currency, supplier_slug, status, invoice, due_from, due_to }: FilterValues): FilterValues {
    return { category, currency, supplier_slug, status, invoice, due_from, due_to };
}

function activeFilters(values: FilterValues, supplierName?: string) {
    const chips: { label: string; remove: string; patch: FilterValues }[] = [];
    const { category, currency, supplier_slug, status, invoice, due_from, due_to } = values;
    if (category) {
        const label = PURCHASE_ORDER_CATEGORY_LABELS[category];
        chips.push({ label, remove: `Hapus kategori ${label}`, patch: { category: undefined } });
    }
    if (supplier_slug) {
        const label = supplierName ?? supplier_slug;
        chips.push({ label, remove: `Hapus supplier ${label}`, patch: { supplier_slug: undefined } });
    }
    if (currency) chips.push({ label: currency, remove: `Hapus mata uang ${currency}`, patch: { currency: undefined } });
    if (status) {
        const label = PAYMENT_STATUS_LABELS[status];
        chips.push({ label, remove: `Hapus status ${label}`, patch: { status: undefined } });
    }
    if (invoice) {
        const label = PAYMENT_INVOICE_FILTER_LABELS[invoice];
        chips.push({ label, remove: `Hapus filter invoice ${label}`, patch: { invoice: undefined } });
    }
    if (due_from || due_to) {
        const label = `Jatuh tempo ${due_from ? formatPaymentDay(due_from) : "…"} – ${due_to ? formatPaymentDay(due_to) : "…"}`;
        chips.push({ label, remove: "Hapus rentang jatuh tempo", patch: { due_from: undefined, due_to: undefined } });
    }
    return chips;
}

type MonthPatch = Pick<PaymentSearch, "due_month" | "paid_month" | "due_from" | "due_to">;

/** The month filter of the active tab (BR25, BR28). The tab `forecast` has its own month picker. */
function monthFilterOf({ tab, due_month, paid_month }: PaymentSearch) {
    if (tab === "forecast") return null;
    if (tab === "payments") {
        return {
            label: "Bulan bayar", month: paid_month, chip: "Dibayar", remove: "Hapus bulan bayar",
            pick: (month: string): MonthPatch => ({ paid_month: month }), clear: { paid_month: undefined } satisfies MonthPatch,
        };
    }
    return {
        label: "Bulan jatuh tempo", month: due_month, chip: "Jatuh tempo", remove: "Hapus bulan jatuh tempo",
        // The month and the due range exclude each other; the later choice wins (BR29).
        pick: (month: string): MonthPatch => ({ due_month: month, due_from: undefined, due_to: undefined }), clear: { due_month: undefined } satisfies MonthPatch,
    };
}

/** `YYYY-MM` as the value of `MonthPicker`. */
function pickerValueOf(month: string | undefined): { month: number; year: number } | undefined {
    return month === undefined ? undefined : { year: Number(month.slice(0, 4)), month: Number(month.slice(5)) };
}

/**
 * `MonthPicker` reads its year only when it mounts. A month that comes from outside (Back, Forward, a chip, Reset) mounts
 * it again; an own pick does not, so the focus stays on the control.
 */
function MonthFilter({ label, month, onPick }: { label: string; month: string | undefined; onPick: (month: string) => void }) {
    const [picker, setPicker] = useState<{ seen: string | undefined; picked?: string; mount: number }>({ seen: month, mount: 0 });
    if (picker.seen !== month) setPicker({ seen: month, mount: month === picker.picked ? picker.mount : picker.mount + 1 });
    return (
        <div role="group" aria-label={label} className="w-44 max-sm:w-full">
            <MonthPicker key={picker.mount} value={pickerValueOf(month)} placeholder="Semua bulan" className="h-11 text-xs lg:h-9"
                onChange={(value) => {
                    const picked = `${value.year}-${String(value.month).padStart(2, "0")}`;
                    setPicker((previous) => ({ ...previous, picked }));
                    onPick(picked);
                }} />
        </div>
    );
}

function FilterChips<Patch extends Partial<PaymentSearch>>({ chips, onRemove }: { chips: readonly { label: string; remove: string; patch: Patch }[]; onRemove: (patch: Patch) => void }) {
    return chips.map(({ label, remove, patch }) => (
        <Button key={remove} variant="secondary" size="sm" aria-label={remove} onClick={() => onRemove(patch)}
            className="h-auto min-h-8 max-w-full gap-1.5 whitespace-normal rounded-full border border-primary/20 bg-primary/10 px-3 text-xs font-medium text-primary max-lg:min-h-11">
            <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span><X className="size-3.5" aria-hidden="true" />
        </Button>
    ));
}

/** Search and the PO set stay live. The panel owns only the pending secondary filters. */
export function PaymentFilters({ search, onChange, onReset }: PaymentFiltersProps) {
    const { has } = usePermissions();
    const filterId = useId();
    const trigger = useRef<HTMLButtonElement>(null);
    const [draft, setDraft] = useState<FilterValues | null>(null);
    const [supplier, setSupplier] = useState<{ slug: string; name: string }>();
    const [draftName, setDraftName] = useState<string>();
    const lookup = usePaymentSuppliers({ ...(search.category ? { category: search.category } : {}), take: 20 }, Boolean(search.supplier_slug && search.supplier_slug !== supplier?.slug));
    const supplierName = supplier && supplier.slug === search.supplier_slug
        ? supplier.name
        : lookup.data?.items.find((option) => option.slug === search.supplier_slug)?.name;
    const chips = activeFilters(search, supplierName);
    const monthFilter = monthFilterOf(search);
    const monthChips = monthFilter?.month === undefined
        ? []
        : [{ label: `${monthFilter.chip} ${paymentMonthLabel(monthFilter.month)}`, remove: monthFilter.remove, patch: monthFilter.clear }];
    const hasChips = chips.length + monthChips.length > 0;
    const rowFilter = [search.status && "status", search.invoice && "invoice", (search.due_from || search.due_to) && "rentang jatuh tempo", search.paid_month && "bulan bayar"].filter(Boolean).join(" dan ");
    const input = useDebouncedUrlInput(search.search ?? "", (value) => onChange({ search: value.trim() || undefined }));
    const categories = PurchaseOrderCategory.filter((category) => has(poPermission(category, "read"))).map((value) => ({ value, label: PURCHASE_ORDER_CATEGORY_LABELS[value] }));

    // Back, Forward, tab switches, summary shortcuts and a month choice can replace the applied filters.
    const applied = JSON.stringify([search.tab, filterValues(search), search.due_month, search.paid_month]);
    const [previousApplied, setPreviousApplied] = useState(applied);
    if (previousApplied !== applied) {
        setPreviousApplied(applied);
        setDraft(null);
    }

    const close = () => {
        setDraft(null);
        trigger.current?.focus();
    };
    const toggle = () => {
        if (draft) return close();
        setDraft(filterValues(search));
        setDraftName(supplierName);
    };
    const apply = () => {
        if (!draft) return;
        if (draft.supplier_slug && draftName) setSupplier({ slug: draft.supplier_slug, name: draftName });
        onChange(filterValues(draft));
        close();
    };
    const reset = () => {
        input.setValue("");
        onReset();
        close();
    };

    return (
        <div className="flex min-w-0 flex-col gap-2 p-3">
            <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-0 grow basis-60 max-sm:basis-full">
                    <label htmlFor="payment-search" className="sr-only">Cari nomor PO atau supplier</label>
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input id="payment-search" placeholder="Cari nomor PO atau supplier" value={input.value} maxLength={100} onChange={(event) => input.setValue(event.target.value)} className="h-11 bg-card pl-9 text-xs lg:h-9" />
                </div>
                {search.tab !== "forecast" && (
                    <ToggleGroup type="single" className="max-sm:grow [&_button]:h-11 [&_button]:flex-1 [&_button]:px-2.5 [&_button]:text-xs lg:[&_button]:h-9" variant="outline" size="sm" value={search.set ?? "open"} aria-label="Himpunan PO" onValueChange={(value) => { if (value === "open" || value === "all") onChange({ set: value }); }}>
                        <ToggleGroupItem value="open">Terbuka</ToggleGroupItem>
                        <ToggleGroupItem value="all">Semua</ToggleGroupItem>
                    </ToggleGroup>
                )}
                {monthFilter && (
                    <MonthFilter key={monthFilter.label} label={monthFilter.label} month={monthFilter.month} onPick={(month) => {
                        // The active month again changes no URL value, so the draft goes here too (BR29).
                        setDraft(null);
                        onChange(monthFilter.pick(month));
                    }} />
                )}
                <Button ref={trigger} variant="outline" className="h-11 gap-1.5 px-3 text-xs text-primary aria-expanded:bg-muted max-sm:grow lg:h-9" aria-controls={draft ? filterId : undefined} aria-expanded={Boolean(draft)} onClick={toggle}>
                    <ListFilter aria-hidden="true" />{chips.length ? `Filter (${chips.length})` : "Filter"}
                </Button>
                {!draft && !hasChips && isPaymentFiltered(search) && <Button variant="ghost" className="h-11 px-2 text-xs lg:h-9" onClick={reset}>Reset</Button>}
            </div>
            {draft ? (
                <section id={filterId} aria-label="Filter pembayaran" className="space-y-3 border-t pt-3" onKeyDown={(event) => {
                    if (event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) close();
                }}>
                    <div className={`grid min-w-0 gap-3 ${search.tab === "terms" || search.tab === "invoices" ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>
                        <FilterSelect label="Kategori" allLabel="Semua kategori" value={draft.category} options={categories} onChange={(value) => setDraft({ ...draft, category: PurchaseOrderCategory.find((category) => category === value) })} />
                        <SupplierFilter value={draft.supplier_slug} category={draft.category} name={draftName} onChange={(supplier_slug, name) => {
                            setDraft({ ...draft, supplier_slug });
                            setDraftName(name);
                        }} />
                        <FilterSelect label="Mata Uang" allLabel="Semua mata uang" value={draft.currency} options={SupplierCurrency.map((value) => ({ value, label: value }))} onChange={(value) => setDraft({ ...draft, currency: SupplierCurrency.find((currency) => currency === value) })} />
                        {search.tab === "terms" && (
                            <FilterSelect label="Status" allLabel="Semua status" value={draft.status} options={PurchasePaymentTermStatus.map((value) => ({ value, label: PAYMENT_STATUS_LABELS[value] }))} onChange={(value) => setDraft({ ...draft, status: PurchasePaymentTermStatus.find((status) => status === value) })} />
                        )}
                        {search.tab === "invoices" && (
                            <FilterSelect label="Invoice" allLabel={PAYMENT_INVOICE_FILTER_LABELS.all} value={draft.invoice} options={[{ value: "missing", label: PAYMENT_INVOICE_FILTER_LABELS.missing }, { value: "present", label: PAYMENT_INVOICE_FILTER_LABELS.present }]} onChange={(value) => setDraft({ ...draft, invoice: value === "missing" || value === "present" ? value : undefined })} />
                        )}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1 [&_button]:min-h-11 [&_button]:px-2 [&_button]:text-xs lg:[&_button]:min-h-9">
                        <FilterChips chips={activeFilters({ due_from: draft.due_from, due_to: draft.due_to })} onRemove={(patch) => setDraft({ ...draft, ...patch })} />
                        <Button variant="ghost" size="sm" className="mr-auto text-primary" disabled={!activeFilters(draft).length} onClick={() => setDraft({})}>Reset Semua</Button>
                        <Button variant="outline" size="sm" onClick={close}>Batal</Button>
                        <Button size="sm" onClick={apply}>Terapkan</Button>
                    </div>
                </section>
            ) : hasChips && (
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <FilterChips chips={monthChips} onRemove={(patch) => { onChange(patch); trigger.current?.focus(); }} />
                    <FilterChips chips={chips} onRemove={(patch) => { onChange(patch); trigger.current?.focus(); }} />
                    <Button variant="ghost" size="sm" className="px-2 text-xs text-primary max-lg:min-h-11" onClick={reset}>Reset</Button>
                </div>
            )}
            {search.due_month && <p className="text-xs text-muted-foreground">Ringkasan dan daftar hanya menghitung termin yang jatuh tempo di {paymentMonthLabel(search.due_month)}. PO tanpa termin tidak ikut dihitung.</p>}
            {rowFilter && <p className="text-xs text-muted-foreground">Filter {rowFilter} berlaku untuk daftar saja dan tidak mengubah ringkasan.</p>}
        </div>
    );
}
