import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatPoNumberLabel } from "../po-number-label";
import { PurchaseOrderPaymentStatusBadge } from "./po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

export type PoDetailSectionLink = { id: string; label: string };

type PoDetailHeaderProps = {
    po: ResponsePurchaseOrderDTO;
    listRoute: string;
    /** The page actions (one primary at most), at the right of the title. */
    actions?: ReactNode;
    sections?: readonly PoDetailSectionLink[];
};

/**
 * Object page header (DS-F03, DS-F06): the PO number as the one h1, its status beside it, the page actions at the right,
 * and the section anchors below. It sticks to the top of the scrolling content, so title, status and actions stay in view.
 */
export function PoDetailHeader({ po, listRoute, actions, sections = [] }: PoDetailHeaderProps) {
    return (
        <header className="sticky top-0 z-20 -mx-4 -mt-4 flex flex-col gap-3 border-b border-border bg-background px-4 py-3 md:-mx-6 md:-mt-6 md:px-6">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                    <Link to={listRoute} className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Kembali ke Daftar
                    </Link>
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="min-w-0 break-words text-lg font-bold uppercase text-foreground md:text-2xl">{formatPoNumberLabel(po)}</h1>
                        <PurchaseOrderStatusBadge status={po.status} />
                        <PurchaseOrderPaymentStatusBadge status={po.payment_status} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                        <span className="font-bold text-foreground">{po.supplier.name}</span> · {po.supplier.code} · {new Date(po.po_date).toLocaleDateString("id-ID")}
                    </p>
                </div>
                {actions}
            </div>
            {sections.length > 0 && (
                <nav aria-label="Bagian PO" className="-mx-1 flex gap-1 overflow-x-auto">
                    {sections.map((section) => (
                        <Button key={section.id} asChild variant="ghost" size="sm" className="shrink-0 text-xs">
                            <a href={`#${section.id}`}>{section.label}</a>
                        </Button>
                    ))}
                </nav>
            )}
        </header>
    );
}

type PoDetailSectionProps = { id: string; label: string; children: ReactNode };

/** A named section the anchors point at. An empty one takes no space. */
export function PoDetailSection({ id, label, children }: PoDetailSectionProps) {
    return <section id={id} aria-label={label} className="flex scroll-mt-40 flex-col gap-5 empty:hidden">{children}</section>;
}
