import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { canReverseGeneralReceipt, isGeneralReceipt } from "../po-general-lines";

export type PurchaseOrderReceiptDTO = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number];
export type PurchaseOrderReceiptItemDTO = PurchaseOrderReceiptDTO["items"][number];

export function PurchaseOrderReceiptHistory({
  receipts,
  canReverse,
  onReverse,
  poItems = [],
  onReverseGeneral,
}: {
  receipts: PurchaseOrderReceiptDTO[];
  canReverse: boolean;
  onReverse: (target: { receipt: PurchaseOrderReceiptDTO; item: PurchaseOrderReceiptItemDTO }) => void;
  /** The PO lines tell a general receipt from a QC receipt (IM25). */
  poItems?: ResponsePurchaseOrderDTO["items"];
  /** Reverses a whole general receipt; it has no per-item reversal. */
  onReverseGeneral?: (receipt: PurchaseOrderReceiptDTO) => void;
}) {
  const { has } = usePermissions();
  const canReadIncoming = has(PERMISSIONS.qc.incomingRead);
  return (
    <Card className="rounded-md border-border shadow-none">
      <CardHeader>
        <CardTitle className="text-sm font-bold">Riwayat Penerimaan</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {receipts.length === 0 ? (
          <p className="text-xs text-muted-foreground">Belum ada penerimaan.</p>
        ) : (
          receipts.map((receipt) => {
            const general = isGeneralReceipt(receipt, poItems);
            return (
            <div key={receipt.slug} className="rounded-md border border-border p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-xs font-bold">{receipt.receipt_number}</p>
                  <p className="text-xs text-muted-foreground">
                    {receipt.warehouse?.name ?? "Tanpa gudang"} · {new Date(receipt.receipt_date).toLocaleDateString("id-ID")} · {receipt.created_by}
                  </p>
                  {receipt.qc_incoming && (
                    <p className="text-xs text-muted-foreground">
                      QC Incoming{" "}
                      {canReadIncoming ? (
                        <Link to="/qc/incoming/$slug" params={{ slug: receipt.qc_incoming.slug }} className="font-mono font-bold text-info hover:underline">
                          {receipt.qc_incoming.incoming_number}
                        </Link>
                      ) : (
                        <span className="font-mono font-bold">{receipt.qc_incoming.incoming_number}</span>
                      )}
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className="font-mono text-[10px] uppercase text-muted-foreground">{receipt.type}</span>
                  {general && <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Tanpa QC</span>}
                  {canReverse && onReverseGeneral && canReverseGeneralReceipt(receipt, poItems) && (
                    <Button size="sm" variant="outline" aria-label={`Batalkan penerimaan ${receipt.receipt_number}`} onClick={() => onReverseGeneral(receipt)}>
                      Batalkan penerimaan
                    </Button>
                  )}
                </div>
              </div>
              <div className="mt-3 flex flex-col gap-2">
                {receipt.items.map((item) => (
                  <div key={item.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2 text-xs">
                    <div>
                      <p className="font-semibold">{item.rm.name}</p>
                      <p className="text-muted-foreground">
                        {item.type} · {item.qty} {item.rm.uom ?? ""} · {item.created_by}
                      </p>
                      {item.missing_qty > 0 && (
                        <p className="font-semibold text-warning">
                          {item.type === "REVERSAL" ? "Qty Kurang dibalik" : "Qty Kurang"}: {item.missing_qty} {item.rm.uom ?? ""}
                        </p>
                      )}
                      {item.qc_lot && <p className="text-muted-foreground">Lot QC: <span className="font-mono">{item.qc_lot.lot_code}</span></p>}
                      {item.count_adjustment_qty !== undefined && item.count_adjustment_qty !== 0 && (
                        <p className={item.count_adjustment_qty < 0 ? "font-semibold text-destructive" : "text-muted-foreground"}>
                          Koreksi hitung QC: {item.count_adjustment_qty} {item.rm.uom ?? ""}
                        </p>
                      )}
                      {item.over_receipt_reason && <p className="text-muted-foreground">Kelebihan Terima: {item.over_receipt_reason}</p>}
                      {item.reversal_reason && <p className="text-muted-foreground">Pembatalan: {item.reversal_reason}</p>}
                      {item.reversal_of_item_slug && <p className="text-muted-foreground">Membalik: {item.reversal_of_item_slug}</p>}
                      {item.reversed_by_item_slug && <p className="text-muted-foreground">Dibatalkan oleh: {item.reversed_by_item_slug}</p>}
                    </div>
                    {canReverse && !general && item.is_reversible && (
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Batalkan penerimaan ${item.rm.name}`}
                        onClick={() => onReverse({ receipt, item })}
                      >
                        Batalkan
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
