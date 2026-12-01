import { queryOptions } from "@tanstack/react-query";
import type { QueryItemStockCardDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { ITEM_STOCK_QUERY_ROOT } from "../stock/stock.queries";
import * as cardService from "./card.service";
import type { ItemStockCardType } from "./card.service";

// The Kartu Stok key nests under the root of the item stock screens, at the same positions as the Daftar key (account,
// type). An adjust then refreshes the open Kartu Stok with the Daftar (FD05, `use.stock.ts` → itemStockReadKeys).
export const itemStockCardQueries = {
    card: (accountScope: string, type: ItemStockCardType, itemId: string, query: QueryItemStockCardDTO) =>
        queryOptions({
            queryKey: [ITEM_STOCK_QUERY_ROOT, accountScope, type, "card", itemId, query],
            queryFn: () => cardService.card(type, itemId, query),
        }),
};
