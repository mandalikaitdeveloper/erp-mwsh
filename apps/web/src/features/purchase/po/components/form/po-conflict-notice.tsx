import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

type PoConflictNoticeProps = {
    reloading: boolean;
    onReload: () => void;
    /** The last reload failed: the conflict stays, the edits are kept, and the same button retries. */
    failed?: boolean;
    /** The draft form page: the words of ui.md → Manual PO page, Messages. The dialogs keep the longer text. */
    draft?: boolean;
};

type PoConflictReloadedNoticeProps = {
    /** Every line of the reloaded PO has Open 0: there is no quantity left to enter again (R3-F1). */
    noOpenQuantity?: boolean;
};

/**
 * After a conflict, a reload that worked has already replaced the form with the newest PO. This notice tells the user that
 * the form was reset, so a typed value is never lost without a message (live QA LQ-F1). It is a section status, so it uses
 * the `Alert` component with its warning variant (DS-M01).
 */
export function PoConflictReloadedNotice({ noOpenQuantity = false }: PoConflictReloadedNoticeProps) {
    return (
        <Alert variant="warning">
            <AlertTitle className="line-clamp-none">PO sudah berubah. Data terbaru sudah dimuat.</AlertTitle>
            <AlertDescription>
                <p>
                    {noOpenQuantity
                        ? "PO ini tidak punya qty open lagi. Tutup dialog ini."
                        : "Formulir direset ke data terbaru. Isi ulang qty pembatalan, lalu simpan lagi."}
                </p>
            </AlertDescription>
        </Alert>
    );
}

export function PoConflictNotice({ reloading, onReload, failed = false, draft = false }: PoConflictNoticeProps) {
    const reloadLabel = draft ? "Muat Ulang" : "Muat Ulang Data";
    return (
        <div role="alert" className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
            {draft ? (
                <p className="font-semibold">Draft sudah diubah orang lain. Muat ulang untuk melihat versi terbaru.</p>
            ) : (
                <>
                    <p className="font-semibold">Versi PO ini sudah berubah.</p>
                    <p>
                        Data akan dimuat ulang ke versi terbaru dan formulir direset. Perubahan yang belum
                        disimpan perlu diterapkan ulang setelah data terbaru dimuat.
                    </p>
                </>
            )}
            {failed && <p className="font-semibold text-destructive">Gagal memuat ulang data. Perubahan Anda tetap ada. Coba lagi.</p>}
            <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-fit"
                onClick={onReload}
                disabled={reloading}
                aria-label={reloadLabel}
            >
                {reloading ? "Memuat ulang..." : reloadLabel}
            </Button>
        </div>
    );
}
