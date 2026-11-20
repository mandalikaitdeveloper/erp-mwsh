import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PurchaseOrderListHeader } from "./po-list-header";
import { usePurchaseOrderTableState, usePurchaseOrderViewMode } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { PurchaseOrderInfiniteDocumentList, PurchaseOrderInfiniteLineList, type PurchaseOrderLineStatus } from "./po-infinite-lists";
import { PurchaseOrderViewModeToggle } from "./po-view-mode-toggle";
import { PurchaseOrderFilters } from "./po-filters";
import { PurchaseOrderStatusRadio } from "./po-status-radio";
import { PoManualCategoryDialog } from "./po-manual-category-dialog";
import { ReadyWorkOrderSection } from "../candidates/components/ready-work-order-section";
import { PurchaseOrderCandidatesCard } from "../candidates/components/candidates-card";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { QueryPurchaseOrderDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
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

export { PurchaseOrderDetailPage } from "./po-detail-page";
export { PurchaseOrderEmptyState, PurchaseOrderListError, PurchaseOrderListSkeleton } from "./po-list-states";

const CATEGORY_OPTIONS: readonly { value: PurchaseOrderCategory; label: string }[] = [
    { value: "FRAGRANCE", label: "Fragrance" },
    { value: "IMPORT", label: "Impor" },
    { value: "LOCAL", label: "Lokal" },
];
const ALL_CATEGORIES = "ALL";
const READY_SECTION_ID = "po-ready-wo-section";
const DRAFT_SECTION_ID = "po-draft-section";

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
    const { wo_search, wo_month, wo_year, wo_page, ...query } = search;
    void wo_search;
    void wo_month;
    void wo_year;
    void wo_page;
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
    const category = search.category !== undefined && readableCategories.some((option) => option.value === search.category)
        ? search.category
        : undefined;
    // One readable category needs no "Semua kategori"; with several, no category in the URL means all of them.
    const categoryOptions = readableCategories.length > 1
        ? [{ value: ALL_CATEGORIES, label: "Semua kategori" }, ...readableCategories]
        : readableCategories;
    const categoryValue = category ?? (readableCategories.length === 1 ? readableCategories[0]!.value : ALL_CATEGORIES);
    const scopedSearch: PurchaseOrderListSearchDTO = { ...search, category };
    const tab = purchaseOrderListTab(search);
    const isDraftTab = tab === "draft-wo";
    const lineStatus = lineStatusOf(tab, search);

    // Infinite lists keep only filters and sort in the URL (FD04 mode 2): drop page and take from every patch.
    const patchSearch = useCallback((patch: Partial<PurchaseOrderListSearchDTO>) => {
        const next = withoutPaging(patch);
        if (onPatchSearch) onPatchSearch(next);
        else void navigate({ to: "/purchase/po", search: (current) => ({ ...current, ...next }) });
    }, [onPatchSearch, navigate]);

    const queryPart = withoutWorkOrderKeys(scopedSearch);
    const draftTable = usePurchaseOrderTableState({ mode: "draft", searchValues: queryPart, onPatch: patchSearch });
    const lifecycleTable = usePurchaseOrderTableState({
        mode: "lifecycle",
        searchValues: { ...queryPart, status: lineStatus ?? "ORDERED" },
        onPatch: patchSearch,
    });
    const table = isDraftTab ? draftTable : lifecycleTable;
    const tabLabel = PO_LIST_TABS.find((option) => option.value === tab)?.label ?? "";

    const [viewMode, setViewMode] = usePurchaseOrderViewMode();
    const itemView = lineStatus !== null && viewMode === "item";
    // A concrete filter the user can draft in decides the category. Otherwise the buyer names it; with only one choice there is nothing to ask.
    const filterDraftCategory = category !== undefined && draftCategories.some((option) => option.value === category) ? category : undefined;
    const [pickingCategory, setPickingCategory] = useState(false);

    // Focus a section of the Draf & WO tab. From another tab, return to it first and focus once it is shown.
    const [pendingFocus, setPendingFocus] = useState<string | null>(null);
    // The menu returns focus to its trigger when it closes. Run the shortcut after that, so the section keeps focus.
    const menuTarget = useRef<string | null>(null);
    const focusSection = (id: string): boolean => {
        const element = document.getElementById(id);
        if (!element) return false;
        element.scrollIntoView({ behavior: "smooth", block: "start" });
        element.focus({ preventScroll: true });
        return true;
    };
    useEffect(() => {
        if (pendingFocus !== null && isDraftTab && focusSection(pendingFocus)) setPendingFocus(null);
    }, [pendingFocus, isDraftTab]);
    const goToSection = (id: string) => {
        if (isDraftTab) {
            focusSection(id);
            return;
        }
        setPendingFocus(id);
        patchSearch({ ...purchaseOrderTabPatch("draft-wo"), wo_page: undefined });
    };

    // A WO is saved as a draft before this point, so the wizard always opens a persisted draft with its current version.
    const openDraft = (po: ResponsePurchaseOrderDTO) => void navigate({ to: "/purchase/po/$slug/edit", params: { slug: po.slug } });
    const openManual = (target: PurchaseOrderCategory) => void navigate({ to: "/purchase/po/new", search: { category: target } });
    const createManual = () => {
        // No filter and one choice: nothing to ask. A filter the user cannot draft in never decides the category.
        const only = category === undefined && draftCategories.length === 1 ? draftCategories[0]?.value : undefined;
        const target = filterDraftCategory ?? only;
        if (target !== undefined) openManual(target);
        else setPickingCategory(true);
    };
    const feedQuery = purchaseOrderFeedQuery(scopedSearch);
    // WOs not yet in a draft, DRAFT and APPROVED: one card per category in scope. Both WO lists show one period.
    const candidateCategories = category === undefined ? readableCategories : readableCategories.filter((option) => option.value === category);
    const woPeriod = workOrderPeriod(scopedSearch);

    return (
        <div className="flex w-full flex-col gap-5">
            <PurchaseOrderListHeader
                category={categoryValue}
                categories={categoryOptions}
                onCategoryChange={(value) => patchSearch({ category: value === ALL_CATEGORIES ? undefined : (value as PurchaseOrderCategory), wo_page: undefined })}
                status={tab}
                statuses={PO_LIST_TABS}
                onStatusChange={(value) => patchSearch({ ...purchaseOrderTabPatch(value as PurchaseOrderListTab), wo_page: undefined })}
                actions={draftCategories.length > 0 && (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button size="sm" className="font-bold">
                                <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                                Buat PO
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                            align="end"
                            onCloseAutoFocus={(event) => {
                                const target = menuTarget.current;
                                if (target === null) return;
                                event.preventDefault();
                                menuTarget.current = null;
                                goToSection(target);
                            }}
                        >
                            <DropdownMenuItem onSelect={() => { menuTarget.current = READY_SECTION_ID; }}>Buat PO dari WO</DropdownMenuItem>
                            <DropdownMenuItem onSelect={createManual}>Buat PO Manual</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            />

            {isDraftTab ? (
                <>
                    <div className="flex justify-end">
                        <Button variant="link" size="sm" onClick={() => goToSection(DRAFT_SECTION_ID)}>Ke Draf PO</Button>
                    </div>
                    {candidateCategories.map((option) => (
                        <PurchaseOrderCandidatesCard
                            key={option.value}
                            category={option.value}
                            categoryLabel={option.label}
                            period={woPeriod}
                            onPeriodChange={(month, year) => patchSearch({ wo_month: month, wo_year: year, wo_page: undefined })}
                        />
                    ))}
                    <ReadyWorkOrderSection search={scopedSearch} onPatch={patchSearch} onDraftReady={openDraft} />
                    <section id={DRAFT_SECTION_ID} aria-label="Draf PO" tabIndex={-1} className="flex flex-col gap-3 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <h2 className="text-base font-bold text-foreground">Draf PO</h2>
                        <Card className="rounded-md border-border shadow-none">
                            <CardHeader className="space-y-4 p-4 md:p-6">
                                <PurchaseOrderFilters table={table} scopeLabel="Hanya draf" />
                            </CardHeader>
                            <CardContent className="border-t border-border p-6">
                                <PurchaseOrderInfiniteDocumentList query={feedQuery} emptyTitle="Belum ada draf PO" />
                            </CardContent>
                        </Card>
                    </section>
                </>
            ) : (
                <Card className="rounded-md border-border shadow-none">
                    <CardHeader className="space-y-4 p-4 md:p-6">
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
                        <PurchaseOrderFilters table={table} scopeLabel={tabLabel} />
                    </CardHeader>
                    <CardContent className="border-t border-border p-6">
                        {itemView && lineStatus !== null ? (
                            <PurchaseOrderInfiniteLineList status={lineStatus} query={feedQuery} />
                        ) : (
                            <PurchaseOrderInfiniteDocumentList query={feedQuery} emptyTitle={`Belum ada Pesanan Pembelian (PO) pada tab ${tabLabel}`} />
                        )}
                    </CardContent>
                </Card>
            )}

            <PoManualCategoryDialog
                open={pickingCategory}
                onOpenChange={setPickingCategory}
                categories={draftCategories}
                onPick={(picked) => { setPickingCategory(false); openManual(picked); }}
            />
        </div>
    );
}
