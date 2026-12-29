import { useState, type Ref, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { useApplyRmFilters } from "../use.rm";
import { CalendarDays, ChevronDown, Download, Eye, EyeOff, ListFilter, Settings, FilterX, RotateCcw, Search } from "lucide-react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RmWorkOrderReviewDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { Button } from "@/components/ui/button";
import { SelectFilter } from "@/components/ui/form/select";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FORECAST_MONTH_NAMES, YEAR_OPTIONS } from "@/features/forecast/components/period-label";
import { RecommendationMonthSheet } from "@/features/forecast/recommendation/components/recommendation-sheet";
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

const RM_REVIEW_OPTIONS = WORK_ORDER_REVIEW_OPTIONS.map(option => ({
    ...option,
    label: option.value === "PENDING" ? "Menunggu" : option.value === "APPROVED" ? "Disetujui" : option.label,
}));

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

export function RmPeriodToolbar({table, children}: RmFilterRowProps & {children: ReactNode}) {
    return <div className="flex flex-wrap items-center gap-2 max-md:w-full max-md:justify-between max-md:gap-1">
        <RecommendationMonthSheet readMonth={{month:table.start_month,year:table.start_year}}
            renderTrigger={(trigger, fallback) => <>
                <RmPeriod table={table} triggerRef={fallback}/>
                {trigger}
                {children}
            </>}/>
    </div>;
}

function RmPeriod({table, triggerRef}: RmFilterRowProps & {triggerRef: Ref<HTMLButtonElement>}) {
    const date = new Date(table.start_year, table.start_month - 1, 1);
    const period = date.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
    return <Popover>
        <PopoverTrigger asChild><Button ref={triggerRef} aria-label={period} variant="outline" size="sm" className="h-11 gap-1 border-0 bg-transparent px-1 text-xs lg:h-9 lg:border lg:bg-card lg:px-3">
            <CalendarDays/><span className="max-[380px]:hidden">{period}</span>
            <span className="min-[380px]:hidden">{FORECAST_MONTH_NAMES[table.start_month - 1]} {table.start_year}</span><ChevronDown/>
        </Button></PopoverTrigger>
        <PopoverContent className="grid w-64 gap-3" align="end" aria-label="Periode mulai">
            <div className="flex gap-1">
                <Select value={String(table.start_month)} onValueChange={v => table.setStartPeriod(Number(v),table.start_year)}>
                    <SelectTrigger aria-label="Bulan"><SelectValue/></SelectTrigger>
                    <SelectContent>{FORECAST_MONTH_NAMES.map((m,i) => <SelectItem key={m} value={String(i+1)}>{m}</SelectItem>)}</SelectContent>
                </Select>
                <Select value={String(table.start_year)} onValueChange={v => table.setStartPeriod(table.start_month,Number(v))}>
                    <SelectTrigger aria-label="Tahun"><SelectValue/></SelectTrigger>
                    <SelectContent>{YEAR_OPTIONS.map(y => <SelectItem key={y.value} value={String(y.value)}>{y.label}</SelectItem>)}</SelectContent>
                </Select>
            </div>
        </PopoverContent>
    </Popover>;
}

export function RmMenu({name, children, count = 0, selected = false}: {
    name: "Filter" | "Unduh" | "Pengaturan"; count?: number; selected?: boolean; children: (close: () => void) => ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const Icon = name === "Unduh" ? Download : name === "Filter" ? ListFilter : Settings;
    return <Popover open={open} onOpenChange={setOpen}>
        <Tooltip><TooltipTrigger asChild><PopoverTrigger asChild>
            <Button variant="outline" aria-label={name} className={`relative size-11 shrink-0 gap-2 px-0 text-xs text-primary lg:h-9 lg:w-auto lg:px-3 ${selected ? "" : "max-lg:border-transparent max-lg:bg-transparent"}`}>
                <Icon aria-hidden/><span className="hidden lg:inline">{name}</span>
                {count > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground max-lg:absolute max-lg:right-0 max-lg:top-0">{count}</span>}
                {name === "Unduh" && <ChevronDown className="hidden size-3 lg:block"/>}
            </Button>
        </PopoverTrigger></TooltipTrigger><TooltipContent>{name}</TooltipContent></Tooltip>
        <PopoverContent align="end" collisionPadding={10} aria-label={name}
            className="grid max-h-[min(80dvh,var(--radix-popover-content-available-height))] w-[min(22rem,92vw)] gap-3 overflow-auto p-4 text-xs">
            {children(() => setOpen(false))}
        </PopoverContent>
    </Popover>;
}

function DraftFilters({table, close}: RmFilterRowProps & {close: () => void}) {
    const apply = useApplyRmFilters();
    const [categories, setCategories] = useState(table.categorySlugs);
    const [status, setStatus] = useState(table.status);
    const [review, setReview] = useState(table.workOrderReview);
    const [priority, setPriority] = useState(table.priority);
    return <>
        <div className="flex items-center justify-between"><strong>Filter</strong>
            <Button variant="ghost" size="sm" onClick={() => { table.resetFilters(); close(); }}>Reset Semua</Button></div>
        <Label>Kategori RM</Label>
        <RmCategoryFilter value={categories} onClear={() => setCategories([])}
            onToggle={slug => setCategories(old => old.includes(slug) ? old.filter(v => v !== slug) : [...old,slug])}/>
        <Label>Status</Label>
        <SelectFilter value={status} options={STATUS_OPTIONS} placeholder="Semua Status" onReset={() => setStatus(undefined)}
            onChange={value => setStatus(value as typeof status)}/>
        <Label>Status WO</Label>
        <SelectFilter aria-label="Filter Status WO" value={review} options={RM_REVIEW_OPTIONS} placeholder="Semua"
            onReset={() => setReview(undefined)} onChange={value => setReview(value as RmWorkOrderReviewDTO)}/>
        <PriorityFilter responsive value={priority} onChange={setPriority}/>
        <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={close}>Batal</Button>
            <Button onClick={() => { void apply({category_slugs:categories.join(",") || undefined,status,work_order_review:review,priority}); close(); }}>Terapkan</Button>
        </div>
    </>;
}

export function RmSearch({table}: RmFilterRowProps) {
    const count = [table.categorySlugs.length,table.status,table.workOrderReview,table.priority,table.visibility === "HIDDEN"].filter(Boolean).length;
    return <>
        <InputGroup className="h-11 min-w-0 flex-1 border-muted-foreground bg-card focus-within:ring-2 focus-within:ring-primary lg:h-9 lg:max-w-xs">
            <InputGroupAddon className="max-[360px]:hidden"><Search className="size-4"/></InputGroupAddon>
            <InputGroupInput aria-label="Cari Forecast RM" placeholder="Cari SKU / nama" value={table.search}
                className="min-w-0 text-base placeholder:text-xs md:text-base lg:text-xs" onChange={event => table.setSearch(event.target.value)}/>
        </InputGroup>
        <RmMenu name="Filter" count={count}>{close => <DraftFilters table={table} close={close}/>}</RmMenu>
    </>;
}

export function RmSettings({table, compact, setCompact, commands, reload, columnSettings, resetColumns}: RmFilterRowProps & {
    resetColumns: () => void;
    compact: boolean; setCompact: (compact:boolean) => void; commands: (close: () => void) => {materialActions:ReactNode; horizonAction?:ReactNode; runAction:ReactNode}; reload: () => void; columnSettings: ReactNode;
}) {
    return <RmMenu name="Pengaturan">{close => {
        const {materialActions,horizonAction,runAction} = commands(close);
        return <>
        <strong>Tampilan</strong>
        <div className="flex flex-wrap gap-2">
            {[false,true].map(value => <Button key={String(value)} variant="outline" size="sm" aria-pressed={compact === value}
                className="aria-pressed:bg-muted" onClick={() => { setCompact(value); close(); }}>
                {value ? "Ringkas" : <><span className="hidden lg:inline">Standar</span><span className="lg:hidden">Kartu</span></>}
            </Button>)}
            {columnSettings}
            <Button size="sm" variant="outline" className="lg:hidden" onClick={() => { table.onSort("sku"); close(); }}>
                Urutkan SKU {table.sortBy === "sku" && table.sortOrder === "asc" ? "Z–A" : "A–Z"}
            </Button>
            <div className="flex w-full flex-wrap items-center gap-1">
                <Button size="sm" variant="ghost" onClick={() => { reload(); close(); }}>Muat ulang</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => { resetColumns(); close(); }}>
                    <RotateCcw/>Reset Tampilan
                </Button>
            </div>
        </div>
        <div role="group" aria-label="Filter Forecast RM" className="grid gap-2 border-t pt-3">
            {table.group && <>
                <strong>Horizon</strong>
                <div className="grid grid-cols-2 items-end gap-2">
                    <RecommendationHorizonFilters group={table.group} needHorizon={table.horizon} openPoMonths={table.po_months}/>
                </div>
                {horizonAction}
                <strong className="border-t pt-3">Daftar RM</strong>
                <div role="group" aria-label="Daftar RM" className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
                    {(["VISIBLE", "HIDDEN"] as const).map(value =>
                        <Button key={value} variant="ghost" aria-pressed={table.visibility === value}
                            className="h-11 gap-1 px-1 text-xs aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-sm lg:h-9"
                            onClick={() => { if (table.visibility !== value) table.setVisibility(value); close(); }}>
                            {value === "VISIBLE" ? <><Eye/>Rekomendasi</> : <><EyeOff/>Tersembunyi</>}
                        </Button>)}
                </div>
            </>}
            {materialActions}{runAction}
        </div>
    </>; }}</RmMenu>;
}

export function RmListEmpty({filtered, table}: RmFilterRowProps & {filtered:boolean}) {
    return (
        <div className="flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border bg-muted/30 py-12 text-center">
                <Search className="h-6 w-6 text-muted-foreground" />
                <p className="text-sm font-bold text-foreground">{filtered ? "Tidak ada RM yang sesuai filter" : "Tidak ada data forecast RM"}</p>
                {filtered && <Button variant="outline" size="sm" onClick={table.resetFilters}>Reset Semua</Button>}
                <p className="text-xs text-muted-foreground">Sesuaikan periode mulai, horizon, atau filter pencarian.</p>
            </div>
    );
}
