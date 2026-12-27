import { PackageSearch, RotateCcw } from "lucide-react";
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

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex items-start gap-3">
                <div className="rounded-md bg-primary/10 p-2.5 text-primary"><PackageSearch className="size-5" aria-hidden="true" /></div>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">PO Tracking</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Pantau produksi, pengiriman, dan penerimaan PO yang sudah dipesan.</p>
                </div>
            </div>

            <PurchaseOrderCategoryRadio category={categories.active} categories={categories.options} onCategoryChange={(category) => table.patch({ category })} />

            <Tabs value={tab} onValueChange={(next) => table.setTab(TRACKING_LIST_TABS.find((candidate) => candidate === next) ?? "open")}>
                <TabsList>
                    {TRACKING_LIST_TABS.map((value) => <TabsTrigger key={value} value={value}>{TRACKING_LIST_TAB_LABELS[value]}</TabsTrigger>)}
                </TabsList>
            </Tabs>

            <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-end">
                <div className="flex flex-col gap-1.5">
                    <label htmlFor="tracking-search" className="text-[10px] font-extrabold uppercase text-muted-foreground">{SEARCH_LABELS[tab]}</label>
                    <Input
                        id="tracking-search"
                        placeholder={`${SEARCH_LABELS[tab]}…`}
                        value={table.search}
                        maxLength={100}
                        onChange={(event) => table.setSearch(event.target.value)}
                        className="h-9 bg-card text-xs sm:w-72"
                    />
                </div>
                {tab === "history" && (
                    // `Selesai` and `Dibatalkan` (BR1). The old `status` of an older link is cleared by any choice.
                    <Select value={search.tracking_status ?? ALL} onValueChange={(value) => table.patch({ tracking_status: PURCHASE_TRACKING_PO_HISTORY_STATUS.find((item) => item === value), status: undefined })}>
                        <SelectTrigger aria-label="Status" className="h-9 w-full bg-card text-xs md:w-44"><SelectValue placeholder="Status" /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value={ALL}>Semua status</SelectItem>
                            {PURCHASE_TRACKING_PO_HISTORY_STATUS.map((status) => <SelectItem key={status} value={status}>{TRACKING_PO_STATUS[status].label}</SelectItem>)}
                        </SelectContent>
                    </Select>
                )}
                {filtered && <Button variant="outline" className="h-9 text-xs" onClick={table.reset}><RotateCcw className="size-4" />Reset</Button>}
            </div>

            {tab === "open" && <TrackingOpenList search={search} onSelectCard={table.patch} />}
            {tab === "production" && <TrackingProductionList search={search} filtered={filtered} />}
            {tab === "history" && <TrackingHistoryList search={search} />}
        </div>
    );
}
