import { useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "../dialog";
import { Button } from "../button";

interface ConfirmDialogProps {
    trigger: React.ReactNode;
    title: string;
    description: string;
    confirmLabel?: string;
    variant?: "destructive" | "default";
    isPending?: boolean;
    onConfirm: () => void | Promise<void>;
}

export function ConfirmDialog({
    trigger,
    title,
    description,
    confirmLabel = "Konfirmasi",
    variant = "default",
    isPending,
    onConfirm,
}: ConfirmDialogProps) {
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);

    const handleConfirm = async () => {
        setLoading(true);
        try {
            await onConfirm();
            setOpen(false);
        } catch {
            // Callers surface the failure (mutation onError); keep the dialog open so the user can retry.
        } finally {
            setLoading(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>{trigger}</DialogTrigger>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                <DialogFooter className="gap-2 sm:gap-0">
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setOpen(false)}
                        disabled={loading || isPending}
                    >
                        Batal
                    </Button>
                    <Button
                        variant={variant === "destructive" ? "destructive" : "default"}
                        size="sm"
                        onClick={handleConfirm}
                        disabled={loading || isPending}
                        className="font-bold"
                    >
                        {loading || isPending ? "Memproses..." : confirmLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
