import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ITEM_STOCK_REJECT_ATTACHMENT_MAX_BYTES, ITEM_STOCK_REJECT_ATTACHMENT_MIME_TYPES } from "@erp/shared/warehouse/item-stock/reject/reject-attachment.schema";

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
        if (file.size === 0) {
            onInvalidChange(true);
            onChange(null);
            setError("File kosong. Pilih file lain.");
            return;
        }
        if (file.size > ITEM_STOCK_REJECT_ATTACHMENT_MAX_BYTES) {
            onInvalidChange(true);
            onChange(null);
            setError("File terlalu besar. Maksimal 50 MB.");
            return;
        }
        if (!ITEM_STOCK_REJECT_ATTACHMENT_MIME_TYPES.some((type) => type === file.type)) {
            onInvalidChange(true);
            onChange(null);
            setError("File harus PDF, JPEG, PNG, atau WebP.");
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
                accept={ITEM_STOCK_REJECT_ATTACHMENT_MIME_TYPES.join(",")}
                onChange={(event) => { choose(event.target.files?.[0]); event.target.value = ""; }} />
            <div className="flex items-center gap-2">
                <Button type="button" variant="outline" disabled={disabled} onClick={() => input.current?.click()}>Pilih File</Button>
                {value && <><span>{value.name}</span><Button type="button" variant="ghost" disabled={disabled} onClick={() => onChange(null)} aria-label="Hapus file terpilih">Hapus</Button></>}
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
    );
}
