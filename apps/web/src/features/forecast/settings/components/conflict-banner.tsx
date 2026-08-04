import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ConflictBannerProps {
    onKeepDraft: () => void;
    onReloadLatest: () => void;
}

export function ConflictBanner({ onKeepDraft, onReloadLatest }: ConflictBannerProps) {
    return (
        <div
            role="alert"
            className="flex flex-col gap-3 rounded-md border border-warning/25 bg-warning/10 p-4"
        >
            <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                <div className="space-y-1">
                    <p className="text-sm font-bold text-warning">
                        Grup diubah oleh pengguna lain
                    </p>
                    <p className="text-xs text-warning">
                        Versi grup sudah tidak mutakhir. Perubahanmu tetap tersimpan di draft
                        ini. Muat ulang untuk melanjutkan dari versi terbaru, atau pertahankan
                        draft-mu.
                    </p>
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                <Button
                    type="button"
                    size="sm"
                    onClick={onKeepDraft}
                    className="h-8 bg-primary text-xs text-primary-foreground hover:bg-primary/90"
                >
                    Pertahankan Perubahanku
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onReloadLatest}
                    className="h-8 text-xs"
                >
                    Muat Ulang Data Terbaru
                </Button>
            </div>
        </div>
    );
}
