import { useQuery } from "@tanstack/react-query";
import { itemCategoryQueries } from "../category/category.queries";

/** Category lookup for the list filter. It is not paged; the lookup caps `take` at 100. */
export function useItemCategories() {
  return useQuery(itemCategoryQueries.list({ take: 100 }));
}
