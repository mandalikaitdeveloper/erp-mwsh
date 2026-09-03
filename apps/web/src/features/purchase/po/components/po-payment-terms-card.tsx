import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrencyAmount } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";

export function POPaymentTermsCard({ terms, currency, canPay, onPay, isPaying }: { terms: PurchaseOrderPaymentTermResponseDTO[]; currency: SupplierCurrencyDTO; canPay: boolean; onPay: (slug: string) => void; isPaying: boolean }) {
    return <Card className="rounded-md border-border shadow-none"><CardHeader><CardTitle className="text-sm font-black uppercase tracking-widest">Termin Pembayaran</CardTitle></CardHeader><CardContent className="flex flex-col gap-2">{terms.length === 0 ? <p className="text-xs text-muted-foreground">Belum ada termin pembayaran.</p> : terms.map((term, index) => <div key={term.slug} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2"><div><p className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">Termin {index + 1} — {term.percent_of_total}%</p><p className="text-xs font-bold">Jatuh tempo {new Date(term.due_date).toLocaleDateString("id-ID")}</p></div><div className="flex items-center gap-3"><span className="text-sm font-black tabular-nums">{formatCurrencyAmount(term.amount, currency)}</span>{term.status === "PAID" ? <span className="text-[10px] font-black text-success">Lunas</span> : canPay ? <Button size="sm" disabled={isPaying} onClick={() => onPay(term.slug)}>Bayar</Button> : null}</div></div>)}</CardContent></Card>;
}
