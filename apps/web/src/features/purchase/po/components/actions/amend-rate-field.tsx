import { useFormContext } from "react-hook-form";
import { InputForm } from "@/components/ui/form/input";
import { Button } from "@/components/ui/button";
import { formatExchangeRate } from "@/lib/utils";

type Props = {
    currency: string;
    value: string;
    masterRate: number | undefined;
    ratesLoading: boolean;
    stale: boolean;
    // A PAID term fixes the IDR already paid, so the rate cannot move (AMEND_RATE_PAID_TERM_EXISTS).
    locked: boolean;
    error: string | undefined;
    onChange: (value: string) => void;
};

// Negotiated rate of the amended PO; master (BI) is shown as the comparison (2026-10-23). The drawer state owns
// the value for the live preview; the form field carries it for the canonical input and its error (Codex r1 B-F7).
export function AmendRateField({ currency, value, masterRate, ratesLoading, stale, locked, error, onChange }: Props) {
    const { control } = useFormContext();
    const differs = masterRate !== undefined && Number(value) !== masterRate;
    return <div className="flex flex-col gap-1.5 rounded-md border border-border bg-muted/40 p-3">
        <div className="flex items-end gap-2">
            <InputForm name="exchangeRate" control={control} label={`Kurs kesepakatan (1 ${currency} = Rp)`} aria-label="Kurs kesepakatan"
                type="number" step="any" inputMode="decimal" numberAsString disabled={locked} aria-invalid={Boolean(error)}
                error={error ? { message: error } : undefined} onChange={(event) => onChange(event.target.value)} />
            {masterRate !== undefined && <Button type="button" variant="outline" size="sm" className="shrink-0" disabled={locked || !differs}
                onClick={() => onChange(String(masterRate))}>Pakai kurs master</Button>}
        </div>
        {ratesLoading ? <p className="text-xs text-muted-foreground">Memuat kurs master...</p>
            : masterRate !== undefined ? <p className="text-xs text-muted-foreground">{`Kurs master: 1 ${currency} = Rp${formatExchangeRate(masterRate)}${stale ? " · data kurs kedaluwarsa" : ""}`}</p>
            : <p className="text-xs text-muted-foreground">Kurs master {currency} tidak tersedia. Isi kurs kesepakatan.</p>}
        {locked && <p className="text-[11px] text-muted-foreground">Ada termin lunas — kurs tidak dapat diganti.</p>}
    </div>;
}
