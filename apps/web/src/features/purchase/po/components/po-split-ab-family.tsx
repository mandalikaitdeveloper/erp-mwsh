import { Link } from "@tanstack/react-router";
import type { PurchaseOrderSplitFamilyDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

/**
 * The line "PO Split A/B" of the detail (BR26, AC34, AC35): every PO of the split family in the order of the wire. The open PO is
 * plain text marked "(PO ini)"; each other PO links to its detail. A PO outside a family shows nothing.
 */
export function PoSplitAbFamily({ split, currentSlug }: { split: PurchaseOrderSplitFamilyDTO | null | undefined; currentSlug: string }) {
    if (!split) return null;
    return (
        <div role="group" aria-label="PO Split A/B" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="text-[10px] font-extrabold uppercase text-muted-foreground">PO Split A/B</span>
            <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {split.family.map((member) => {
                    const label = member.po_number ?? member.slug;
                    return (
                        <li key={member.slug} className="flex items-center gap-1.5">
                            {member.slug === currentSlug
                                ? <span className="font-mono font-bold text-foreground">{`${label} (PO ini)`}</span>
                                : <Link to="/purchase/po/$slug" params={{ slug: member.slug }} className="font-mono font-bold text-primary underline-offset-2 hover:underline">{label}</Link>}
                            <PurchaseOrderStatusBadge status={member.status} />
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
