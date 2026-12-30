import type { ReactNode } from "react";
import { ArrowLeft, SquarePen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ObjectPageBackLink, ObjectPageHeader, ObjectPageSection, type ObjectPageSectionLink } from "@/components/layout/object-page";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { formatPoNumberLabel } from "../po-number-label";
import { PurchaseOrderPaymentStatusBadge } from "./po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import { PoPriorityBadge } from "./po-priority-badge";
import { PoSourceBadge } from "./po-source-badge";
import { formatCurrencyAmount } from "@/lib/utils";
import { PurchaseOrderDetailSummary } from "./po-detail-summary";
import { PoDetailNavigation } from "./po-detail-navigation";

export type PoDetailSectionLink = ObjectPageSectionLink;

type PoDetailHeaderProps = {
    po: ResponsePurchaseOrderDTO;
    listRoute: string;
    /** Page actions at the right of the title. */
    actions?: ReactNode | ((section?: string) => ReactNode);
    sections?: readonly PoDetailSectionLink[];
    onEditNumber?: () => void;
};

/**
 * Every period of the line allocations, each once, oldest first: "Desember 2026, Januari 2027" (BR23, AC34).
 * The period comes from the structured month and year of each allocation, never from a label. Null when no line has one.
 */
function periodsText(items: ResponsePurchaseOrderDTO["items"]): string | null {
    const periods = new Map<number, { month: number; year: number }>();
    for (const item of items ?? []) {
        for (const { month, year } of item.allocations) periods.set(year * 12 + month, { month, year });
    }
    if (periods.size === 0) return null;
    return [...periods.entries()].sort((left, right) => left[0] - right[0]).map(([, { month, year }]) => formatSignOffPeriod(month, year)).join(", ");
}

/** PO-specific data for the shared object page header. */
export function PoDetailHeader({ po, listRoute, actions, sections = [], onEditNumber }: PoDetailHeaderProps) {
    const periods = periodsText(po.items);
    const number = formatPoNumberLabel(po);
    const history = <>
        {periods !== null && <span className="block text-xs text-muted-foreground">{`Periode: ${periods}`}</span>}
        {(po.retired_po_numbers ?? []).length > 0 && <span className="block text-xs text-muted-foreground">{`Nomor lama: ${(po.retired_po_numbers ?? []).join(", ")}`}</span>}
    </>;
    const revision = (po.revision_no ?? 0) >= 1 && <span className="ml-2 text-base font-semibold normal-case text-muted-foreground">{`Rev ${po.revision_no}`}</span>;
    if (sections.length) return (
        <PoDetailNavigation key={po.slug} sections={sections} actions={actions} total={formatCurrencyAmount(po.total_amount, po.currency)}
            identity={<>
                <Link to={listRoute} className="inline-flex min-h-8 w-6 items-center text-primary">
                    <ArrowLeft className="h-3.5 w-3.5 md:size-5" aria-hidden="true" />
                    <span className="sr-only">Kembali ke Daftar</span>
                </Link>
                <h1 className="min-w-0 text-base font-semibold tracking-tight uppercase [overflow-wrap:anywhere] md:text-xl xl:text-2xl xl:group-data-[compact=true]/detail:text-lg">
                    {po.po_number ?? <><span className="sr-only">Draft </span>{po.slug}</>}{revision}
                </h1>
                {onEditNumber && <Tooltip><TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label="Ubah tanggal dan nomor PO" onClick={onEditNumber}><SquarePen aria-hidden /></Button>
                </TooltipTrigger><TooltipContent>Ubah tanggal dan nomor PO</TooltipContent></Tooltip>}
                <span className="[&>span]:gap-1.5 [&>span]:border-transparent [&>span]:text-xs [&>span]:font-medium [&>span]:tracking-normal [&>span]:normal-case [&>span]:before:size-1.5 [&>span]:before:rounded-full [&>span]:before:bg-current">
                    <PurchaseOrderStatusBadge status={po.status} />
                </span>
            </>}
            facts={(more) => <>
                <PurchaseOrderDetailSummary po={po} more={more} />
                <div className="space-y-1 pb-3 [overflow-wrap:anywhere] empty:hidden">{history}</div>
            </>}
        />
    );
    return (
        <ObjectPageHeader
            backLink={<Link to={listRoute}><ObjectPageBackLink>Kembali ke Daftar</ObjectPageBackLink></Link>}
            title={<>{number}{revision}</>}
            titleClassName="uppercase"
            statuses={<><PurchaseOrderStatusBadge status={po.status} /><PoSourceBadge source={po.source} /><PoPriorityBadge summary={po.priority_summary} /><PurchaseOrderPaymentStatusBadge status={po.payment_status} /></>}
            subtitle={<>
                <span className="font-bold text-foreground">{po.supplier.name}</span> · {po.supplier.code} · {new Date(po.po_date).toLocaleDateString("id-ID")}
                {history}
            </>}
            actions={typeof actions === "function" ? actions() : actions}
            sections={sections}
            navigationLabel="Bagian PO"
        />
    );
}

export function PoDetailSection({ id, label, children }: { id: string; label: string; children: ReactNode }) {
    return <ObjectPageSection id={id} label={label}>{children}</ObjectPageSection>;
}
