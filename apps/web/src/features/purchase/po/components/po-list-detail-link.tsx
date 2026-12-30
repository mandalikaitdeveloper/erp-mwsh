import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatPoNumberLabel } from "../po-number-label";

type DetailTarget = Pick<ResponsePurchaseOrderDTO, "slug" | "po_number"> & {
    supplier: Pick<ResponsePurchaseOrderDTO["supplier"], "name">;
};

export function PurchaseOrderListDetailLink({ po }: { po: DetailTarget }) {
    const label = formatPoNumberLabel(po);
    return (
        <Link
            to="/purchase/po/$slug"
            params={{ slug: po.slug }}
            aria-label={po.po_number ? `Lihat detail ${label}` : `Lihat detail ${label} ${po.supplier.name}`}
            className="mx-auto flex size-11 shrink-0 items-center justify-center rounded text-info hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring lg:size-9"
        >
            <ChevronRight aria-hidden className="size-4" />
        </Link>
    );
}
