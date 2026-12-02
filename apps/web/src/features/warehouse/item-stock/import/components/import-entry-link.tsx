import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

type ItemStockType = "fg" | "rm";

/**
 * The entry of the import wizard: the item "Import Saldo Awal" in the group "Kelola Data" of the menu "Lainnya"
 * (ui.md → Table toolbar, AC85). The caller shows it only for the write key of the type.
 */
export function ImportEntryLink({ type }: { type: ItemStockType }) {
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
