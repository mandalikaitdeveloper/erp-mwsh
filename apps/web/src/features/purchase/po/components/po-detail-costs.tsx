import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Card } from "@/components/ui/card";
import { formatCurrencyAmount } from "@/lib/utils";
import { poDetailDate } from "../po-detail-date";
import { formatDeduction } from "../po-discount";
import { PoChargeBreakdownCard } from "./po-charge-breakdown-card";

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
    return <div className="flex justify-between gap-3 py-1.5 [overflow-wrap:anywhere]">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="text-right font-medium tabular-nums">{children}</dd>
    </div>;
}

type Props = {
    po: ResponsePurchaseOrderDTO;
    canEdit: boolean;
    corrected: number[];
    children: ReactNode;
};

export function PoDetailCosts({ po, canEdit, corrected, children }: Props) {
    const terms = po.payment_terms ?? [];
    const charges = (po.charges ?? []).map((row, index) => ({ ...row, corrected: corrected.includes(index) }));
    const supplier = charges.filter((row) => row.billed_by === "SUPPLIER");
    const thirdParty = charges.filter((row) => row.billed_by === "THIRD_PARTY");
    const draft = po.status === "DRAFT";
    const money = (amount: number) => formatCurrencyAmount(amount, po.currency);
    const payable = money(po.supplier_payable_amount);
    return <>
        <Card className="gap-0 py-0 shadow-none">
            <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-2 border-b border-muted px-4 md:px-5">
                <h2 className="text-base font-semibold md:text-lg">Biaya dan Termin</h2>
                {draft && canEdit && <Link to="/purchase/po/$slug" replace params={{ slug: po.slug }} search={{ edit: "po-charges", focus: "SET_PAYMENT_TERMS" }}
                    className="flex min-h-11 items-center gap-2 text-[13px] font-semibold text-primary hover:underline">
                    <Pencil aria-hidden className="size-4" />{terms.length ? "Ubah Termin" : "Atur Termin"}
                </Link>}
            </div>
            <div className="grid gap-5 p-4 text-sm md:grid-cols-2 md:p-5">
                <div className="min-w-0">
                    <h3 className="mb-2 font-semibold">Rincian Biaya</h3>
                    <dl>
                        <Row label="Subtotal item">{money(po.subtotal_amount)}</Row>
                        {po.charges && !supplier.some((row) => row.treatment !== "INPUT_VAT" && row.treatment !== "DISCOUNT") &&
                            <Row label="Biaya tambahan">{money(0)}</Row>}
                        {supplier.map((row) => (
                            <Row key={row.slug} label={<>{row.label}{row.percent_value !== null && ` (${row.percent_value}%)`}{row.corrected && " · Dikoreksi"}</>}>
                                {row.treatment === "DISCOUNT" ? formatDeduction(row.amount, po.currency) : money(row.amount)}
                            </Row>
                        ))}
                        {po.charges && !supplier.some((row) => row.treatment === "INPUT_VAT") && <Row label="PPN">{money(0)}</Row>}
                        <div className="mt-2 flex flex-wrap justify-between gap-2 border-t pt-3 font-semibold tabular-nums">
                            <dt>Tagihan supplier</dt><dd className="[overflow-wrap:anywhere]">{payable}</dd>
                        </div>
                        {thirdParty.map((row) => (
                            <Row key={row.slug} label={`${row.label} · Pihak ketiga${row.corrected ? " · Dikoreksi" : ""}`}>{money(row.amount)}</Row>
                        ))}
                    </dl>
                    <PoChargeBreakdownCard po={po} />
                </div>
                <div className="min-w-0 border-t pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-5">
                    <h3 className="mb-2 font-semibold">Pembayaran dan Pengiriman</h3>
                    <dl>
                        <Row label={<><span>Perkiraan Pengiriman</span> PO</>}>{po.expected_delivery_date ? poDetailDate(po.expected_delivery_date) : <span className="text-warning">Belum diisi</span>}</Row>
                        <Row label="Termin pembayaran">{terms.length ? `${terms.length} termin` : <span className="text-warning">Belum diatur</span>}</Row>
                        {terms.length === 1 && <Row label="Jatuh tempo">{poDetailDate(terms[0]!.due_date)}</Row>}
                        {terms.length > 0 && po.payment_summary && <Row label="Sisa pembayaran">{money(po.payment_summary.remaining_amount)}</Row>}
                    </dl>
                    {!terms.length && draft && <p className="mt-3 rounded-md bg-background px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
                        Total termin harus sama dengan tagihan supplier sebesar <strong>{payable}</strong>.
                    </p>}
                </div>
            </div>
        </Card>
        {(!draft || terms.length > 0 || !!po.payments?.length) && children}
    </>;
}
