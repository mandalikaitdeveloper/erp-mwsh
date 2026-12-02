import { useCallback } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { ItemStockImportSearch } from "./import-search";

type ItemStockType = "fg" | "rm";

/** The route id of each import page. The search is validated by the route (`validateSearch`). */
const ITEM_STOCK_IMPORT_ROUTE_ID = {
  fg: "/(application)/warehouse/item-stock/fg/import",
  rm: "/(application)/warehouse/item-stock/rm/import",
} as const;

/** The import id in the import page URL. A reload loads the preview of this id (AC76). */
export function useItemStockImportSearch(type: ItemStockType) {
  const search = useSearch({ from: ITEM_STOCK_IMPORT_ROUTE_ID[type] });
  // One navigate per route: the router types `from` per literal path, not per union.
  const navigateFg = useNavigate({ from: "/warehouse/item-stock/fg/import" });
  const navigateRm = useNavigate({ from: "/warehouse/item-stock/rm/import" });
  const navigate = type === "fg" ? navigateFg : navigateRm;

  // A new file clears the old id first, so a refused file leaves no stale preview in the URL.
  const setImportId = useCallback(
    (importId: string | undefined) => {
      void navigate({
        search: (prev: ItemStockImportSearch) => ({ ...prev, import_id: importId }),
        replace: true,
      });
    },
    [navigate],
  );

  return { importId: search.import_id ?? "", setImportId };
}
