import { RotateCcw, Search } from "lucide-react";
import { PURCHASE_TRACKING_PO_HISTORY_STATUS } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/components/providers/page-title";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PurchaseOrderCategoryRadio } from "@/features/purchase/po/components/po-category-radio";
import { TRACKING_LIST_TABS } from "../tracking-search";
import { TRACKING_LIST_TAB_LABELS, TRACKING_PO_STATUS } from "../tracking.labels";
import { useTrackingCategories, useTrackingTableState } from "../use.tracking";
import { TrackingHistoryList } from "./tracking-history-list";
import { TrackingOpenList } from "./tracking-open-list";
import { TrackingProductionList } from "./tracking-production-list";

const ALL = "ALL";

const SEARCH_LABELS = {
    open: "Cari nomor PO / No. Referensi / BL",
    production: "Cari nomor PO / kode RM / nama RM",
    history: "Cari nomor PO",
} as const;

/**
 * List report of PO Tracking (DS-F02): title, tabs, filter row, then the list of the tab. The URL search is the only
 * list state (tab, category, status, search; never a page); `useTrackingTableState` reads and writes it.
 */
export function TrackingList() {
    usePageTitle("PO Tracking");
    const table = useTrackingTableState();
    // One category at a time, like the PO list: the feeds read the category in use, not only the one in the URL.
    const categories = useTrackingCategories(table.query.category);
    const search = { ...table.query, category: categories.active };
    const tab = table.tab;
    // The category is a view, not a filter: Reset leaves it as it is.
    const filtered = Boolean(search.search || search.status || search.tracking_status || search.indicator || table.search);

    const controls = (
        <>
            <div className="relative w-full sm:w-80">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    aria-label={SEARCH_LABELS[tab]}
                    placeholder={tab === "open" ? "Cari nomor PO, referensi, atau BL" : SEARCH_LABELS[tab]}
                    value={table.search}
                    maxLength={100}
                    onChange={(event) => table.setSearch(event.target.value)}
                    className="h-11 border-muted-foreground bg-card pl-9 text-xs md:text-xs lg:h-9"
                />
            </div>
            {tab === "history" && (
                // `Selesai` and `Dibatalkan` (BR1). The old `status` of an older link is cleared by any choice.
                <Select value={search.tracking_status ?? ALL} onValueChange={(value) => table.patch({ tracking_status: PURCHASE_TRACKING_PO_HISTORY_STATUS.find((item) => item === value), status: undefined })}>
                    <SelectTrigger aria-label="Status" className="w-full bg-card text-xs max-lg:data-[size=default]:h-11 sm:w-44"><SelectValue placeholder="Status" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>Semua status</SelectItem>
                        {PURCHASE_TRACKING_PO_HISTORY_STATUS.map((status) => <SelectItem key={status} value={status}>{TRACKING_PO_STATUS[status].label}</SelectItem>)}
                    </SelectContent>
                </Select>
            )}
            {filtered && <Button variant="outline" className="h-11 text-xs lg:h-9" onClick={table.reset}><RotateCcw className="size-4" />Reset</Button>}
        </>
    );

    return (
        <div className="flex w-full min-w-0 flex-col">
            <h1 className="mb-2 text-2xl font-bold tracking-tight text-primary max-sm:text-xl">PO Tracking</h1>
            <PurchaseOrderCategoryRadio compact category={categories.active} categories={categories.options} onCategoryChange={(category) => table.patch({ category })} />

            <Tabs className="mt-4 min-w-0 border-b bg-card px-2 sm:px-3" value={tab} onValueChange={(next) => table.setTab(TRACKING_LIST_TABS.find((candidate) => candidate === next) ?? "open")}>
                <TabsList aria-label="Daftar PO" className="h-auto w-full justify-between gap-1 rounded-none bg-transparent p-0 sm:justify-start sm:gap-4">
                    {TRACKING_LIST_TABS.map((value) => (
                        <TabsTrigger key={value} value={value}
                            className="h-11 flex-none rounded-none border-0 border-b-2 border-transparent px-1 text-xs text-muted-foreground focus-visible:ring-inset sm:text-[13px] data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-primary data-[state=active]:shadow-none">
                            {TRACKING_LIST_TAB_LABELS[value]}
                        </TabsTrigger>
                    ))}
                </TabsList>
            </Tabs>

            {tab === "open" ? (
                <TrackingOpenList search={search} onSelectCard={table.patch} controls={controls} />
            ) : (
                <>
                    <div className="flex flex-wrap items-center justify-end gap-2 bg-card p-3">{controls}</div>
                    {tab === "production" ? <TrackingProductionList search={search} filtered={filtered} /> : (
                        <div className="mt-3"><TrackingHistoryList search={search} /></div>
                    )}
                </>
            )}
        </div>
    );
}
