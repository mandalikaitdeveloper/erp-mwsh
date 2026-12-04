import { useCallback } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import type { QueryItemStockCardDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { useItemStockReader } from "../stock/use.stock";
import { itemStockCardQueries } from "./card.queries";
import type { ItemStockCardType } from "./card.service";
import { applyCardSearchPatch, isItemStockCardItemId, type ItemStockCardSearch } from "./card-state";

// READ — Kartu Stok. The query stays idle without the read key of the type (UX only; the API is the authority, FS01)
// and for an item id that is not a GUID (the API would answer 422 on every read, F1).
export function useItemStockCard(type: ItemStockCardType, itemId: string, query: QueryItemStockCardDTO) {
    const { scope, allowed } = useItemStockReader(type);
    const options = itemStockCardQueries.card(scope, type, itemId, query);
    return useQuery({ ...options, queryFn: allowed && isItemStockCardItemId(itemId) ? options.queryFn : skipToken });
}

// The filters, the range, and the pager are URL state (FD04). A filter change resets the page to 1; a patch that names
// the page keeps it. The route passes `navigate`, which writes the next search into the URL.
export function useItemStockCardTableState(
    search: ItemStockCardSearch,
    navigate: (next: ItemStockCardSearch) => void,
) {
    const patch = useCallback((next: Partial<ItemStockCardSearch>) => navigate(applyCardSearchPatch(search, next)), [search, navigate]);
    return { patch };
}
