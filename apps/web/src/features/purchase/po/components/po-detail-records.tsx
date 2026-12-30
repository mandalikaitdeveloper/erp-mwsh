import { PurchaseOrderTimeline } from "./po-timeline";
import { PoHistorySection } from "./po-history-section";
import { PoSplitAbFamily } from "./po-split-ab-family";
import { SignedDocumentCard } from "../signed-document/components/signed-document-card";
import { ApprovalProgressSection } from "../signed-document/components/approval-progress-section";
import { lineItemName, lineSku } from "../po-item-display";
import { PurchaseOrderApprovalHistory } from "./po-approval-history";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { PoDetailSection } from "./po-detail-header";

type Props = { po: ResponsePurchaseOrderDTO };

export function PoDetailDocuments({ po }: Props) {
  return (
    <>
      {/* BR4, AC12: the active signed PO document; the line "PO Split A/B" names the other POs of a split family (BR26). */}
      <PoDetailSection id="po-signed-document" label="Dokumen PO TTD CSCO">
        <SignedDocumentCard poSlug={po.slug} document={po.signed_document} />
        <PoSplitAbFamily split={po.split} currentSlug={po.slug} />
      </PoDetailSection>

      <PoDetailSection id="po-approval-progress" label="Progres Persetujuan">
        <ApprovalProgressSection slug={po.slug} />
      </PoDetailSection>

      <PoDetailSection id="po-approval" label="Persetujuan">
        <PurchaseOrderApprovalHistory po={po} />
      </PoDetailSection>
    </>
  );
}

export function PoDetailHistory({ po }: Props) {
  const context = { version: po.version, identity: [po.po_number ?? po.slug.toUpperCase(), po.supplier.name].join(" · ") };
  return (
    <PoDetailSection id="po-history" label="Riwayat">
      {po.status === "DRAFT" || po.status === "PENDING_APPROVAL"
        ? <PoHistorySection key={po.slug} {...context} slug={po.slug} currency={po.currency}
            lineLabels={Object.fromEntries((po.items ?? []).map((line) => [line.slug, `${lineSku(line)} · ${lineItemName(line)}`]))} />
        : <PurchaseOrderTimeline key={po.slug} {...context} timeline={po.timeline} legacySkipped={po.timeline_legacy_skipped}
            currency={po.currency} publishedWithoutApproval={po.published_without_approval ?? false} />}
    </PoDetailSection>
  );
}

/** Mount the read-only records only when the buyer asks to see them. */
export function PoDraftRecords({ po }: Props) {
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" className="h-auto min-h-11 whitespace-normal px-1 text-primary">
          Dokumen, Persetujuan, dan Riwayat <ChevronDown aria-hidden />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-4">
        <PoDetailDocuments po={po} />
        <PoDetailHistory po={po} />
      </CollapsibleContent>
    </Collapsible>
  );
}
