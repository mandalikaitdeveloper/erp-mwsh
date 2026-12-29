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

type FactProps = { label: string; children: React.ReactNode };

function Fact({ label, children }: FactProps) {
  return (
    <div>
      <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">{label}</dt>
      <dd className="font-mono">{children}</dd>
    </div>
  );
}

const day = (value: Date | string) => new Date(value).toLocaleDateString("id-ID");

/**
 * Key facts of the object page (DS-F03), in three labelled groups of at most five facts each:
 * the main figures, the document facts, and the source and version.
 */
export function PurchaseOrderDetailSummary({ po }: { po: ResponsePurchaseOrderDTO }) {
  return (
    <section aria-label="Fakta utama" className="flex flex-col gap-4">
      <div role="group" aria-label="Angka utama">
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-md border border-border bg-muted/40 p-3">
            <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Total PO</dt>
            <dd className="font-mono text-xl font-bold tabular-nums text-foreground md:text-2xl">{formatCurrencyAmount(po.total_amount, po.currency)}</dd>
          </div>
          {po.currency !== "IDR" && (
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Total IDR</dt>
              <dd className="font-mono text-xl font-bold tabular-nums text-foreground md:text-2xl">{formatIdr(po.total_amount_idr)}</dd>
              <dd className={po.rate_locked ? "text-[10px] font-bold text-success" : "text-[10px] font-bold text-warning"}>
                {po.rate_locked
                  ? `Kurs dikunci${po.exchange_rate_date ? ` · ${day(po.exchange_rate_date)}` : ""}`
                  : "Kurs kesepakatan · dikunci saat approve"}
              </dd>
            </div>
          )}
          <div className="rounded-md border border-info/25 bg-info/10 p-3">
            <dt className="text-[10px] font-black uppercase tracking-widest text-info">Open Qty</dt>
            <dd className="font-mono text-xl font-bold tabular-nums text-info md:text-2xl">{po.open_qty.toLocaleString("id-ID")}</dd>
          </div>
          <div className="rounded-md border border-border bg-muted/40 p-3">
            <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Item</dt>
            <dd className="font-mono text-xl font-bold tabular-nums text-foreground md:text-2xl">{po.item_count.toLocaleString("id-ID")}</dd>
          </div>
        </dl>
      </div>

      <div role="group" aria-label="Dokumen">
        <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-5">
          <Fact label="Tanggal PO">{day(po.po_date)}</Fact>
          {po.expected_delivery_date && <Fact label="Perkiraan Pengiriman">{day(po.expected_delivery_date)}</Fact>}
          <Fact label="Currency">{CURRENCY_SYMBOL[po.currency]}</Fact>
          <Fact label="Kurs ke IDR">{po.currency === "IDR" ? "1" : `Rp${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(Number(po.exchange_rate))}`}</Fact>
          <Fact label="Tanggal Kurs">{po.exchange_rate_date ? day(po.exchange_rate_date) : "-"}</Fact>
        </dl>
      </div>

      <div role="group" aria-label="Sumber dan versi">
        <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-5">
          <Fact label="Sumber">
            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${SOURCE_PRESENTATION[po.source]?.className ?? "border-border bg-muted text-muted-foreground"}`}>
              {SOURCE_PRESENTATION[po.source]?.label ?? po.source}
            </span>
          </Fact>
          <Fact label="Versi Data">{po.version}</Fact>
        </dl>
      </div>
    </section>
  );
}
