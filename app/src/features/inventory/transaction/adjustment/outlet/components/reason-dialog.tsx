import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const MIN_REASON = 5;

type Props = {
    open: boolean;
    title: string;
    label?: string;
    placeholder?: string;
    confirmLabel: string;
    pendingLabel: string;
    isPending: boolean;
    onClose: () => void;
    onConfirm: (reason: string) => void;
};

/** Shared min-5-char reason prompt for cancel / reject actions (BE requires >= 5). */
export function ReasonDialog({
    open,
    title,
    label = "Alasan",
    placeholder = "Masukkan alasan (min. 5 karakter)...",
    confirmLabel,
    pendingLabel,
    isPending,
    onClose,
    onConfirm,
}: Props) {
    const [reason, setReason] = useState("");

    useEffect(() => {
        if (!open) setReason("");
    }, [open]);

    const tooShort = reason.trim().length < MIN_REASON;

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">{title}</DialogTitle>
                </DialogHeader>
                <div className="space-y-2">
                    <label className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                        {label}
                    </label>
                    <input
                        className="h-8 w-full rounded-md border border-border bg-background px-3 text-xs"
                        placeholder={placeholder}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        autoFocus
                    />
                    {reason.length > 0 && tooShort && (
                        <p className="text-[10px] text-red-600">Minimal {MIN_REASON} karakter.</p>
                    )}
                </div>
                <DialogFooter>
                    <Button type="button" variant="outline" size="sm" onClick={onClose}>
                        Batal
                    </Button>
                    <Button
                        size="sm"
                        variant="destructive"
                        disabled={isPending || tooShort}
                        onClick={() => onConfirm(reason.trim())}
                    >
                        {isPending ? pendingLabel : confirmLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
