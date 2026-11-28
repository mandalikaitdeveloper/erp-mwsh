import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePageTitle } from "@/components/providers/page-title";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { QueryWarehouseStockDTO } from "@erp/shared/warehouse/stock/stock.schema";
import { useWarehouse, useWarehouseActions } from "../use.warehouse";
import {
    WAREHOUSE_DETAIL_TAB_LABELS,
    resolveWarehouseDetailTab,
    visibleWarehouseDetailTabs,
    type WarehouseDetailTab,
} from "../warehouse-detail-tabs";
import { WarehouseStockSection } from "../stock/components/stock-section";
import { StockOpnameToleranceDialog } from "../stock-opname/components/tolerance-dialog";
import { WarehouseTransferSection } from "../transfer/components/warehouse-transfer-section";
import { WarehouseOpnameSection } from "../stock-opname/components/warehouse-opname-section";
import { WarehouseFormDialog } from "./warehouse-form-dialog";
import { WarehouseDetailHeader } from "./detail-header";
import { WarehouseNetworkSection } from "./warehouse-network-section";
import { WarehouseInfoSection } from "./warehouse-info-section";

interface Props {
    slug: string;
    /** Stok section list state, from the URL search of the route (FD04). */
    query: QueryWarehouseStockDTO;
    navigate: (next: QueryWarehouseStockDTO, replace?: boolean) => void;
    /** Active tab from the URL; a missing or hidden tab falls back to the first visible tab. */
    tab?: WarehouseDetailTab;
    onTabChange: (tab: WarehouseDetailTab) => void;
    /** History page of the tab Stock Opname, from the URL (`opname_page`). */
    opnamePage: number;
    onOpnamePageChange: (page: number) => void;
}

// Object page (floorplans.md): header with key facts, then one tab per section.
export function WarehouseDetail({ slug, query, navigate: navigateStock, tab, onTabChange, opnamePage, onOpnamePageChange }: Props) {
    const navigate = useNavigate();
    const permissions = usePermissions();
    const { warehouse, isLoading } = useWarehouse(undefined, slug);
    const { remove, restore } = useWarehouseActions();
    const [editOpen, setEditOpen] = useState(false);
    const [toleranceOpen, setToleranceOpen] = useState(false);
    // The topbar breadcrumb showed "ERP > ERP" on this page (QA Q9).
    usePageTitle(warehouse ? `Detail Gudang — ${warehouse.name}` : "Detail Gudang");

    if (isLoading || !warehouse) return <WarehouseDetailSkeleton />;

    const tabs = visibleWarehouseDetailTabs(warehouse, {
        stockRead: permissions.has(PERMISSIONS.warehouse.stockRead),
        transferRead: permissions.has(PERMISSIONS.warehouse.transferRead),
        opnameRead: permissions.has(PERMISSIONS.warehouse.opnameRead),
    });
    const activeTab = resolveWarehouseDetailTab(tab, tabs);

    return (
        <div className="flex w-full flex-col gap-5">
            <WarehouseDetailHeader
                warehouse={warehouse}
                isRemoving={remove.isPending}
                isRestoring={restore.isPending}
                onRemove={async () => {
                    await remove.mutateAsync(slug);
                    void navigate({ to: "/warehouse" });
                }}
                onRestore={() => restore.mutate(slug, { onSuccess: () => void navigate({ to: "/warehouse" }) })}
            />

            <Tabs value={activeTab} onValueChange={(value) => onTabChange(value as WarehouseDetailTab)} className="gap-4">
                <TabsList aria-label="Bagian Gudang" className="h-auto w-full flex-wrap justify-start gap-x-1 rounded-none border-b border-border bg-transparent p-0">
                    {tabs.map((value) => (
                        <TabsTrigger
                            key={value}
                            value={value}
                            className="h-10 flex-none rounded-none border-0 border-b-2 border-transparent px-3 text-sm text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
                        >
                            {WAREHOUSE_DETAIL_TAB_LABELS[value]}
                        </TabsTrigger>
                    ))}
                </TabsList>

                {tabs.includes("stock") && (
                    <TabsContent value="stock">
                        <WarehouseStockSection slug={slug} warehouseTypes={warehouse.type} query={query} navigate={navigateStock} />
                    </TabsContent>
                )}
                {tabs.includes("transfer") && (
                    <TabsContent value="transfer">
                        <WarehouseTransferSection warehouse={warehouse} />
                    </TabsContent>
                )}
                {tabs.includes("opname") && (
                    <TabsContent value="opname">
                        <WarehouseOpnameSection warehouse={warehouse} opnamePage={opnamePage} onOpnamePageChange={onOpnamePageChange} />
                    </TabsContent>
                )}
                <TabsContent value="network" className="flex flex-col gap-3">
                    <WarehouseNetworkSection warehouse={warehouse} />
                </TabsContent>
                <TabsContent value="info">
                    <WarehouseInfoSection
                        warehouse={warehouse}
                        onEdit={() => setEditOpen(true)}
                        onEditTolerance={() => setToleranceOpen(true)}
                    />
                </TabsContent>
            </Tabs>

            <WarehouseFormDialog open={editOpen} warehouse={warehouse} onOpenChange={setEditOpen} />
            {warehouse.stock_role === "STANDARD" && (
                <StockOpnameToleranceDialog
                    open={toleranceOpen}
                    onOpenChange={setToleranceOpen}
                    warehouseSlug={warehouse.slug}
                    warehouseName={warehouse.name}
                    currentTolerancePct={warehouse.opname_tolerance_pct}
                />
            )}
        </div>
    );
}

function WarehouseDetailSkeleton() {
    return (
        <div className="flex flex-col gap-5" aria-busy="true" aria-label="Memuat gudang">
            <div className="h-4 w-32 animate-pulse rounded bg-muted" />
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="flex flex-col gap-3 p-6">
                    <div className="h-6 w-1/3 animate-pulse rounded bg-muted" />
                    <div className="h-4 w-1/4 animate-pulse rounded bg-muted" />
                </CardContent>
            </Card>
        </div>
    );
}
