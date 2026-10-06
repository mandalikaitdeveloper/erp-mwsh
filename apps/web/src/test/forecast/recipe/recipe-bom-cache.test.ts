import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { invalidateRecipeBom } from "@/lib/recipe-bom-cache";
describe("BOM invalidation", () => {
  it("invalidates list and material periods, preserving unrelated queries", async () => {
    const client = new QueryClient();
    const keys = [["forecast.recipes", { horizon: 1 }], ["forecast.recipe.bom", "material", "rm-a", { horizon: 4 }], ["inventory.rm"]];
    keys.forEach(key => client.setQueryData(key, {}));
    await invalidateRecipeBom(client);
    expect(keys.map(key => client.getQueryState(key)?.isInvalidated)).toEqual([true, true, false]);
  });
});
