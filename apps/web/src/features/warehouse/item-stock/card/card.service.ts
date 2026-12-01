import { apiFetch } from "@/lib/api";
import {
    ResponseItemStockCardSchema,
    type QueryItemStockCardDTO,
    type ResponseItemStockCardDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";

// URL segment of the item type: `/api/app/warehouse/item-stock/{fg|rm}/:itemId/card` (item-stock-live api.md).
// The type is the same one as in `stock/stock.service.ts`; a type here avoids a cross-feature service import (FA03).
export type ItemStockCardType = "fg" | "rm";

// Kartu Stok of one item at one Warehouse and one condition (BR16, BR17). Without `location_slug` the server picks
// the default Warehouse and answers with it. The read parses the answer with the shared schema: `created_at` is a Date.
export const card = async (type: ItemStockCardType, itemId: string, query: QueryItemStockCardDTO): Promise<ResponseItemStockCardDTO> =>
    ResponseItemStockCardSchema.parse(await apiFetch<unknown>(`/warehouse/item-stock/${type}/${encodeURIComponent(itemId)}/card`, {
        searchParams: query,
    }));
