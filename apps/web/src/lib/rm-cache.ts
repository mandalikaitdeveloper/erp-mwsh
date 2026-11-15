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

// Both menus read the same item (IM20): a dual-role item changes in the FG list and the RM list.
// An FG mutation calls this. It leaves `forecast-rm` to `invalidateRecipeBom`, which keeps the run status (L113).
export const invalidateItemMasterListQueries = (client: QueryClient): void => {
  void client.invalidateQueries({ queryKey: ["inventory.fg"], type: "all" });
  invalidateRawMaterialListQueries(client);
};

// An RM mutation calls this: the lists of both menus plus the RM forecast cache.
export const invalidateItemMasterQueries = (client: QueryClient): void => {
  void client.invalidateQueries({ queryKey: ["inventory.fg"], type: "all" });
  invalidateRawMaterialQueries(client);
};
