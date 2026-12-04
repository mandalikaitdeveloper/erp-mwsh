import { usePageTitle } from "@/components/providers/page-title";
import { FgItemList } from "./fg-item-list";
import { ITEM_LIST_TITLE, type ItemListType } from "./item-labels";
import { useItemListState } from "./item-list-state";
import { RmItemList } from "./rm-item-list";

/** The Finish Goods and Raw Material list. One component set with a type parameter (BR12). */
export function ItemListPage({ type }: { type: ItemListType }) {
  usePageTitle(ITEM_LIST_TITLE[type]);
  const state = useItemListState(type);
  return type === "fg" ? <FgItemList state={state} /> : <RmItemList state={state} />;
}
