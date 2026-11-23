import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ObjectPageHeader, ObjectPageSection, type ObjectPageSectionLink } from "@/components/layout/object-page";
import { formatPoNumberLabel } from "../po-number-label";
import { PurchaseOrderPaymentStatusBadge } from "./po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

export type PoDetailSectionLink = ObjectPageSectionLink;

type PoDetailHeaderProps = {
    po: ResponsePurchaseOrderDTO;
    listRoute: string;
    /** Page actions at the right of the title. */
    actions?: ReactNode;
    sections?: readonly PoDetailSectionLink[];
};

/** PO-specific data for the shared object page header. */
export function PoDetailHeader({ po, listRoute, actions, sections = [] }: PoDetailHeaderProps) {
    return (
        <ObjectPageHeader
            backLink={<Link to={listRoute} className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">Kembali ke Daftar</Link>}
            title={formatPoNumberLabel(po)}
            titleClassName="uppercase"
            statuses={<><PurchaseOrderStatusBadge status={po.status} /><PurchaseOrderPaymentStatusBadge status={po.payment_status} /></>}
            subtitle={<><span className="font-bold text-foreground">{po.supplier.name}</span> · {po.supplier.code} · {new Date(po.po_date).toLocaleDateString("id-ID")}</>}
            actions={actions}
            sections={sections}
            navigationLabel="Bagian PO"
        />
    );
}

export function PoDetailSection({ id, label, children }: { id: string; label: string; children: ReactNode }) {
    return <ObjectPageSection id={id} label={label}>{children}</ObjectPageSection>;
}
