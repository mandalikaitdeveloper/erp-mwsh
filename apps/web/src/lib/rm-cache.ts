import type { QueryClient } from "@tanstack/react-query";

// The caches that list a raw material. An FG delete or restore moves its paired RM, so the
// FG hook calls only this. `invalidateRecipeBom` already refreshes `forecast-rm` and keeps
// the run status.
export const invalidateRawMaterialListQueries = (client: QueryClient): void => {
  void client.invalidateQueries({ queryKey: ["inventory.rm"], type: "all" });
  void client.invalidateQueries({ queryKey: ["inventory", "issuance", "rm"], type: "all" });
};

// Every cache that shows a raw material. A direct RM write calls this.
export const invalidateRawMaterialQueries = (client: QueryClient): void => {
  invalidateRawMaterialListQueries(client);
  void client.invalidateQueries({ queryKey: ["forecast-rm"], type: "all" });
};
