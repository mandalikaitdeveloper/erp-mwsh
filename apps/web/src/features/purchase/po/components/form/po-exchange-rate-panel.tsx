import { formatExchangeRate } from "@/lib/utils";
import { InputForm } from "@/components/ui/form/input";
import { Button } from "@/components/ui/button";
import type { ResponseExchangeRateDTO } from "@/features/master/exchange-rate/exchange-rate.schema";

type Props = {
    currency: string;
    rates: ResponseExchangeRateDTO | undefined;
    ratesLoading: boolean;
    masterRate: number | undefined;
    unavailable: boolean;
    negotiatedRate: number | undefined;
    onUseMaster: () => void;
    onRateTyped: () => void;
    /** Error of the rate date: it has no field of its own, so the rate panel shows it. */
    dateError?: string | undefined;
};

// The rate is negotiated with the supplier; master (BI) is the default and the comparison (2026-10-23).
export function PoExchangeRatePanel({ currency, rates, ratesLoading, masterRate, unavailable, negotiatedRate, onUseMaster, onRateTyped, dateError }: Props) {
    const differs = masterRate !== undefined && negotiatedRate !== undefined && negotiatedRate !== masterRate;
    return <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-3">
        <div className="flex items-end gap-2">
            <InputForm name="exchange_rate" label={`Kurs kesepakatan (1 ${currency} = Rp)`} aria-label="Kurs kesepakatan" type="number" step="any" inputMode="decimal" numberAsString onChange={onRateTyped} />
            {masterRate !== undefined && <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={onUseMaster} disabled={negotiatedRate === masterRate}>Pakai kurs master</Button>}
        </div>
        {ratesLoading && <p className="text-xs text-muted-foreground">Memuat kurs master...</p>}
        {!ratesLoading && masterRate !== undefined && rates && (
            <p className="text-xs text-muted-foreground">
                Kurs master: <span className="font-mono text-foreground">1 {currency} = Rp{formatExchangeRate(masterRate)}</span> · {rates.fetched_at.toLocaleDateString("id-ID")}
                {rates.stale && <span className="ml-2 text-warning">Data kurs sudah kedaluwarsa.</span>}
            </p>
        )}
        {differs && <p className="text-xs font-semibold text-warning">Kurs kesepakatan berbeda dari kurs master. Kurs ini yang dikunci saat PO di-approve.</p>}
        {dateError && <p role="alert" className="text-xs text-destructive">{dateError}</p>}
        {unavailable && <p className="text-xs text-destructive">Kurs master untuk {currency} tidak tersedia. Isi kurs kesepakatan.</p>}
    </div>;
}
