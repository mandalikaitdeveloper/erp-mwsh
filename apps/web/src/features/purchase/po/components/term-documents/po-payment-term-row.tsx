// term-documents/po-payment-term-row.tsx
import { ChevronDown, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Can } from "@/components/auth/can";
import { formatCurrencyAmount } from "@/lib/utils";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import type { POPaymentTermsCardProps } from "../po-payment-terms-card";
import { TermDocumentList } from "./term-document-list";

type RowProps = Omit<POPaymentTermsCardProps, "terms" | "correctedIndexes"> & { term: PurchaseOrderPaymentTermResponseDTO; index: number; corrected: boolean };

export function POPaymentTermRow({ poSlug, term, index, corrected, currency, paymentActionsEnabled, documentActionsEnabled, paymentPermission, documentPermission, onPay, onUnpay, onAddDocument, isPaying, isUnpaying }: RowProps) {
    const documents = term.documents ?? [];
    return <div className="flex flex-col gap-2 rounded-md border border-border px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
                <p className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">
                    Termin {index + 1} — {term.percent_of_total}%
                    {corrected && <span className="ml-2 rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">Dikoreksi</span>}
                </p>
                <p className="text-xs font-bold">Jatuh tempo {new Date(term.due_date).toLocaleDateString("id-ID")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-black tabular-nums">{formatCurrencyAmount(term.amount, currency)}</span>
                {term.status === "PAID"
                    ? <><span className="text-[10px] font-black text-success">Lunas</span>
                        {paymentActionsEnabled && <Can perm={paymentPermission}><Button size="sm" variant="outline" disabled={isUnpaying} onClick={() => onUnpay(term)}>Batalkan Pembayaran</Button></Can>}</>
                    : paymentActionsEnabled ? <Can perm={paymentPermission}><Button size="sm" disabled={isPaying} onClick={() => onPay(term)}>Bayar</Button></Can> : null}
            </div>
        </div>
        <Collapsible defaultOpen={documents.length > 0}>
            <div className="flex items-center justify-between gap-2">
                <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs">
                        <Paperclip className="mr-1.5 size-3.5" aria-hidden />Dokumen ({documents.length})<ChevronDown className="ml-1 size-3.5" aria-hidden />
                    </Button>
                </CollapsibleTrigger>
                {documentActionsEnabled && <Can perm={documentPermission}>
                    <Button type="button" size="sm" variant="outline" onClick={() => onAddDocument(term)}>Tambah dokumen</Button>
                </Can>}
            </div>
            <CollapsibleContent>
                <TermDocumentList poSlug={poSlug} termSlug={term.slug} documents={documents} canDelete={documentActionsEnabled} documentPermission={documentPermission} />
            </CollapsibleContent>
        </Collapsible>
    </div>;
}
