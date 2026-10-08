import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFGCategorySelector } from "@/features/master/fg-category/use.fg-category-picker";
import type { QueryOutletSafetyStockDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import type { FGStatusEnumDTO } from "@erp/shared/enums";
import { STATUS_LABEL, STATUS_OPTIONS, serviceLevelOptions } from "../format";

type Props = {
    query: QueryOutletSafetyStockDTO;
    onChange: (patch: Partial<QueryOutletSafetyStockDTO>) => void;
    onReset: () => void;
    summary: boolean;
};

const monthValue = (query: QueryOutletSafetyStockDTO) => `${query.year}-${String(query.month).padStart(2, "0")}`;

// Text filters commit on blur or Enter so a keystroke never triggers a request by itself.
function TextFilter({ id, label, value, onCommit, disabled, max }: { id: string; label: string; value: string; onCommit: (next: string) => void; disabled?: boolean; max: number }) {
    const [draft, setDraft] = useState(value);
    // Reset or back/forward changes the URL value; the input must follow it, not keep a stale draft.
    useEffect(() => { setDraft(value); }, [value]);
    const commit = () => { if (draft.trim() !== value) onCommit(draft.trim()); };
    return (
        <div className="grid gap-1.5">
            <Label htmlFor={id}>{label}</Label>
            <Input id={id} value={draft} maxLength={max} disabled={disabled}
                onChange={(event) => setDraft(event.target.value)}
                onBlur={commit}
                onKeyDown={(event) => { if (event.key === "Enter") commit(); }} />
        </div>
    );
}

export function SafetyStockScopePanel({ query, onChange, onReset, summary }: Props) {
    const categories = useFGCategorySelector({ take: 500 });
    const selectedCategories = query.category_slug ?? [];
    const toggleStatus = (status: FGStatusEnumDTO, checked: boolean) => {
        const next = checked ? [...query.status, status] : query.status.filter((item) => item !== status);
        if (next.length) onChange({ status: [...new Set(next)] });
    };
    const toggleCategory = (slug: string, checked: boolean) => {
        const next = checked ? [...selectedCategories, slug] : selectedCategories.filter((item) => item !== slug);
        onChange({ category_slug: next.length ? next : undefined });
    };
    return (
        <section aria-label="Filter Safety Stock" className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="grid gap-1.5">
                <Label htmlFor="ss-month">Periode</Label>
                <Input id="ss-month" type="month" value={monthValue(query)}
                    onChange={(event) => {
                        const [year, month] = event.target.value.split("-").map(Number);
                        if (year && month) onChange({ year, month });
                    }} />
            </div>
            <div className="grid gap-1.5">
                <Label htmlFor="ss-level">Target layanan</Label>
                <Select value={String(query.service_level)} onValueChange={(value) => onChange({ service_level: Number(value) })}>
                    <SelectTrigger id="ss-level" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {serviceLevelOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                    </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Faktor Z dipilih dari tabel tetap; nilai bebas tidak diterima.</p>
            </div>
            <fieldset className="grid gap-1.5">
                <legend className="text-sm font-medium">Status FG</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {STATUS_OPTIONS.map((status) => (
                        <label key={status} className="flex items-center gap-2 text-sm">
                            <Checkbox checked={query.status.includes(status)} onCheckedChange={(checked) => toggleStatus(status, checked === true)} />
                            {STATUS_LABEL[status]}
                        </label>
                    ))}
                </div>
            </fieldset>
            <fieldset className="grid gap-1.5">
                <legend className="text-sm font-medium">Kategori</legend>
                <div className="flex max-h-28 flex-col gap-1.5 overflow-y-auto">
                    {(categories.data?.items ?? []).map((category) => (
                        <label key={category.slug} className="flex items-center gap-2 text-sm">
                            <Checkbox checked={selectedCategories.includes(category.slug)} onCheckedChange={(checked) => toggleCategory(category.slug, checked === true)} />
                            {category.name}
                        </label>
                    ))}
                    {!categories.data && <span className="text-sm text-muted-foreground">Memuat kategori…</span>}
                </div>
            </fieldset>
            <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={query.include_others} onCheckedChange={(checked) => onChange({ include_others: checked === true })} />
                Sertakan FG Others
            </label>
            <TextFilter id="ss-outlet" label="Kode outlet" value={query.outlet_code ?? ""} max={50} disabled={summary}
                onCommit={(next) => onChange({ outlet_code: next || undefined })} />
            <TextFilter id="ss-product" label="Kode FG" value={query.product_code ?? ""} max={100}
                onCommit={(next) => onChange({ product_code: next || undefined })} />
            <TextFilter id="ss-search" label="Cari (kode/nama)" value={query.search ?? ""} max={100}
                onCommit={(next) => onChange({ search: next || undefined })} />
            <div className="flex items-end">
                <Button variant="outline" onClick={onReset}>Reset ke periode berjalan</Button>
            </div>
        </section>
    );
}
