import type { QueryClient } from "@tanstack/react-query";
import { FORECAST_RM_KEY } from "@/features/forecast/rm/rm.queries";
import { RM_ISSUANCE_QUERY_ROOT } from "@/features/inventory/issuance/rm/issuance.queries";
import { INVENTORY_RM_KEY } from "./rm.queries";

// The caches that list a raw material. An FG delete or restore moves its paired RM, so the
// FG hook calls only this. `invalidateRecipeBom` already refreshes `forecast-rm` and keeps
// the run status.
export const invalidateRawMaterialListQueries = (client: QueryClient): void => {
  void client.invalidateQueries({ queryKey: [INVENTORY_RM_KEY], type: "all" });
  void client.invalidateQueries({ queryKey: RM_ISSUANCE_QUERY_ROOT, type: "all" });
};

// Every cache that shows a raw material. A direct RM write calls this.
export const invalidateRawMaterialQueries = (client: QueryClient): void => {
  invalidateRawMaterialListQueries(client);
  void client.invalidateQueries({ queryKey: [FORECAST_RM_KEY], type: "all" });
};
