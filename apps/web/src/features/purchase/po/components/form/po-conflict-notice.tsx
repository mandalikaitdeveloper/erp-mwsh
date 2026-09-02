import { Button } from "@/components/ui/button";

type PoConflictNoticeProps = {
    reloading: boolean;
    onReload: () => void;
};

export function PoConflictNotice({ reloading, onReload }: PoConflictNoticeProps) {
    return (
        <div role="alert" className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
            <p className="font-semibold">Versi PO ini sudah berubah oleh pengguna lain.</p>
            <p>
                Data akan dimuat ulang ke versi terbaru dan formulir direset. Perubahan yang belum
                disimpan perlu diterapkan ulang setelah data terbaru dimuat.
            </p>
            <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-fit"
                onClick={onReload}
                disabled={reloading}
                aria-label="Muat Ulang Data"
            >
                {reloading ? "Memuat ulang..." : "Muat Ulang Data"}
            </Button>
        </div>
    );
}
