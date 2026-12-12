import { PackageSearch, RotateCcw } from "lucide-react";
import { PURCHASE_TRACKING_HISTORY_STATUS } from "@erp/shared/purchase/tracking/tracking.schema";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/components/providers/page-title";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PURCHASE_ORDER_CATEGORY_LABELS, purchaseOrderStatusLabel } from "@/features/purchase/po/po.labels";
import { TRACKING_LIST_TABS } from "../tracking-search";
import { TRACKING_LIST_TAB_LABELS } from "../tracking.labels";
import { useTrackingTableState } from "../use.tracking";
import { TrackingHistoryList } from "./tracking-history-list";
import { TrackingProductionList } from "./tracking-production-list";

const ALL = "ALL";

/**
 * List report of PO Tracking (DS-F02): title, tabs, filter row, then the list of the tab. The URL search is the only
 * list state (tab, category, status, search; never a page); `useTrackingTableState` reads and writes it.
 */
export function TrackingList() {
    usePageTitle("PO Tracking");
    const table = useTrackingTableState();
    const search = table.query;
    const tab = table.tab;
    const filtered = Boolean(search.search || search.category || search.status || table.search);

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex items-start gap-3">
                <div className="rounded-md bg-primary/10 p-2.5 text-primary"><PackageSearch className="size-5" aria-hidden="true" /></div>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">PO Tracking</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Pantau produksi, pengiriman, dan penerimaan PO yang sudah dipesan.</p>
                </div>
            </div>

            <Tabs value={tab} onValueChange={(next) => table.setTab(TRACKING_LIST_TABS.find((candidate) => candidate === next) ?? "production")}>
                <TabsList>
                    {TRACKING_LIST_TABS.map((value) => <TabsTrigger key={value} value={value}>{TRACKING_LIST_TAB_LABELS[value]}</TabsTrigger>)}
                </TabsList>
            </Tabs>

            <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-end">
                <div className="flex flex-col gap-1.5">
                    <label htmlFor="tracking-search" className="text-[10px] font-extrabold uppercase text-muted-foreground">{tab === "production" ? "Cari nomor PO / kode RM / nama RM" : "Cari nomor PO"}</label>
                    <Input
                        id="tracking-search"
                        placeholder={tab === "production" ? "Cari nomor PO, kode RM, atau nama RM…" : "Cari nomor PO…"}
                        value={table.search}
                        maxLength={100}
                        onChange={(event) => table.setSearch(event.target.value)}
                        className="h-9 bg-card text-xs sm:w-72"
                    />
                </div>
                <Select value={search.category ?? ALL} onValueChange={(value) => table.patch({ category: value === ALL ? undefined : PurchaseOrderCategory.find((item) => item === value) })}>
                    <SelectTrigger aria-label="Kategori" className="h-9 w-full bg-card text-xs md:w-40"><SelectValue placeholder="Kategori" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>Semua kategori</SelectItem>
                        {PurchaseOrderCategory.map((category) => <SelectItem key={category} value={category}>{PURCHASE_ORDER_CATEGORY_LABELS[category]}</SelectItem>)}
                    </SelectContent>
                </Select>
                {tab === "history" && (
                    <Select value={search.status ?? ALL} onValueChange={(value) => table.patch({ status: PURCHASE_TRACKING_HISTORY_STATUS.find((item) => item === value) })}>
                        <SelectTrigger aria-label="Status" className="h-9 w-full bg-card text-xs md:w-44"><SelectValue placeholder="Status" /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value={ALL}>Semua status</SelectItem>
                            {PURCHASE_TRACKING_HISTORY_STATUS.map((status) => <SelectItem key={status} value={status}>{purchaseOrderStatusLabel(status)}</SelectItem>)}
                        </SelectContent>
                    </Select>
                )}
                {filtered && <Button variant="outline" className="h-9 text-xs" onClick={table.reset}><RotateCcw className="size-4" />Reset</Button>}
            </div>

            {tab === "production" ? <TrackingProductionList search={search} filtered={filtered} /> : <TrackingHistoryList search={search} />}
        </div>
    );
}
