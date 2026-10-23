import { CURRENCY_SYMBOL, formatCurrencyAmount, formatIdr } from "@/lib/utils";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

const SOURCE_PRESENTATION: Record<
  ResponsePurchaseOrderDTO["source"],
  { label: string; className: string }
> = {
  MANUAL: {
    label: "Manual",
    className: "border-info/25 bg-info/10 text-info",
  },
  FORECAST_WORK_ORDER: {
    label: "Forecast Work Order",
    className: "border-success/25 bg-success/10 text-success",
  },
  MIXED: {
    label: "Campuran",
    className: "border-warning/25 bg-warning/10 text-warning",
  },
};

export function PurchaseOrderDetailSummary({
  po,
}: {
  po: ResponsePurchaseOrderDTO;
}) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-md border border-border bg-muted/40 p-3">
          <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Total PO
          </dt>
          <dd className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {formatCurrencyAmount(po.total_amount, po.currency)}
          </dd>
        </div>
        {po.currency !== "IDR" && (
          <div className="rounded-md border border-border bg-muted/40 p-3">
            <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
              Total IDR
            </dt>
            <dd className="font-mono text-2xl font-bold tabular-nums text-foreground">
              {formatIdr(po.total_amount_idr)}
            </dd>
            <dd className={po.rate_locked ? "text-[10px] font-bold text-success" : "text-[10px] font-bold text-warning"}>
              {po.rate_locked
                ? `Kurs dikunci${po.exchange_rate_date ? ` · ${new Date(po.exchange_rate_date).toLocaleDateString("id-ID")}` : ""}`
                : "Kurs kesepakatan · dikunci saat approve"}
            </dd>
          </div>
        )}
        <div className="rounded-md border border-info/25 bg-info/10 p-3">
          <dt className="text-[10px] font-black uppercase tracking-widest text-info">
            Open Qty
          </dt>
          <dd className="font-mono text-2xl font-bold tabular-nums text-info">
            {po.open_qty.toLocaleString("id-ID")}
          </dd>
        </div>
        <div className="rounded-md border border-border bg-muted/40 p-3">
          <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Item
          </dt>
          <dd className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {po.item_count.toLocaleString("id-ID")}
          </dd>
        </div>
      </dl>

      <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">
            Tanggal PO
          </dt>
          <dd className="font-mono">
            {new Date(po.po_date).toLocaleDateString("id-ID")}
          </dd>
        </div>
        {po.expected_delivery_date && (
          <div>
            <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">
              Perkiraan Pengiriman
            </dt>
            <dd className="font-mono">
              {new Date(po.expected_delivery_date).toLocaleDateString("id-ID")}
            </dd>
          </div>
        )}
        <div>
          <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">
            Currency
          </dt>
          <dd className="font-mono">{CURRENCY_SYMBOL[po.currency]}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">
            Kurs ke IDR
          </dt>
          <dd className="font-mono">
            {po.currency === "IDR" ? "1" : formatIdr(po.exchange_rate)}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">
            Tanggal Kurs
          </dt>
          <dd className="font-mono">
            {po.exchange_rate_date
              ? new Date(po.exchange_rate_date).toLocaleDateString("id-ID")
              : "-"}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">
            Sumber
          </dt>
          <dd className="font-mono">
            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${SOURCE_PRESENTATION[po.source]?.className ?? "border-border bg-muted text-muted-foreground"}`}>
              {SOURCE_PRESENTATION[po.source]?.label ?? po.source}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">
            Versi
          </dt>
          <dd className="font-mono">{po.version}</dd>
        </div>
      </dl>
    </>
  );
}
