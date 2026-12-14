import { Badge } from "@/components/ui/badge";

/** Chip `FG` or `RM` next to an item name (ui.md → PO detail). */
export function PoItemTypeChip({ type }: { type: string | undefined }) {
    if (!type) return null;
    return <Badge variant="outline" className="ml-1.5 px-1.5 py-0 text-[10px] font-bold text-muted-foreground">{type}</Badge>;
}
