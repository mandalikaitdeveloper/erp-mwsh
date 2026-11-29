import type { ResponseItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, formatQuantity } from "@/lib/utils";
import { formatUnitPrice } from "@/lib/utils/currency";

/** The Supplier column text: the Utama supplier and the row count, or the count alone, or a dash (ui.md). */
export function supplierLabel(links: readonly ResponseItemSupplierDTO[]): string {
  if (links.length === 0) return "—";
  const preferred = links.find((link) => link.is_preferred);
  return preferred ? `${preferred.supplier_name} (${links.length})` : `${links.length} supplier`;
}

/** One line of the hover card: price, MOQ, and lead time of a readable supplier row (BR12, ui.md). */
function linkDetail(link: ResponseItemSupplierDTO): string {
  const moq = link.min_buy === null ? "—" : formatQuantity(link.min_buy);
  const leadTime = link.lead_time === null ? "—" : `${link.lead_time} hari`;
  return `${formatUnitPrice(link.unit_price, link.currency)} · MOQ ${moq} · Lead Time ${leadTime}`;
}

/** The Supplier cell of an item. The hover card lists every readable row (ui.md, old RM list column). */
export function ItemSupplierCell({ links }: { links: readonly ResponseItemSupplierDTO[] }) {
  const label = supplierLabel(links);
  if (links.length === 0) return <span>{label}</span>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="cursor-help text-xs font-medium">{label}</span>
      </TooltipTrigger>
      <TooltipContent variant="light" side="top" className="w-72 overflow-hidden p-0">
        <div className="border-b border-border bg-muted/70 px-3 py-2">
          <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Supplier</p>
          <p className="mt-0.5 text-xs font-bold text-foreground">{`${links.length} supplier`}</p>
        </div>
        <ul className="space-y-1.5 px-3 py-2.5">
          {links.map((link) => (
            <li key={link.supplier_slug} className="flex flex-col gap-0.5">
              <span className={cn("text-xs", link.is_preferred && "font-bold text-foreground")}>
                {link.is_preferred ? `${link.supplier_name} · Utama` : link.supplier_name}
              </span>
              <span className="font-mono text-[10px] tabular-nums text-muted-foreground">{linkDetail(link)}</span>
            </li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}
