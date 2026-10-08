import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectFilter } from "@/components/ui/form/select";
import type { QueryOutletViewDTO, ResponseOutletViewDTO } from "@erp/shared/outlet/view/view.schema";
import { viewFilterOptions } from "../view-state";

export function ViewFilters({ query, data, search, setSearch, patch, reset }: {
    query: QueryOutletViewDTO; data?: ResponseOutletViewDTO; search: string;
    setSearch: (value: string) => void; patch: (next: Partial<QueryOutletViewDTO>) => void; reset: () => void;
}) {
    return <div className="grid gap-3 rounded-md border border-border bg-muted/50 p-4 sm:grid-cols-2 lg:grid-cols-3">
        <div><Label htmlFor="outlet-view-search">Cari outlet / FG</Label><Input id="outlet-view-search" className="mt-1 h-9 bg-card text-xs" value={search} maxLength={100} placeholder="Kode atau nama outlet / FG" onChange={(event) => setSearch(event.target.value)} /></div>
        <div><Label htmlFor="outlet-view-period">Bulan / tahun</Label><Input id="outlet-view-period" type="month" min="2000-01" max="2100-12" className="mt-1 h-9 bg-card text-xs" value={`${query.year}-${String(query.month).padStart(2, "0")}`} onChange={(event) => {
            if (/^\d{4}-\d{2}$/.test(event.target.value)) {
                const [year, month] = event.target.value.split("-").map(Number);
                if (year && month && year >= 2000 && year <= 2100) patch({ year, month });
            }
        }} /></div>
        <div><Label htmlFor="outlet-view-date">Tanggal (opsional)</Label><div className="mt-1 flex gap-2"><Input id="outlet-view-date" type="date" min={`${query.year}-${String(query.month).padStart(2, "0")}-01`} max={`${query.year}-${String(query.month).padStart(2, "0")}-${new Date(Date.UTC(query.year, query.month, 0)).getUTCDate()}`} className="h-9 bg-card text-xs" value={query.date ?? ""} onChange={(event) => {
            const date = event.target.value;
            if (!date || date.slice(0, 7) === `${query.year}-${String(query.month).padStart(2, "0")}`) patch({ date: date || undefined });
        }} /><Button type="button" variant="outline" className="h-9 text-xs" onClick={() => patch({ date: undefined })}>Bulan penuh</Button></div></div>
        <div><Label htmlFor="outlet-view-outlet">Outlet</Label><SelectFilter id="outlet-view-outlet" aria-label="Filter outlet" className="mt-1" canSearching value={query.outlet_code} placeholder="Semua outlet" options={viewFilterOptions(data?.outlet_options ?? [], query.outlet_code)} onChange={(value) => patch({ outlet_code: String(value) })} onReset={() => patch({ outlet_code: undefined })} /></div>
        <div><Label htmlFor="outlet-view-fg">FG</Label><SelectFilter id="outlet-view-fg" aria-label="Filter FG" className="mt-1" canSearching value={query.product_code} placeholder="Semua FG" options={viewFilterOptions(data?.product_options ?? [], query.product_code)} onChange={(value) => patch({ product_code: String(value) })} onReset={() => patch({ product_code: undefined })} /></div>
        <div className="flex items-end"><Button type="button" variant="outline" className="h-9 text-xs" onClick={reset}>Reset filter</Button></div>
    </div>;
}
