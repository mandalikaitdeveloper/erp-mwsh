import { usePageTitle } from "@/components/providers/page-title";

export type ItemListType = "fg" | "rm";

const ITEM_LIST_TITLE: Record<ItemListType, string> = {
    fg: "Finish Goods",
    rm: "Raw Material",
};

/** Minimal page shell. The list itself is built in T16. */
export function ItemListPage({ type }: { type: ItemListType }) {
    const title = ITEM_LIST_TITLE[type];
    usePageTitle(title);
    return <h1 className="text-xl font-semibold">{title}</h1>;
}
