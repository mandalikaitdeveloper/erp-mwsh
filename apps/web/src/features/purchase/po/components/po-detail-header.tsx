import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatPoNumberLabel } from "../po-number-label";
import { PurchaseOrderPaymentStatusBadge } from "./po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

const HEADER_HEIGHT_VAR = "--po-detail-header-h";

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
    const ref = useRef<HTMLElement>(null);
    // The anchors clear the whole header, whatever height it wraps to: publish that height to the page root (the sections read it).
    useLayoutEffect(() => {
        const header = ref.current;
        const root = header?.parentElement;
        if (!header || !root) return;
        const publish = () => root.style.setProperty(HEADER_HEIGHT_VAR, `${header.offsetHeight}px`);
        publish();
        if (typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(publish);
        observer.observe(header);
        return () => observer.disconnect();
    }, []);
    return (
        // The shell's main pads its scroll area by p-4 / md:p-6, and a sticky inset is measured inside that padding: the negative
        // top inset cancels it, so the header sticks to the top edge of main instead of floating below it with content above.
        <header ref={ref} className="sticky -top-4 z-20 -mx-4 -mt-4 flex flex-col gap-3 border-b border-border bg-background px-4 py-3 md:-top-6 md:-mx-6 md:-mt-6 md:px-6">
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
    return (
        <section
            id={id}
            aria-label={label}
            className="flex flex-col gap-5 empty:hidden"
            style={{ scrollMarginTop: `calc(var(${HEADER_HEIGHT_VAR}, 10rem) + 1rem)` }}
        >
            {children}
        </section>
    );
}
