import { useState } from "react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent } from "@/components/ui/card";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import type { ItemStockType } from "../stock.service";
import type { ItemStockAdjustCommand } from "../stock.schema";
import { useItemStockReload, type ItemStockAdjustTarget } from "../use.stock";
import { StockAdjustPanel } from "./stock-adjust-panel";
import { StockDaftar } from "./stock-daftar";
import { StockRingkasan } from "./stock-ringkasan";
import { ITEM_STOCK_TABS, itemStockObjectOf, stockTitleOf, type ItemStockSearch } from "../stock-state";

export interface StockListScreenProps {
    type: ItemStockType;
    /** The URL state of the screen: the route validates it. */
    search: ItemStockSearch;
    /** Writes a patch of the URL state. An undefined value removes its key. */
    onSearchChange: (patch: Partial<ItemStockSearch>) => void;
}

/** The item stock screen of one type: the title and the two tabs, Daftar and Ringkasan, kept in the URL (`tab`). */
export function StockListScreen({ type, search, onSearchChange }: StockListScreenProps) {
    // The topbar breadcrumb shows the same title as the h1 and the menu entry (BR20).
    usePageTitle(stockTitleOf(type));
    // The row whose Adjust panel is open. The panel is local state: it has no URL of its own (ui.md, Side panels).
    const [adjusting, setAdjusting] = useState<ResponseItemStockItemDTO | null>(null);
    // The Adjust command of this screen, from its send start until it is confirmed. A lost answer keeps it, so a reopened
    // panel of the same row resends the same key and body (FS10, FS12). It lives in this screen, not in the panel.
    const slot = useCommandAttemptSlot<ItemStockAdjustCommand, string | null, ItemStockAdjustTarget>();
    // A saved adjust whose refresh failed (DS-M07): the saved stock stays; the warning stays until "Muat Ulang" is fresh.
    const [staleAfterSave, setStaleAfterSave] = useState(false);
    const [reloading, setReloading] = useState(false);
    const reload = useItemStockReload(type);
    const changeTab = (value: string) => {
        const tab = ITEM_STOCK_TABS.find((item) => item === value);
        if (tab) onSearchChange({ tab });
    };
    const reloadAfterSave = async () => {
        setReloading(true);
        try {
            setStaleAfterSave(!(await reload()));
        } finally {
            setReloading(false);
        }
    };
    // While the panel is closed, an unconfirmed save of a row stays visible: the user checks the stock or sends it again.
    const pending = slot.attempt;
    const pendingNotice = pending?.phase === "uncertain" && adjusting === null;

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">{stockTitleOf(type)}</h1>
            </header>

            {staleAfterSave && (
                <MutationOutcomeNotice
                    description={`${itemStockObjectOf(type)} tersimpan. Data terbaru gagal dimuat.`}
                    actionLabel="Muat Ulang"
                    onAction={() => void reloadAfterSave()}
                    disabled={reloading}
                />
            )}
            {pendingNotice && pending && (
                <MutationOutcomeNotice
                    title="Status penyimpanan belum pasti"
                    description={`Adjust ${pending.target.sku} belum dipastikan. Buka Adjust item itu untuk memastikan.`}
                />
            )}

            <Tabs value={search.tab} onValueChange={changeTab}>
                <TabsList className="h-auto justify-start gap-1 rounded-none border-b border-border bg-transparent p-0">
                    <TabsTrigger value="daftar" className="rounded-none border-b-2 border-transparent px-3 data-[state=active]:border-primary">
                        Daftar
                    </TabsTrigger>
                    <TabsTrigger value="ringkasan" className="rounded-none border-b-2 border-transparent px-3 data-[state=active]:border-primary">
                        Ringkasan
                    </TabsTrigger>
                </TabsList>

                <Card className="mt-4 min-w-0 gap-0 rounded-md border-border py-0 shadow-none">
                    <CardContent className="min-w-0 px-3 py-3 sm:px-4 sm:py-4">
                        <TabsContent value="daftar" className="mt-0">
                            <StockDaftar type={type} search={search} onSearchChange={onSearchChange} onAdjust={(row) => setAdjusting(row)} />
                        </TabsContent>
                        <TabsContent value="ringkasan" className="mt-0">
                            <StockRingkasan type={type} search={search} onSearchChange={onSearchChange} />
                        </TabsContent>
                    </CardContent>
                </Card>
            </Tabs>

            {adjusting && (
                <StockAdjustPanel
                    type={type}
                    row={adjusting}
                    slot={slot}
                    onClose={() => setAdjusting(null)}
                    onRefreshResult={(fresh) => setStaleAfterSave(!fresh)}
                />
            )}
        </div>
    );
}
