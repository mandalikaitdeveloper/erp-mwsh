import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type Props = {
    currency: string;
    value: string;
    masterRate: number | undefined;
    ratesLoading: boolean;
    stale: boolean;
    // A PAID term fixes the IDR already paid, so the rate cannot move (AMEND_RATE_PAID_TERM_EXISTS).
    locked: boolean;
    onChange: (value: string) => void;
};

// Negotiated rate of the amended PO; master (BI) is shown as the comparison (2026-10-23).
export function AmendRateField({ currency, value, masterRate, ratesLoading, stale, locked, onChange }: Props) {
    const differs = masterRate !== undefined && value.trim() !== "" && Number(value) !== masterRate;
    return <div className="flex flex-col gap-1.5 rounded-md border border-border bg-muted/40 p-3">
        <label htmlFor="amend-exchange-rate" className="text-[10px] font-extrabold uppercase text-muted-foreground">{`Kurs kesepakatan (1 ${currency} = Rp)`}</label>
        <div className="flex items-center gap-2">
            <Input id="amend-exchange-rate" aria-label="Kurs kesepakatan" type="number" step="any" inputMode="decimal" value={value} disabled={locked}
                onChange={(event) => onChange(event.target.value)} className="h-9 border-border text-sm shadow-none" />
            {masterRate !== undefined && <Button type="button" variant="outline" size="sm" className="shrink-0" disabled={locked || !differs}
                onClick={() => onChange(String(masterRate))}>Pakai kurs master</Button>}
        </div>
        {ratesLoading ? <p className="text-xs text-muted-foreground">Memuat kurs master...</p>
            : masterRate !== undefined ? <p className="text-xs text-muted-foreground">{`Kurs master: 1 ${currency} = Rp${masterRate.toLocaleString("id-ID")}${stale ? " · data kurs kedaluwarsa" : ""}`}</p>
            : <p className="text-xs text-muted-foreground">Kurs master {currency} tidak tersedia. Isi kurs kesepakatan.</p>}
        {locked && <p className="text-[11px] text-muted-foreground">Ada termin lunas — kurs tidak dapat diganti.</p>}
    </div>;
}
