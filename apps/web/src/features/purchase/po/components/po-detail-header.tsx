import type { ReactNode } from "react";
import { SquarePen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ObjectPageBackLink, ObjectPageHeader, ObjectPageSection, type ObjectPageSectionLink } from "@/components/layout/object-page";
import { formatPoNumberLabel } from "../po-number-label";
import { PurchaseOrderPaymentStatusBadge } from "./po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import { PoPriorityBadge } from "./po-priority-badge";
import { PoSourceBadge } from "./po-source-badge";

export type PoDetailSectionLink = ObjectPageSectionLink;

type PoDetailHeaderProps = {
    po: ResponsePurchaseOrderDTO;
    listRoute: string;
    /** Page actions at the right of the title. */
    actions?: ReactNode;
    sections?: readonly PoDetailSectionLink[];
    onEditNumber?: () => void;
};

const MONTH_NAMES = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"] as const;
const PERIOD_AT_END = new RegExp(`(${MONTH_NAMES.join("|")}) (\\d{4})$`);

/**
 * Every Recommendation period of the lines, each once, oldest first: "Desember 2026, Januari 2027" (BR23, AC34).
 * The period is the month and year at the end of a source unit label ("FP_LOCAL Desember 2026"). Null when no line has one.
 */
function periodsText(lines: ResponsePurchaseOrderDTO["recommendation_lines"]): string | null {
    const periods = new Map<number, string>();
    for (const source of Object.values(lines ?? {})) {
        for (const unit of source.source_units) {
            const found = PERIOD_AT_END.exec(unit.label);
            const month = found?.[1];
            const year = found?.[2];
            if (month === undefined || year === undefined) continue;
            periods.set(Number(year) * 12 + MONTH_NAMES.findIndex((name) => name === month), `${month} ${year}`);
        }
    }
    return periods.size === 0 ? null : [...periods.entries()].sort((left, right) => left[0] - right[0]).map(([, text]) => text).join(", ");
}

/** PO-specific data for the shared object page header. */
export function PoDetailHeader({ po, listRoute, actions, sections = [], onEditNumber }: PoDetailHeaderProps) {
    const periods = periodsText(po.recommendation_lines);
    return (
        <ObjectPageHeader
            backLink={<Link to={listRoute}><ObjectPageBackLink>Kembali ke Daftar</ObjectPageBackLink></Link>}
            title={formatPoNumberLabel(po)}
            titleClassName="uppercase"
            statuses={<>{onEditNumber && <Tooltip><TooltipTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label="Ubah tanggal dan nomor PO" onClick={onEditNumber}><SquarePen aria-hidden="true" /></Button></TooltipTrigger><TooltipContent>Ubah tanggal dan nomor PO</TooltipContent></Tooltip>}<PurchaseOrderStatusBadge status={po.status} /><PoSourceBadge source={po.source} /><PoPriorityBadge summary={po.priority_summary} /><PurchaseOrderPaymentStatusBadge status={po.payment_status} /></>}
            subtitle={<>
                <span className="font-bold text-foreground">{po.supplier.name}</span> · {po.supplier.code} · {new Date(po.po_date).toLocaleDateString("id-ID")}
                {/* BR11: the numbers this PO had before, oldest first. */}
                {periods !== null && <span className="block text-xs text-muted-foreground">{`Periode: ${periods}`}</span>}
                {(po.retired_po_numbers ?? []).length > 0 && <span className="block text-xs text-muted-foreground">{`Nomor lama: ${(po.retired_po_numbers ?? []).join(", ")}`}</span>}
            </>}
            actions={actions}
            sections={sections}
            navigationLabel="Bagian PO"
        />
    );
}

export function PoDetailSection({ id, label, children }: { id: string; label: string; children: ReactNode }) {
    return <ObjectPageSection id={id} label={label}>{children}</ObjectPageSection>;
}
