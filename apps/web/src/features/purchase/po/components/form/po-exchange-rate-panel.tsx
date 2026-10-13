import type { ResponseExchangeRateDTO } from "@/features/master/exchange-rate/exchange-rate.schema";

export function PoExchangeRatePanel({ currency, rates, ratesLoading, masterRate, unavailable }: {
    currency: string;
    rates: ResponseExchangeRateDTO | undefined;
    ratesLoading: boolean;
    masterRate: number | undefined;
    unavailable: boolean;
}) {
    return <div className="rounded-md border border-border bg-muted/40 p-3">
        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Kurs {currency}</p>
        {ratesLoading && <p className="mt-2 text-xs text-muted-foreground">Memuat kurs master...</p>}
        {!ratesLoading && masterRate !== undefined && rates && (
            <p className="mt-2 text-xs text-muted-foreground">
                Kurs master: <span className="font-mono text-foreground">1 {currency} = Rp{masterRate.toLocaleString("id-ID")}</span> · {rates.fetched_at.toLocaleDateString("id-ID")}
                {rates.stale && <span className="ml-2 text-warning">Data kurs sudah kedaluwarsa.</span>}
            </p>
        )}
        {unavailable && <p className="mt-2 text-xs text-destructive">Kurs master untuk {currency} tidak tersedia. Tidak dapat menyimpan PO.</p>}
    </div>;
}
