import { useEffect, useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";
import { RequestForecastGroupSchema, type ResponseForecastGroupDTO } from "@erp/shared/forecast/settings/group.schema";
import { useFormSettingsGroup } from "@/features/forecast/settings/use.settings";
import { settingsQueries } from "@/features/forecast/settings/settings.queries";
import { ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const createSchema = RequestForecastGroupSchema.omit({ version: true });

export function CreateForecastGroup({ onCreated, onCancel, onBusyChange, disabled = false }: {
    onCreated: (group: ResponseForecastGroupDTO) => void;
    onCancel: () => void;
    onBusyChange: (busy: boolean) => void;
    disabled?: boolean;
}) {
    const id = useId();
    const qc = useQueryClient();
    const { create } = useFormSettingsGroup();
    const [name, setName] = useState("");
    const [error, setError] = useState<string>();
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    const mounted = useRef(true);
    const busyCallback = useRef(onBusyChange);
    const createdCallback = useRef(onCreated);
    busyCallback.current = onBusyChange;
    createdCallback.current = onCreated;
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; busyCallback.current(false); };
    }, []);

    const submit = async () => {
        if (pending.current || disabled) return;
        const parsed = createSchema.safeParse({ name, members: [] });
        if (!parsed.success) {
            setError(name.trim() ? "Nama grup maksimal 100 karakter." : "Nama grup wajib diisi.");
            return;
        }
        pending.current = true; setBusy(true); onBusyChange(true); setError(undefined);
        try {
            const group = await create.mutateAsync(parsed.data);
            qc.setQueryData(settingsQueries.group(group.id).queryKey, group);
            if (mounted.current) createdCallback.current(group);
        } catch (cause) {
            if (mounted.current) setError(cause instanceof ApiClientError ? cause.message : "Gagal membuat grup. Coba lagi.");
        } finally {
            pending.current = false;
            if (mounted.current) { setBusy(false); onBusyChange(false); }
        }
    };

    return (
        <div className="space-y-3 rounded-md border border-border bg-muted/30 p-3" onKeyDown={event => {
            if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
                event.preventDefault(); event.stopPropagation(); void submit();
            }
            if (event.key === "Escape" && !busy) {
                event.preventDefault(); event.stopPropagation(); onCancel();
            }
        }}>
            <div className="space-y-1">
                <h4 className="text-sm font-semibold">Buat grup forecast</h4>
                <p id={`${id}-hint`} className="text-xs leading-relaxed text-muted-foreground">
                    Grup langsung tersimpan, meskipun form produk dibatalkan. Produk bergabung saat Anda menyimpan produk.
                </p>
            </div>
            <div className="space-y-2">
                <Label htmlFor={`${id}-name`} className="text-[10px] font-extrabold uppercase text-muted-foreground">Nama grup baru</Label>
                <Input id={`${id}-name`} value={name} disabled={busy || disabled} aria-invalid={Boolean(error)} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} placeholder="Contoh: A10M" onChange={event => { setName(event.target.value); setError(undefined); }} />
                {error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onCancel}>Batal buat grup</Button>
                <Button type="button" size="sm" disabled={busy || disabled} onClick={() => void submit()}>
                    {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                    {busy ? "Membuat grup..." : "Buat & pilih grup"}
                </Button>
            </div>
        </div>
    );
}
