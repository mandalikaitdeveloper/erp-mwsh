import type { QueryClient } from "@tanstack/react-query";

export const invalidateRecipeBom = async (client: QueryClient): Promise<void> => {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["forecast.recipes"], type: "all" }),
    client.invalidateQueries({ queryKey: ["forecast.recipe.bom"], type: "all" }),
  ]);
};
