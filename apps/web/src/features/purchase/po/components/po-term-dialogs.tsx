// Term-level dialogs for the PO detail: pay, add document, unpay. Kept out of po-detail to hold its size.
import { PayTermDialog } from "./term-documents/pay-term-dialog";
import { TermDocumentUploadDialog } from "./term-documents/term-document-upload-dialog";
import { UnpayTermDialog } from "./actions/unpay-term-dialog";
import { poPermission } from "../po-permissions";
import type { PurchaseOrderPaymentTermResponseDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

export function PoTermDialogs({ po, payTarget, onPayTargetChange, documentTarget, onDocumentTargetChange, unpayTarget, onUnpayTargetChange }: {
  po: ResponsePurchaseOrderDTO;
  payTarget: PurchaseOrderPaymentTermResponseDTO | null;
  onPayTargetChange: (term: PurchaseOrderPaymentTermResponseDTO | null) => void;
  documentTarget: PurchaseOrderPaymentTermResponseDTO | null;
  onDocumentTargetChange: (term: PurchaseOrderPaymentTermResponseDTO | null) => void;
  unpayTarget: PurchaseOrderPaymentTermResponseDTO | null;
  onUnpayTargetChange: (term: PurchaseOrderPaymentTermResponseDTO | null) => void;
}) {
  const terms = po.payment_terms ?? [];
  const termIndex = (term: PurchaseOrderPaymentTermResponseDTO) => terms.findIndex((row) => row.slug === term.slug);
  return <>
    {payTarget && <PayTermDialog open onOpenChange={(open) => { if (!open) onPayTargetChange(null); }} poSlug={po.slug} version={po.version} term={payTarget} index={termIndex(payTarget)} currency={po.currency} documentPermission={poPermission(po.category, "document")} />}
    {documentTarget && <TermDocumentUploadDialog open onOpenChange={(open) => { if (!open) onDocumentTargetChange(null); }} poSlug={po.slug} term={documentTarget} index={termIndex(documentTarget)} />}
    {unpayTarget && <UnpayTermDialog open onOpenChange={(open) => { if (!open) onUnpayTargetChange(null); }} slug={po.slug} version={po.version} term={unpayTarget} currency={po.currency} />}
  </>;
}
