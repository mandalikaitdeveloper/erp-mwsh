import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { REJECT_FILE_ACCEPT, validateRejectFile } from "../reject-files";

interface RejectFileFieldProps {
    value: File | null;
    onChange: (file: File | null) => void;
    disabled?: boolean;
    onInvalidChange?: (invalid: boolean) => void;
}

export function RejectFileField({ value, onChange, disabled = false, onInvalidChange = () => undefined }: RejectFileFieldProps) {
    const input = useRef<HTMLInputElement>(null);
    const [error, setError] = useState<string | null>(null);
    const choose = (file: File | undefined) => {
        if (!file) return;
        const validationError = validateRejectFile(file);
        if (validationError) {
            onInvalidChange(true);
            onChange(null);
            setError(validationError);
            return;
        }
        onInvalidChange(false);
        setError(null);
        onChange(file);
    };
    return (
        <div className="grid gap-2">
            <span className="text-sm font-medium">Lampiran</span>
            <input ref={input} aria-label="Lampiran" type="file" hidden disabled={disabled}
                accept={REJECT_FILE_ACCEPT}
                onChange={(event) => { choose(event.target.files?.[0]); event.target.value = ""; }} />
            <div className="flex min-w-0 items-center gap-2">
                <Button type="button" variant="outline" disabled={disabled} onClick={() => input.current?.click()}>Pilih File</Button>
                {value && <><span className="min-w-0 truncate">{value.name}</span><Button type="button" variant="ghost" disabled={disabled} onClick={() => onChange(null)} aria-label="Hapus file terpilih">Hapus</Button></>}
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
    );
}
