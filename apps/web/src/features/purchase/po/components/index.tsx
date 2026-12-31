import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { createPortal } from "react-dom";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatQuantity } from "@/lib/utils";
import { purchaseOrderStatusLabel } from "../po.labels";
import { PurchaseOrderListHeader } from "./po-list-header";
import { usePurchaseOrderTableState, usePurchaseOrderViewMode } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { PurchaseOrderInfiniteDocumentList, PurchaseOrderInfiniteLineList, type PurchaseOrderLineStatus } from "./po-infinite-lists";
import { PurchaseOrderViewModeToggle } from "./po-view-mode-toggle";
import { PurchaseOrderFilters, purchaseOrderFilterActive, resetPurchaseOrderFilters } from "./po-filters";
import { PurchaseOrderStatusRadio } from "./po-status-radio";
import { PoManualCategoryDialog } from "./po-manual-category-dialog";
import { PO_LIST_EMPTY_TITLES } from "./po-list-states";
import type { PurchaseOrderListSearchDTO } from "../po-list.schema";
import {
    PO_LIST_TABS,
    purchaseOrderFeedQuery,
    purchaseOrderListTab,
    purchaseOrderTabPatch,
    type PurchaseOrderListTab,
} from "../po-list-tabs";
import { poPermission, type PurchaseOrderCategory } from "../po-permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";

export { PurchaseOrderDetailPage } from "./po-detail-page";
export { PurchaseOrderEmptyState, PurchaseOrderListError, PurchaseOrderListSkeleton } from "./po-list-states";

const CATEGORY_OPTIONS: readonly { value: PurchaseOrderCategory; label: string }[] = [
    { value: "FRAGRANCE", label: "Fragrance" },
    { value: "IMPORT", label: "Impor" },
    { value: "LOCAL", label: "Lokal" },
];

// Per-item rows exist for the tabs Ordered and Cancelled only. The status filter of Ordered is also the per-item status.
const ORDERED_STATUSES = ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"] as const;
type OrderedStatus = (typeof ORDERED_STATUSES)[number];
type LineStatus = PurchaseOrderLineStatus;
// Draft rows are the ones the buyer submits in bulk (BR12).
const SELECTABLE_TABS: readonly PurchaseOrderListTab[] = ["draft", "revision"];
// Before the order goes out, the table shows the items of a PO below its row. The other tabs keep the dialog with receipt quantities.
const EXPANDABLE_TABS: readonly PurchaseOrderListTab[] = ["draft", "waiting_approval", "revision"];

function withoutPaging<T extends { page?: unknown; take?: unknown }>(query: T): Omit<T, "page" | "take"> {
    const { page, take, ...rest } = query;
    void page;
    void take;
    return rest;
}

/** The status filter of the tab Ordered; `undefined` is "Semua" (AC20). */
function orderedFilterOf(search: PurchaseOrderListSearchDTO): OrderedStatus | undefined {
    return ORDERED_STATUSES.find((status) => status === search.status);
}

function lineStatusOf(tab: PurchaseOrderListTab, search: PurchaseOrderListSearchDTO): LineStatus | null {
    if (tab === "ordered") return orderedFilterOf(search) ?? "ORDERED";
    if (tab === "cancelled") return "CANCELLED";
    return null;
}

export type PurchaseOrderListPageProps = {
    search?: PurchaseOrderListSearchDTO;
    onPatchSearch?: (next: Partial<PurchaseOrderListSearchDTO>) => void;
};

export function PurchaseOrderListPage({ search = {}, onPatchSearch }: PurchaseOrderListPageProps) {
    usePageTitle("Pesanan Pembelian (PO)");
    const { has, hasAll } = usePermissions();
    const navigate = useNavigate();

    // Every tab needs a purchase read key of the category. No other key opens the list (BR1).
    const readableCategories = CATEGORY_OPTIONS.filter((option) => has(poPermission(option.value, "read")));
    const draftCategories = readableCategories.filter((option) => hasAll(purchaseCapabilityPermissions(option.value, "draft")));
    const tab = purchaseOrderListTab(search);
    // One category at a time (user decision 2026-12-02, no "Semua kategori"). The route redirects a URL without one;
    // until then the first readable category applies, in the same order as the route guard.
    const activeOption = readableCategories.find((option) => option.value === search.category) ?? readableCategories[0];
    const category = activeOption?.value;
    const scopedSearch: PurchaseOrderListSearchDTO = { ...search, category };
    const visibleTabs = readableCategories.length > 0 ? PO_LIST_TABS : [];
    const [atEnd, setAtEnd] = useState(false);
    const stageStrip = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const strip = stageStrip.current;
        const list = strip?.querySelector<HTMLElement>('[role="tablist"]');
        const selected = list?.querySelector<HTMLElement>('[aria-selected="true"]');
        if (!strip || !list || !selected) return;

        // Scroll only the tab strip when a deep link or a narrower viewport hides the active stage.
        const revealStage = () => {
            const bounds = strip.getBoundingClientRect();
            const active = selected.getBoundingClientRect();
            if (active.left < bounds.left || active.right > bounds.right) {
                strip.scrollLeft += active.left - bounds.left - (bounds.width - active.width) / 2;
            }
        };
        revealStage();
        if (typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(revealStage);
        observer.observe(strip);
        observer.observe(list);
        return () => observer.disconnect();
    }, [tab]);
    const lineStatus = lineStatusOf(tab, search);

    // Infinite lists keep only filters and sort in the URL (FD04 mode 2): drop page and take from every patch.
    const patchSearch = useCallback((patch: Partial<PurchaseOrderListSearchDTO> & { page?: number; take?: number }) => {
        const next = withoutPaging(patch);
        if (onPatchSearch) onPatchSearch(next);
        else void navigate({ to: "/purchase/po", search: (current) => ({ ...current, ...next }) });
    }, [onPatchSearch, navigate]);

    // The category stays on a tab switch: every tab lists the same readable categories.
    const switchTab = (target: PurchaseOrderListTab) => patchSearch(purchaseOrderTabPatch(target));

    const draftTable = usePurchaseOrderTableState({ mode: "draft", searchValues: scopedSearch, onPatch: patchSearch });
    const lifecycleTable = usePurchaseOrderTableState({
        mode: "lifecycle",
        searchValues: { ...scopedSearch, status: lineStatus ?? "ORDERED" },
        onPatch: patchSearch,
    });
    const table = tab === "draft" || tab === "revision" ? draftTable : lifecycleTable;

    const [viewMode, setViewMode] = usePurchaseOrderViewMode();
    const itemView = lineStatus !== null && viewMode === "item";
    // The active category decides when the user can draft in it. A category the user may only read never picks another one silently.
    const activeDraftCategory = category !== undefined && draftCategories.some((option) => option.value === category) ? category : undefined;
    const [pickingCategory, setPickingCategory] = useState(false);

    const openManual = (target: PurchaseOrderCategory) => void navigate({ to: "/purchase/po/new", search: { category: target } });
    // "Buat PO" opens the manual PO only (BR1, AC1).
    const createManual = () => {
        if (activeDraftCategory !== undefined) openManual(activeDraftCategory);
        else setPickingCategory(true);
    };
    const [countSlot, setCountSlot] = useState<HTMLDivElement | null>(null);
    const [columnSlot, setColumnSlot] = useState<HTMLDivElement | null>(null);
    const renderColumns = (settings: ReactNode) => columnSlot && createPortal(settings, columnSlot);
    const feedQuery = purchaseOrderFeedQuery(scopedSearch);
    const viewToggle = <PurchaseOrderViewModeToggle mode={viewMode} onModeChange={(next) => {
        if (next !== viewMode) setViewMode(next);
    }} />;
    const renderCount = (total: number) => countSlot && createPortal(
        <h2 className="text-sm font-bold tabular-nums">
            {itemView ? "Item PO" : "PO"} <span className="font-medium text-muted-foreground">({formatQuantity(total)})</span>
        </h2>,
        countSlot,
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-4">
            <PurchaseOrderListHeader
                category={category}
                categories={readableCategories}
                onCategoryChange={(category) => patchSearch({ category })}
                actions={draftCategories.length > 0 && (
                    <Button size="sm" className="h-9 font-bold max-lg:h-11" onClick={createManual}>
                        <Plus className="size-4" aria-hidden />
                        Buat PO
                    </Button>
                )}
            />

            <Tabs value={tab} onValueChange={(value) => switchTab(value as PurchaseOrderListTab)} className="min-w-0 gap-0">
                <div className="flex min-w-0 border-b bg-card">
                    <div
                        ref={stageStrip}
                        className="min-w-0 flex-1 overflow-x-auto px-2 [scrollbar-width:none] sm:px-3"
                        onScroll={({ currentTarget: strip }) => setAtEnd(strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1)}
                    >
                        <TabsList aria-label="Status pesanan pembelian" className="h-auto justify-start gap-3 sm:gap-5 rounded-none bg-transparent p-0">
                            {visibleTabs.map((option) => (
                                <TabsTrigger key={option.value} value={option.value}
                                    className="h-11 flex-none rounded-none border-0 border-b-2 border-transparent px-1 text-xs text-muted-foreground focus-visible:ring-inset sm:text-[13px] data-[state=active]:font-semibold data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none">
                                    {option.label}
                                </TabsTrigger>
                            ))}
                        </TabsList>
                    </div>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 shrink-0 text-primary min-[500px]:hidden"
                        aria-label={atEnd ? "Geser ke tab sebelumnya" : "Geser ke tab berikutnya"}
                        onClick={() => {
                            const strip = stageStrip.current;
                            if (strip) strip.scrollLeft = atEnd ? 0 : strip.scrollWidth;
                        }}
                    >
                        {atEnd ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />}
                    </Button>
                </div>
                <TabsContent value={tab} className="min-w-0 space-y-3">
                    {activeOption && (
                        <PurchaseOrderFilters
                            table={table}
                            count={<div ref={setCountSlot} className="order-last w-full empty:hidden sm:order-first sm:mr-auto sm:w-auto" />}
                            itemControls={itemView && (
                                <div className="flex flex-wrap items-center gap-2">
                                    {viewToggle}
                                    {tab === "ordered" && (
                                        <Select value={lineStatus} onValueChange={(value) => {
                                            const status = ORDERED_STATUSES.find((option) => option === value);
                                            if (status) patchSearch({ tab: "ordered", status, scope: undefined });
                                        }}>
                                            <SelectTrigger aria-label="Status penerimaan" className="w-42 px-2 text-xs font-medium pointer-coarse:data-[size=default]:h-11 sm:w-44">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {ORDERED_STATUSES.map((status) => (
                                                    <SelectItem key={status} value={status} className="text-xs pointer-coarse:h-11">
                                                        {purchaseOrderStatusLabel(status)}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    )}
                                </div>
                            )}
                        >
                            {!itemView && lineStatus !== null && (
                                <div className="flex flex-wrap items-center gap-3">
                                    {viewToggle}
                                    {tab === "ordered" && (
                                        <PurchaseOrderStatusRadio
                                            status={orderedFilterOf(search)}
                                            statuses={ORDERED_STATUSES}
                                            allLabel="Semua"
                                            onStatusChange={(status) => patchSearch({ tab: "ordered", status, scope: undefined })}
                                        />
                                    )}
                                </div>
                            )}
                            <div ref={setColumnSlot} className="hidden empty:hidden lg:block" />
                        </PurchaseOrderFilters>
                    )}
                    {/* A token without a read key of any category has no tab and no list; the route guard answers 403 first. */}
                    {activeOption && <div className="min-w-0">
                        {itemView && lineStatus !== null ? (
                            <PurchaseOrderInfiniteLineList renderCount={renderCount} renderToolbar={renderColumns} status={lineStatus} query={feedQuery} />
                        ) : (
                            // The key follows the query: a change of tab, search, filter, or sort clears the row selection (ui.md).
                            <PurchaseOrderInfiniteDocumentList
                                key={JSON.stringify(feedQuery)}
                                renderCount={renderCount}
                                renderToolbar={renderColumns}
                                query={feedQuery}
                                selectable={SELECTABLE_TABS.includes(tab)}
                                expandItems={EXPANDABLE_TABS.includes(tab)}
                                emptyTitle={PO_LIST_EMPTY_TITLES[tab]}
                                emptyAction={tab === "draft" && draftCategories.length > 0 ? (
                                    <Button type="button" variant="outline" size="sm" onClick={createManual}>Buat PO</Button>
                                ) : undefined}
                                filterActive={purchaseOrderFilterActive(table) || (tab === "ordered" && orderedFilterOf(search) !== undefined)}
                                onResetFilters={() => {
                                    resetPurchaseOrderFilters(table);
                                    if (tab === "ordered" && orderedFilterOf(search) !== undefined) patchSearch({ tab: "ordered", status: undefined, scope: undefined });
                                }}
                            />
                        )}
                    </div>}
                </TabsContent>
            </Tabs>

            <PoManualCategoryDialog
                open={pickingCategory}
                onOpenChange={setPickingCategory}
                categories={draftCategories}
                onPick={(picked) => { setPickingCategory(false); openManual(picked); }}
            />
        </div>
    );
}
