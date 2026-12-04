import { useCallback } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { IssuanceImportSearch } from "./import-search";
import type { ItemIssuanceType } from "../issuance.service";

/** The route id of each import page. The search is validated by the route (`validateSearch`). */
const IMPORT_ROUTE_ID = {
  fg: "/(application)/item/issuance/fg/import",
  rm: "/(application)/item/issuance/rm/import",
} as const;

/** The import id in the import page URL. A reload loads the preview of this id. */
export function useIssuanceImportSearch(type: ItemIssuanceType) {
  const search = useSearch({ from: IMPORT_ROUTE_ID[type] });
  // One navigate per route: the router types `from` per literal path, not per union.
  const navigateFg = useNavigate({ from: "/item/issuance/fg/import" });
  const navigateRm = useNavigate({ from: "/item/issuance/rm/import" });
  const navigate = type === "fg" ? navigateFg : navigateRm;

  const setImportId = useCallback((importId: string | undefined) => {
    void navigate({
      search: (prev: IssuanceImportSearch) => ({ ...prev, import_id: importId }),
      replace: true,
    });
  }, [navigate]);

  return { importId: search.import_id ?? "", setImportId };
}
