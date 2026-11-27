import { useNavigate } from "@tanstack/react-router";
import type { ItemListType } from "./components/item-labels";
import { validateItemListSearch } from "./item-search";

/** Opens the list of one item type, filtered by the SKU. It is the check of an uncertain save (DS-M07). */
export function useCheckItemData(type: ItemListType) {
  const navigate = useNavigate();
  return (sku: string) => {
    void navigate({
      to: type === "fg" ? "/item/fg" : "/item/rm",
      search: validateItemListSearch({ search: sku }),
    });
  };
}
