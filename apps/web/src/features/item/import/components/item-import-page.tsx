import { Link } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { validateItemListSearch } from "../../item-search";
import { ITEM_ENTITY_LABEL, type ItemListType } from "../../components/item-labels";

/** The import page shell of one item type. The import wizard is added in a later task (T24). */
export function ItemImportPage({ type }: { type: ItemListType }) {
  const title = `Import ${ITEM_ENTITY_LABEL[type]}`;
  usePageTitle(title);
  return (
    <section className="grid gap-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        <Button variant="outline" size="sm" asChild>
          <Link to={type === "fg" ? "/item/fg" : "/item/rm"} search={validateItemListSearch({})}>Kembali</Link>
        </Button>
      </header>
    </section>
  );
}
