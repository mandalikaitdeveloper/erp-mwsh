import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import type { ItemStockType } from "../stock.service";

interface Props {
  type: ItemStockType;
}

/**
 * The entry of the import wizard: the item "Import Saldo Awal" in the group "Kelola Data" of the menu "Lainnya"
 * (ui.md → Table toolbar, AC85). The caller shows it only for the write key of the type.
 * It lives in stock/ so that stock/ never imports import/ (the import page imports stock/, not the reverse).
 */
export function ImportEntryLink({ type }: Props) {
  return (
    <Button variant="ghost" size="sm" className="justify-start" asChild>
      {type === "fg" ? (
        <Link to="/warehouse/item-stock/fg/import">Import Saldo Awal</Link>
      ) : (
        <Link to="/warehouse/item-stock/rm/import">Import Saldo Awal</Link>
      )}
    </Button>
  );
}
