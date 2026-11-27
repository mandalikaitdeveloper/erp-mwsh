import { useCallback } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { ItemImportSearch } from "./import-search";
import type { ItemImportRoute } from "./import.service";

/** The route id of each import page. The search is validated by the route (`validateSearch`). */
const ITEM_IMPORT_ROUTE_ID = {
  fg: "/(application)/item/fg/import/",
  rm: "/(application)/item/rm/import/",
} as const;

/** The import id in the import page URL. A reload loads the preview of this id. */
export function useItemImportSearch(type: ItemImportRoute) {
  const search = useSearch({ from: ITEM_IMPORT_ROUTE_ID[type] });
  // One navigate per route: the router types `from` per literal path, not per union.
  const navigateFg = useNavigate({ from: "/item/fg/import/" });
  const navigateRm = useNavigate({ from: "/item/rm/import/" });
  const navigate = type === "fg" ? navigateFg : navigateRm;

  const setImportId = useCallback((importId: string | undefined) => {
    void navigate({
      search: (prev: ItemImportSearch) => ({ ...prev, import_id: importId }),
      replace: true,
    });
  }, [navigate]);

  return { importId: search.import_id ?? "", setImportId };
}
