import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent } from "@/components/ui/card";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { notificationAtom } from "@/shared/store";
import type { ResponseItemStockOutletItemDTO } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { OUTLET_ITEM_STOCK_TABS, outletTabPatch, type OutletItemStockSearch } from "../outlet-state";
import { OUTLET_ADJUST_SAVED, OUTLET_CONDITION_SAVED } from "../outlet-messages";
import { useActionOutletCondition, useFormOutletAdjust } from "../use.outlet";
import { OutletAdjustPanel } from "./outlet-adjust-panel";
import { OutletConditionPanel } from "./outlet-condition-panel";
import { OutletDaftar } from "./outlet-daftar";
import { OutletTransferTab } from "./outlet-transfer-tab";
import { OutletSalesTab } from "@/features/warehouse/item-stock/outlet-sales/components/outlet-sales-tab";

const TAB_CLASS = "rounded-none border-b-2 border-transparent px-3 data-[state=active]:border-primary";
const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";

interface OutletStockScreenProps {
    /** The URL state of the screen: the route validates it. */
    search: OutletItemStockSearch;
    /** Writes a patch of the URL state. An undefined value removes its key. */
    onSearchChange: (patch: Partial<OutletItemStockSearch>) => void;
}

/**
 * Stok Item Outlet (ui.md S7f, S7g): a list report with the tabs Daftar, Transfer, and Impor Penjualan. The title differs from the old "Stok Outlet" (BR84).
 * The header has no primary action: "Buat Retur" sits in the toolbar of the tab Transfer, "Impor Penjualan" in the toolbar of its tab. The panels are local state.
 */
export function OutletStockScreen({ search, onSearchChange }: OutletStockScreenProps) {
    usePageTitle("Stok Item Outlet");
    const navigate = useNavigate();
    const setNotification = useSetAtom(notificationAtom);
    // The outcomes live in this screen: a lost answer keeps its slot after the panel closes, so a reopened panel resends the same key (FS12).
    const adjustOutcome = useFormOutletAdjust();
    const conditionOutcome = useActionOutletCondition();
    const [adjusting, setAdjusting] = useState<ResponseItemStockOutletItemDTO | null>(null);
    const [changing, setChanging] = useState<ResponseItemStockOutletItemDTO | null>(null);
    // The row of the held attempt: it names the item in the notice while no panel is open.
    const [adjustHeld, setAdjustHeld] = useState<ResponseItemStockOutletItemDTO | null>(null);
    const [conditionHeld, setConditionHeld] = useState<ResponseItemStockOutletItemDTO | null>(null);

    // A failure without a held attempt would show again in the next panel: drop it before a panel opens or closes.
    const discardSlotless = (outcome: typeof adjustOutcome | typeof conditionOutcome) => {
        if (!outcome.attempt && (outcome.status === "uncertain" || outcome.status === "failure")) outcome.discard();
    };
    const openAdjust = (row: ResponseItemStockOutletItemDTO) => {
        discardSlotless(adjustOutcome);
        if (!adjustOutcome.attempt) setAdjustHeld(row);
        setAdjusting(row);
    };
    const openCondition = (row: ResponseItemStockOutletItemDTO) => {
        discardSlotless(conditionOutcome);
        if (!conditionOutcome.attempt) setConditionHeld(row);
        setChanging(row);
    };
    const changeTab = (value: string) => {
        const tab = OUTLET_ITEM_STOCK_TABS.find((item) => item === value);
        // A new tab starts with its own filters: the SKU search of Daftar is not a document number search.
        if (tab && tab !== search.tab) onSearchChange(outletTabPatch(tab));
    };

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">Stok Item Outlet</h1>
            </header>

            {adjustOutcome.attempt?.phase === "uncertain" && !adjusting && adjustHeld && (
                <MutationOutcomeNotice title={UNCERTAIN_TITLE} description={`Adjust ${adjustHeld.item.sku} belum dipastikan. Buka Adjust item itu untuk memastikan.`} />
            )}
            {conditionOutcome.attempt?.phase === "uncertain" && !changing && conditionHeld && (
                <MutationOutcomeNotice title={UNCERTAIN_TITLE} description={`Ubah Kondisi ${conditionHeld.item.sku} belum dipastikan. Buka Ubah Kondisi item itu untuk memastikan.`} />
            )}

            <Tabs value={search.tab} onValueChange={changeTab}>
                <TabsList className="h-auto justify-start gap-1 rounded-none border-b border-border bg-transparent p-0">
                    <TabsTrigger value="daftar" className={TAB_CLASS}>Daftar</TabsTrigger>
                    <TabsTrigger value="transfer" className={TAB_CLASS}>Transfer</TabsTrigger>
                    <TabsTrigger value="sales-import" className={TAB_CLASS}>Impor Penjualan</TabsTrigger>
                </TabsList>
                <Card className="mt-4 min-w-0 gap-0 rounded-md border-border py-0 shadow-none">
                    <CardContent className="min-w-0 px-3 py-3 sm:px-4 sm:py-4">
                        <TabsContent value="daftar" className="mt-0">
                            <OutletDaftar search={search} onSearchChange={onSearchChange} onAdjust={openAdjust} onChangeCondition={openCondition} />
                        </TabsContent>
                        <TabsContent value="transfer" className="mt-0">
                            <OutletTransferTab search={search} onSearchChange={onSearchChange} />
                        </TabsContent>
                        <TabsContent value="sales-import" className="mt-0">
                            <OutletSalesTab search={search} onSearchChange={onSearchChange} />
                        </TabsContent>
                    </CardContent>
                </Card>
            </Tabs>

            {adjusting && (
                <OutletAdjustPanel
                    row={adjusting}
                    outcome={adjustOutcome}
                    onClose={() => { discardSlotless(adjustOutcome); setAdjusting(null); }}
                    onSaved={() => {
                        setNotification({ title: "Adjust Stok Outlet", message: OUTLET_ADJUST_SAVED });
                        setAdjusting(null);
                    }}
                />
            )}
            {changing && (
                <OutletConditionPanel
                    row={changing}
                    outcome={conditionOutcome}
                    onClose={() => { discardSlotless(conditionOutcome); setChanging(null); }}
                    onSaved={(response) => {
                        setNotification({ title: "Ubah Kondisi Outlet", message: OUTLET_CONDITION_SAVED });
                        setChanging(null);
                        // The document page is the place to reverse the move (AC155).
                        void navigate({ to: "/outlet/item-stock/condition/$slug", params: { slug: response.document.slug } });
                    }}
                />
            )}
        </div>
    );
}
