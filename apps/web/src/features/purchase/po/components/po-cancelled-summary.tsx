import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { printFailureMessage } from "@/lib/utils/print-host";
import { formatPoNumberLabel } from "../po-number-label";
import { purchaseOrderLifecycleRoute } from "../po-permissions";
import { PoDetailHeader } from "./po-detail-header";
import { PoSupplierChangesSection } from "./po-supplier-changes-section";
import { PurchaseOrderCancelledSources } from "./po-cancelled-sources";
import { PoTrackingLink } from "./po-tracking-link";
import { printPurchaseOrder } from "./po-print";

/** Starts the PO print in the click task; a print that cannot start shows its message inline (AC47). */
export function printDocument(po: ResponsePurchaseOrderDTO, setPrintError: (message: string | null) => void): void {
  setPrintError(null);
  printPurchaseOrder(po).catch((error: unknown) => setPrintError(printFailureMessage(error)));
}

/** The detail of a CANCELLED PO: header, facts, supplier changes, and the cancelled sources. */
export function PurchaseOrderCancelledSummary({ po }: { po: ResponsePurchaseOrderDTO }) {
  const [printError, setPrintError] = useState<string | null>(null);
  const fields = [
    ["PO Number", formatPoNumberLabel(po)],
    ["PO Date", new Date(po.po_date).toLocaleDateString("id-ID")],
    ["Supplier", po.supplier.name],
    ["Category", po.category],
    ["Status", po.status],
    ["Cancelled At", po.cancelled_at ? new Date(po.cancelled_at).toLocaleDateString("id-ID") : "-"],
  ] as const;

  return (
    <div className="flex flex-col gap-5">
      <PoDetailHeader
        po={po}
        listRoute={purchaseOrderLifecycleRoute[po.category]}
        actions={
          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            <PoTrackingLink po={po} />
            <Button size="sm" variant="outline" onClick={() => printDocument(po, setPrintError)}>
              <Printer className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              Cetak PDF
            </Button>
          </div>
        }
      />
      <Card className="rounded-md border-border shadow-none">
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(([label, value]) => (
            <div key={label}>
              <p className="text-[10px] font-extrabold uppercase text-muted-foreground">{label}</p>
              <p className="text-sm font-bold text-foreground">{value}</p>
            </div>
          ))}
        </CardContent>
      </Card>
      <PoSupplierChangesSection changes={po.supplier_changes} />
      <PurchaseOrderCancelledSources po={po} />
      {printError && (
        <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {printError}
        </p>
      )}
    </div>
  );
}
