import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ITEM_STOCK_FILE_ACCEPT, validateItemStockFile } from "@/features/warehouse/stock/item-stock-file";

interface ConditionFileFieldProps {
    value: File | null;
    onChange: (file: File | null) => void;
    disabled?: boolean;
}

export function ConditionFileField({ value, onChange, disabled = false }: ConditionFileFieldProps) {
    const input = useRef<HTMLInputElement>(null);
    const [error, setError] = useState<string | null>(null);
    const choose = (file: File | undefined) => {
        if (!file) return;
        const validationError = validateItemStockFile(file);
        if (validationError) {
            onChange(null);
            setError(validationError);
            return;
        }
        setError(null);
        onChange(file);
    };
    return (
        <div className="grid gap-2">
            <span className="text-sm font-medium">Lampiran</span>
            <input ref={input} aria-label="Lampiran" type="file" hidden disabled={disabled}
                accept={ITEM_STOCK_FILE_ACCEPT}
                onChange={(event) => { choose(event.target.files?.[0]); event.target.value = ""; }} />
            <div className="flex min-w-0 items-center gap-2">
                <Button type="button" variant="outline" disabled={disabled} onClick={() => input.current?.click()}>Pilih File</Button>
                {value && <><span className="min-w-0 truncate">{value.name}</span><Button type="button" variant="ghost" disabled={disabled} onClick={() => onChange(null)} aria-label="Hapus file terpilih">Hapus</Button></>}
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
    );
}
