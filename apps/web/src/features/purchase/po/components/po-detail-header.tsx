import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ObjectPageBackLink, ObjectPageHeader, ObjectPageSection, type ObjectPageSectionLink } from "@/components/layout/object-page";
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
            backLink={<Link to={listRoute}><ObjectPageBackLink>Kembali ke Daftar</ObjectPageBackLink></Link>}
            title={formatPoNumberLabel(po)}
            titleClassName="uppercase"
            statuses={<><PurchaseOrderStatusBadge status={po.status} /><PurchaseOrderPaymentStatusBadge status={po.payment_status} /></>}
            subtitle={<>
                <span className="font-bold text-foreground">{po.supplier.name}</span> · {po.supplier.code} · {new Date(po.po_date).toLocaleDateString("id-ID")}
                {/* BR11: the numbers this PO had before, oldest first. */}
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
