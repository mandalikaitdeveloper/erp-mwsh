import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { createPortal } from "react-dom";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Plus } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PurchaseOrderListHeader } from "./po-list-header";
import { usePurchaseOrderTableState, usePurchaseOrderViewMode } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { PurchaseOrderInfiniteDocumentList, PurchaseOrderInfiniteLineList, type PurchaseOrderLineStatus } from "./po-infinite-lists";
import { PurchaseOrderViewModeToggle } from "./po-view-mode-toggle";
import { PurchaseOrderFilters } from "./po-filters";
import { PurchaseOrderStatusRadio } from "./po-status-radio";
import { PoManualCategoryDialog } from "./po-manual-category-dialog";
import { PurchaseOrderCandidatesCard } from "../candidates/components/candidates-card";
import { AddToPoProvider, AddToPoRecovery } from "../candidates/components/add-to-po-outcome";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderListSearchDTO } from "../po-list.schema";
import {
    PO_LIST_TABS,
    purchaseOrderFeedQuery,
    purchaseOrderListTab,
    purchaseOrderOpenStatus,
    purchaseOrderTabPatch,
    workOrderPeriod,
    type PurchaseOrderListTab,
} from "../po-list-tabs";
import { poPermission, type PurchaseOrderCategory } from "../po-permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import { woTabCategories } from "../candidates/candidates.access";

export { PurchaseOrderDetailPage } from "./po-detail-page";
export { PurchaseOrderEmptyState, PurchaseOrderListError, PurchaseOrderListSkeleton } from "./po-list-states";

const CATEGORY_OPTIONS: readonly { value: PurchaseOrderCategory; label: string }[] = [
    { value: "FRAGRANCE", label: "Fragrance" },
    { value: "IMPORT", label: "Impor" },
    { value: "LOCAL", label: "Lokal" },
];

// Per-item rows exist for lifecycle states only.
const LINE_STATUS_BY_TAB = { received: "RECEIVED", cancelled: "CANCELLED" } as const;
const OPEN_STATUSES = ["ORDERED", "PARTIALLY_RECEIVED"] as const;
type LineStatus = PurchaseOrderLineStatus;

function withoutPaging<T extends { page?: unknown; take?: unknown }>(query: T): Omit<T, "page" | "take"> {
    const { page, take, ...rest } = query;
    void page;
    void take;
    return rest;
}

/** The list-query part of the URL: the keys of the WO section stay out of the draft list and its filters. */
function withoutWorkOrderKeys(search: PurchaseOrderListSearchDTO): QueryPurchaseOrderDTO {
    const { wo_month, wo_year, ...query } = search;
    void wo_month;
    void wo_year;
    return query;
}

function lineStatusOf(tab: PurchaseOrderListTab, search: PurchaseOrderListSearchDTO): LineStatus | null {
    if (tab === "open") return purchaseOrderOpenStatus(search);
    if (tab === "received" || tab === "cancelled") return LINE_STATUS_BY_TAB[tab];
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

    const readableCategories = CATEGORY_OPTIONS.filter((option) => has(poPermission(option.value, "read")));
    const draftCategories = readableCategories.filter((option) => hasAll(purchaseCapabilityPermissions(option.value, "draft")));
    // The tab Kebutuhan WO has its own picker (BR21, R25): all three categories for a Forecast key, else the categories
    // with a candidate key and a read key. A token with no category there sees no such tab.
    const woCategoryValues = woTabCategories(has);
    const workOrderCategories = CATEGORY_OPTIONS.filter((option) => woCategoryValues.includes(option.value));
    const tab = purchaseOrderListTab(search);
    const isWorkOrderTab = tab === "wo";
    // One category at a time (user decision 2026-12-02, no "Semua kategori"). The route redirects a URL without one;
    // until then the first category of the picker applies, in the same order as the route guard.
    const pickerCategories = isWorkOrderTab ? workOrderCategories : readableCategories;
    const activeOption = pickerCategories.find((option) => option.value === search.category) ?? pickerCategories[0];
    const category = activeOption?.value;
    const scopedSearch: PurchaseOrderListSearchDTO = { ...search, category };
    const visibleTabs = PO_LIST_TABS.filter((option) => option.value === "wo" ? workOrderCategories.length > 0 : readableCategories.length > 0);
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

    // A tab switch keeps the category only when the target tab lists it. Otherwise the URL drops it, and the guard of the
    // target tab picks the first category it allows; a direct URL with a forbidden category still answers 403 (P1-R1-F2).
    const switchTab = (target: PurchaseOrderListTab) => {
        const allowed = (target === "wo" ? workOrderCategories : readableCategories).some((option) => option.value === search.category);
        patchSearch({ ...purchaseOrderTabPatch(target), ...(search.category === undefined || allowed ? {} : { category: undefined }) });
    };

    const queryPart = withoutWorkOrderKeys(scopedSearch);
    const draftTable = usePurchaseOrderTableState({ mode: "draft", searchValues: queryPart, onPatch: patchSearch });
    const lifecycleTable = usePurchaseOrderTableState({
        mode: "lifecycle",
        searchValues: { ...queryPart, status: lineStatus ?? "ORDERED" },
        onPatch: patchSearch,
    });
    const table = tab === "draft" ? draftTable : lifecycleTable;
    const tabLabel = PO_LIST_TABS.find((option) => option.value === tab)?.label ?? "";

    const [viewMode, setViewMode] = usePurchaseOrderViewMode();
    const itemView = lineStatus !== null && viewMode === "item";
    // The active category decides when the user can draft in it. A category the user may only read never picks another one silently.
    const activeDraftCategory = category !== undefined && draftCategories.some((option) => option.value === category) ? category : undefined;
    const [pickingCategory, setPickingCategory] = useState(false);

    const openManual = (target: PurchaseOrderCategory) => void navigate({ to: "/purchase/po/new", search: { category: target } });
    const createManual = () => {
        if (activeDraftCategory !== undefined) openManual(activeDraftCategory);
        else setPickingCategory(true);
    };
    const [columnSlot, setColumnSlot] = useState<HTMLDivElement | null>(null);
    const renderColumns = (settings: ReactNode) => columnSlot && createPortal(settings, columnSlot);
    const feedQuery = purchaseOrderFeedQuery(scopedSearch);

    return (
        // The page holds the one "Tambah ke PO" attempt: it outlives the sheet, the row, the category, and the tab (P1-R2-F1).
        <AddToPoProvider>
        <div className="flex w-full min-w-0 flex-col gap-4">
            <AddToPoRecovery />
            <PurchaseOrderListHeader
                category={category}
                categories={pickerCategories}
                onCategoryChange={(category) => patchSearch({ category })}
                actions={draftCategories.length > 0 && (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button size="sm" className="font-bold">
                                <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                                Buat PO
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            {workOrderCategories.length > 0 && (
                                <DropdownMenuItem onSelect={() => switchTab("wo")}>Buat PO dari WO</DropdownMenuItem>
                            )}
                            <DropdownMenuItem onSelect={createManual}>Buat PO Manual</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            />

            <Card className="min-w-0 gap-0 py-0 shadow-none">
                <Tabs value={tab} onValueChange={(value) => switchTab(value as PurchaseOrderListTab)} className="min-w-0 gap-0">
                    <div ref={stageStrip} className="overflow-x-auto border-b border-border px-3 sm:px-4">
                        <TabsList aria-label="Status pesanan pembelian" className="h-auto justify-start gap-4 rounded-none bg-transparent p-0">
                            {visibleTabs.map((option) => (
                                <TabsTrigger key={option.value} value={option.value}
                                    className="h-11 flex-none rounded-none border-0 border-b-2 border-transparent px-1 text-muted-foreground focus-visible:ring-inset data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none">
                                    {option.label}
                                </TabsTrigger>
                            ))}
                        </TabsList>
                    </div>
                    <TabsContent value={tab} className="min-w-0 [&>[data-slot=card]]:border-0 [&>[data-slot=card]]:py-0">
                        {isWorkOrderTab ? (
                            // WOs not yet fully in a draft, DRAFT and APPROVED, of the active category only.
                            activeOption && (
                                <PurchaseOrderCandidatesCard
                                    key={activeOption.value}
                                    category={activeOption.value}
                                    categoryLabel={activeOption.label}
                                    period={workOrderPeriod(scopedSearch)}
                                    onPeriodChange={(month, year) => patchSearch({ wo_month: month, wo_year: year })}
                                />
                            )
                        ) : (
                            <>
                                <div className="px-3 pb-2 pt-3 sm:px-4">
                                    <PurchaseOrderFilters table={table}>
                                        {lineStatus !== null && (
                                            <div className="flex flex-wrap items-center gap-3">
                                                <PurchaseOrderViewModeToggle
                                                    mode={viewMode}
                                                    onModeChange={(next) => {
                                                        if (next !== viewMode) setViewMode(next);
                                                    }}
                                                />
                                                {tab === "open" && itemView && (
                                                    <PurchaseOrderStatusRadio
                                                        status={lineStatus}
                                                        statuses={OPEN_STATUSES}
                                                        onStatusChange={(status) => patchSearch({ status, scope: undefined })}
                                                    />
                                                )}
                                            </div>
                                        )}
                                        <div ref={setColumnSlot} className={itemView ? "empty:hidden" : "hidden empty:hidden lg:block"} />
                                    </PurchaseOrderFilters>
                                </div>
                                <CardContent className="px-3 pb-4 sm:px-4">
                                    {itemView && lineStatus !== null ? (
                                        <PurchaseOrderInfiniteLineList renderToolbar={renderColumns} status={lineStatus} query={feedQuery} />
                                    ) : (
                                        <PurchaseOrderInfiniteDocumentList
                                            renderToolbar={renderColumns}
                                            query={feedQuery}
                                            emptyTitle={tab === "draft" ? "Belum ada draf PO" : `Belum ada Pesanan Pembelian (PO) pada tab ${tabLabel}`}
                                        />
                                    )}
                                </CardContent>
                            </>
                        )}
                    </TabsContent>
                </Tabs>
            </Card>

            <PoManualCategoryDialog
                open={pickingCategory}
                onOpenChange={setPickingCategory}
                categories={draftCategories}
                onPick={(picked) => { setPickingCategory(false); openManual(picked); }}
            />
        </div>
        </AddToPoProvider>
    );
}
