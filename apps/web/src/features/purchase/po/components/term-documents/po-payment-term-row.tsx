// term-documents/po-payment-term-row.tsx
import { ChevronDown, Paperclip } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Can } from "@/components/auth/can";
import { formatCurrencyAmount } from "@/lib/utils";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { PermissionKey } from "@/shared/permissions";
import { TermDocumentList } from "./term-document-list";

type RowProps = {
    poSlug: string; term: PurchaseOrderPaymentTermResponseDTO; index: number; corrected: boolean; currency: SupplierCurrencyDTO;
    documentActionsEnabled: boolean; documentPermission: PermissionKey; onAddDocument: (term: PurchaseOrderPaymentTermResponseDTO) => void;
};

// Label by amounts (BR9): `PAID` is closed, `UNPAID` with a paid amount is paid in part.
const termStatusLabel = (term: PurchaseOrderPaymentTermResponseDTO): "Lunas" | "Dibayar Sebagian" | "Belum Dibayar" =>
    term.status === "PAID" ? "Lunas" : (term.paid_amount ?? 0) > 0 ? "Dibayar Sebagian" : "Belum Dibayar";

export function POPaymentTermRow({ poSlug, term, index, corrected, currency, documentActionsEnabled, documentPermission, onAddDocument }: RowProps) {
    const documents = term.documents ?? [];
    const label = termStatusLabel(term);
    // A term that a payment created has no plan (planned_amount 0), so it is never "adjusted".
    const adjusted = term.created_by_payment_slug == null && term.planned_amount !== undefined && term.planned_amount !== term.amount;
    return <div className="flex flex-col gap-2 rounded-md border border-border px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
                <p className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">
                    Termin {index + 1} — {new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(Number(term.percent_of_total))}%
                    {corrected && <span className="ml-2 rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">Dikoreksi</span>}
                </p>
                {term.created_by_payment_slug != null && <p className="text-[11px] text-muted-foreground">Termin tambahan dari sisa pembayaran</p>}
                <p className="text-xs font-bold">Jatuh tempo {new Date(term.due_date).toLocaleDateString("id-ID")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-black tabular-nums">{formatCurrencyAmount(term.amount, currency)}</span>
                {adjusted && <span className="text-[11px] tabular-nums text-muted-foreground">Rencana {formatCurrencyAmount(term.planned_amount ?? 0, currency)}</span>}
                {adjusted && <Badge variant="outline" className="border-warning/25 bg-warning/10 text-[9px] font-black uppercase text-warning">Disesuaikan</Badge>}
                <span className={label === "Lunas" ? "text-[10px] font-black text-success" : label === "Dibayar Sebagian" ? "text-[10px] font-black text-info" : "text-[10px] font-black text-muted-foreground"}>{label}</span>
                {label === "Dibayar Sebagian" && <span className="text-[11px] tabular-nums text-muted-foreground">Dibayar {formatCurrencyAmount(term.paid_amount ?? 0, currency)}</span>}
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
