import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { Check } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { cn, formatQuantity } from "@/lib/utils";
import { ApiClientError } from "@/lib/api";
import {
    useActionForecastBuffer,
    useForecastBufferActive,
    useForecastBufferChoices,
} from "@/features/forecast/rm/use.buffer";

/** Radio value of the "Tanpa buffer" choice. Buffer ids are positive, so 0 never collides. */
const NO_BUFFER = 0;

interface BufferPickerDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function BufferPickerDialog({ open, onOpenChange }: BufferPickerDialogProps) {
    const { data: active, refetch: refetchActive } = useForecastBufferActive();
    const { data: choices, refetch: refetchChoices } = useForecastBufferChoices(open);
    const { activate, deactivate } = useActionForecastBuffer();
    const setError = useSetAtom(errorAtom);
    const [selected, setSelected] = useState<number>(NO_BUFFER);
    const [isSaving, setIsSaving] = useState(false);

    const activeId = active?.id ?? NO_BUFFER;
    const buffers = choices?.items ?? [];

    // Start from the current server state each time the dialog opens.
    useEffect(() => {
        if (open) setSelected(activeId);
    }, [open, activeId]);

    const save = async () => {
        if (selected === activeId) {
            onOpenChange(false);
            return;
        }
        setIsSaving(true);
        try {
            if (selected === NO_BUFFER) {
                // Re-read the active buffer: the id the dialog opened with may be stale.
                const fresh = await refetchActive();
                if (fresh.isError) throw fresh.error;
                const freshId = fresh.data?.id ?? NO_BUFFER;
                if (freshId === NO_BUFFER) {
                    onOpenChange(false);
                    return;
                }
                if (freshId !== activeId) {
                    setError({ message: "Buffer aktif berubah, muat ulang" });
                    await refetchChoices();
                    return;
                }
                await deactivate.mutateAsync(freshId);
            } else {
                await activate.mutateAsync(selected);
            }
            onOpenChange(false);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : "";
            setError({ message: message || "Gagal menyimpan buffer aktif" });
            // A 409 means another planner changed the active buffer: show the current state.
            if (err instanceof ApiClientError && err.status === 409) {
                await Promise.all([refetchActive(), refetchChoices()]);
            }
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(next) => !isSaving && onOpenChange(next)}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">Buffer Forecast RM</DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        Pilih satu buffer aktif untuk Forecast RM.
                    </DialogDescription>
                </DialogHeader>

                <div role="radiogroup" aria-label="Buffer aktif" className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                    {buffers.map((buffer) => (
                        <RadioRow
                            key={buffer.id}
                            checked={selected === buffer.id}
                            label={`${buffer.name} ${formatQuantity(buffer.percentage, 2)}%`}
                            onSelect={() => setSelected(buffer.id)}
                        />
                    ))}
                    <RadioRow
                        checked={selected === NO_BUFFER}
                        label="Tanpa buffer"
                        onSelect={() => setSelected(NO_BUFFER)}
                    />
                </div>

                <Can perm={PERMISSIONS.forecast.read}>
                    <Link
                        to="/forecast/settings"
                        search={{ section: "buffer" }}
                        className="w-fit text-xs font-bold text-primary underline underline-offset-4"
                    >
                        Kelola buffer
                    </Link>
                </Can>

                <DialogFooter className="gap-2 sm:gap-0">
                    <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={isSaving}>
                        Batal
                    </Button>
                    <Button type="button" size="sm" onClick={() => void save()} disabled={isSaving} className="font-bold">
                        {isSaving ? "Menyimpan..." : "Simpan"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

interface RadioRowProps {
    checked: boolean;
    label: string;
    onSelect: () => void;
}

function RadioRow({ checked, label, onSelect }: RadioRowProps) {
    return (
        <Button
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={label}
            variant="ghost"
            size="sm"
            onClick={onSelect}
            className={cn(
                "h-9 justify-between rounded-md border px-3 text-xs font-medium",
                checked
                    ? "border-primary/30 bg-primary/10 text-primary"
                    : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground",
            )}
        >
            <span>{label}</span>
            {checked && <Check className="size-4" aria-hidden />}
        </Button>
    );
}
