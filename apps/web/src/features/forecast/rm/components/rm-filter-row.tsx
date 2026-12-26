import { FilterX, Search } from "lucide-react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RmWorkOrderReviewDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { Button } from "@/components/ui/button";
import { SelectFilter } from "@/components/ui/form/select";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FORECAST_MONTH_NAMES, YEAR_OPTIONS } from "@/features/forecast/components/period-label";
import type { useForecastRmTableState } from "../use.rm";
import { RecommendationHorizonFilters } from "./recommendation-horizon-filters";
import { RmCategoryFilter } from "./rm-category-filter";
import { PriorityFilter } from "./priority-controls";

const STATUS_OPTIONS = [
    { label: "Draft", value: "DRAFT" },
    { label: "Adjusted", value: "ADJUSTED" },
    { label: "Finalized", value: "FINALIZED" },
];

// Same states as the Status WO column of the Recommendation table.
const WORK_ORDER_REVIEW_OPTIONS: { label: string; value: RmWorkOrderReviewDTO }[] = [
    { label: "Kosong", value: "EMPTY" },
    { label: "Pending", value: "PENDING" },
    { label: "Koreksi", value: "CORRECTION" },
    { label: "Approved", value: "APPROVED" },
];

type RmFilterRowProps = { table: ReturnType<typeof useForecastRmTableState> };

/** Filter row of Master RM and the Recommendation groups (list report). Every change applies at once through the URL. */
export function RmFilterRow({ table }: RmFilterRowProps) {
    return (
        <div className={`grid min-w-0 flex-1 grid-cols-1 items-end gap-3 sm:grid-cols-2 ${table.group ? "xl:grid-cols-[minmax(12rem,2fr)_minmax(10rem,1fr)_minmax(8rem,1fr)_minmax(8rem,1fr)_minmax(8rem,1fr)_minmax(12rem,1.5fr)_minmax(8rem,1fr)_minmax(8rem,1fr)]" : "xl:grid-cols-[minmax(12rem,2fr)_minmax(10rem,1fr)_minmax(8rem,1fr)_minmax(12rem,1.5fr)_minmax(8rem,1fr)]"}`}>
            <div className="min-w-0">
            <Label htmlFor="rm-forecast-search" className="mb-1 block text-[10px] font-extrabold uppercase text-muted-foreground">Cari bahan baku</Label>
            <InputGroup className="h-9 w-full bg-card">
                <InputGroupAddon><Search className="h-4 w-4 text-muted-foreground" /></InputGroupAddon>
                <InputGroupInput id="rm-forecast-search" aria-label="Cari Forecast RM" placeholder="Cari SKU atau nama..." value={table.search} className="h-9 text-xs font-medium" onChange={(e) => table.setSearch(e.target.value)} />
            </InputGroup>
            </div>
            <div className="w-full">
                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Kategori RM</Label>
                <RmCategoryFilter value={table.categorySlugs} onToggle={table.toggleCategorySlug} onClear={() => table.setCategorySlugs([])} />
            </div>
            <div className="w-full">
                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Status</Label>
                <SelectFilter value={table.status} options={STATUS_OPTIONS} placeholder="Semua Status" onChange={(value) => table.setStatus(value as ResponseForecastRmDTO["monthly_data"][number]["status"])} onReset={() => table.setStatus(undefined)} />
            </div>
            {table.group && <div className="w-full">
                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Status WO</Label>
                <SelectFilter aria-label="Filter Status WO" value={table.workOrderReview} options={WORK_ORDER_REVIEW_OPTIONS} placeholder="Semua" onChange={(value) => table.setWorkOrderReview(value as RmWorkOrderReviewDTO)} onReset={() => table.setWorkOrderReview(undefined)} />
            </div>}
            {table.group && <PriorityFilter value={table.priority} onChange={(next) => table.setPriority(next ?? null)} />}
            <div className="w-full">
                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Periode Mulai</Label>
                <div className="flex">
                    <Select value={String(table.start_month)} onValueChange={(v) => table.setStartPeriod(Number(v), table.start_year)}>
                        <SelectTrigger className="h-9 w-full rounded-r-none bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                        <SelectContent>{FORECAST_MONTH_NAMES.map((name, i) => <SelectItem key={i + 1} value={String(i + 1)}>{name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Select value={String(table.start_year)} onValueChange={(v) => table.setStartPeriod(table.start_month, Number(v))}>
                        <SelectTrigger className="h-9 w-full rounded-l-none border-l-0 bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                        <SelectContent>{YEAR_OPTIONS.map((option) => <SelectItem key={option.value} value={String(option.value)}>{option.label}</SelectItem>)}</SelectContent>
                    </Select>
                </div>
            </div>
            {table.group
                ? <RecommendationHorizonFilters group={table.group} needHorizon={table.horizon} openPoMonths={table.po_months} />
                : <div className="w-full">
                    <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon forecast</Label>
                    <Select value={String(table.horizon)} onValueChange={(v) => table.setHorizon(Number(v))}>
                        <SelectTrigger className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                        <SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <SelectItem key={h} value={String(h)}>{h} Bulan</SelectItem>)}</SelectContent>
                    </Select>
                </div>}
            {(table.visibility !== "VISIBLE" || table.status || table.workOrderReview || table.priority || table.search || table.categorySlugs.length > 0) && (
                <Button variant="ghost" size="sm" onClick={table.resetFilters} className="h-9 px-3 font-bold text-muted-foreground hover:text-foreground">
                    <FilterX className="h-4 w-4 mr-2" /> Reset
                </Button>
            )}
        </div>
    );
}
