import { useQuery } from "@tanstack/react-query";
import { itemCategoryQueries } from "./category.queries";

/** Category lookup for the list filter and the item form. It is not paged; the lookup caps `take` at 100. */
export function useItemCategories(search?: string) {
  return useQuery(itemCategoryQueries.list({ take: 100, search: search || undefined }));
}
