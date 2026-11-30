import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import type { ItemStockType } from "../stock.service";
import { StockDaftar } from "./stock-daftar";
import { StockRingkasan } from "./stock-ringkasan";
import { ITEM_STOCK_TABS, stockTitleOf, type ItemStockSearch } from "./stock-state";

export interface StockListScreenProps {
    type: ItemStockType;
    /** The URL state of the screen: the route validates it. */
    search: ItemStockSearch;
    /** Writes a patch of the URL state. An undefined value removes its key. */
    onSearchChange: (patch: Partial<ItemStockSearch>) => void;
    /** Opens the Adjust panel of a row (S7a, the panel belongs to the next task). Undefined hides the action. */
    onAdjust?: (row: ResponseItemStockItemDTO) => void;
}

/** The item stock screen of one type: the title and the two tabs, Daftar and Ringkasan, kept in the URL (`tab`). */
export function StockListScreen({ type, search, onSearchChange, onAdjust }: StockListScreenProps) {
    const changeTab = (value: string) => {
        const tab = ITEM_STOCK_TABS.find((item) => item === value);
        if (tab) onSearchChange({ tab });
    };

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">{stockTitleOf(type)}</h1>
            </header>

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
                            <StockDaftar type={type} search={search} onSearchChange={onSearchChange} onAdjust={onAdjust} />
                        </TabsContent>
                        <TabsContent value="ringkasan" className="mt-0">
                            <StockRingkasan type={type} search={search} onSearchChange={onSearchChange} />
                        </TabsContent>
                    </CardContent>
                </Card>
            </Tabs>
        </div>
    );
}
