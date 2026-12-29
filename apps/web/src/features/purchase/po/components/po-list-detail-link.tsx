import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatPoListNumberLabel } from "../po-number-label";

export function PurchaseOrderListDetailLink({ po }: { po: ResponsePurchaseOrderDTO }) {
    const label = po.po_number ?? `${formatPoListNumberLabel(po)} ${po.supplier.name}`;
    return (
        <Link
            to="/purchase/po/$slug"
            params={{ slug: po.slug }}
            aria-label={`Lihat detail ${label}`}
            className="mx-auto flex size-11 shrink-0 items-center justify-center rounded text-info hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring lg:size-9"
        >
            <ChevronRight aria-hidden className="size-4" />
        </Link>
    );
}
