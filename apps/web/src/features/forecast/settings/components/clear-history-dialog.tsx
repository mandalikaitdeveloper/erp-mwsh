import { useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useActionClearHistory } from "@/features/forecast/settings/use.settings";

type ClearHistoryMode = "all" | "olderThan";

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
};

export function ClearHistoryDialog({ open, onOpenChange }: Props) {
    const [mode, setMode] = useState<ClearHistoryMode>("olderThan");
    const [days, setDays] = useState(90);
    const clearHistory = useActionClearHistory();

    const invalidDays = mode === "olderThan" && (!Number.isInteger(days) || days < 1);

    const onConfirm = () => {
        const body = mode === "all" ? { mode: "all" as const } : { mode: "olderThan" as const, days };
        clearHistory.mutate(body, { onSuccess: () => onOpenChange(false) });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">
                        Bersihkan Riwayat Konfigurasi
                    </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 text-sm text-muted-foreground">
                    <p>
                        Tindakan ini menghapus riwayat audit konfigurasi forecast secara
                        permanen dan tidak bisa dibatalkan.
                    </p>
                    <div className="flex gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant={mode === "olderThan" ? "default" : "outline"}
                            className="flex-1 font-bold"
                            onClick={() => setMode("olderThan")}
                        >
                            Lebih Tua Dari
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant={mode === "all" ? "default" : "outline"}
                            className="flex-1 font-bold"
                            onClick={() => setMode("all")}
                        >
                            Semua Riwayat
                        </Button>
                    </div>
                    {mode === "olderThan" && (
                        <div className="space-y-1.5">
                            <label
                                htmlFor="clear-history-days"
                                className="block text-[10px] font-extrabold uppercase text-muted-foreground"
                            >
                                Jumlah Hari
                            </label>
                            <Input
                                id="clear-history-days"
                                type="number"
                                min={1}
                                value={days}
                                onChange={(e) => setDays(Number(e.target.value))}
                                className="h-9 text-sm"
                            />
                        </div>
                    )}
                </div>
                <div className="flex gap-2 pt-2">
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-1/3 font-bold text-muted-foreground"
                        onClick={() => onOpenChange(false)}
                    >
                        Batal
                    </Button>
                    <Button
                        onClick={onConfirm}
                        disabled={clearHistory.isPending || invalidDays}
                        variant="destructive"
                        size="sm"
                        className="w-2/3 font-bold"
                    >
                        {clearHistory.isPending ? "Menghapus..." : "Hapus Riwayat"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}