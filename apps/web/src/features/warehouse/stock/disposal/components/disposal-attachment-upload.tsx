import { useRef, useState } from "react";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ITEM_STOCK_FILE_ACCEPT, validateItemStockFile } from "@/features/warehouse/stock/item-stock-file";
import { disposalActionMessage } from "../disposal-errors";
import type { ItemStockType } from "../disposal.service";
import { useActionUploadDisposalAttachment } from "../use.disposal";

export const DISPOSAL_UPLOADED_MESSAGE = "Lampiran diunggah";

/**
 * "Unggah Lampiran" while the document waits (ui.md S7e). A hidden file input behind a Button (DS-N03). The file is
 * checked here for UX only; the server checks size and type again. The title is the file name.
 */
export function DisposalAttachmentUpload({ slug, type = "fg" }: { slug: string; type?: ItemStockType }) {
    const upload = useActionUploadDisposalAttachment(slug, type);
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const input = useRef<HTMLInputElement>(null);
    const [fileError, setFileError] = useState<string | null>(null);
    const uncertain = upload.status === "uncertain" || upload.resending;
    const report = (error: unknown) => setError({ message: error instanceof ApiClientError && error.status === 429 ? "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi." : disposalActionMessage(error, "Lampiran gagal diunggah. Coba lagi.") });
    const choose = async (file: File | undefined) => {
        if (!file || upload.isSaving || uncertain) return;
        const invalid = validateItemStockFile(file);
        setFileError(invalid);
        if (invalid) return;
        try {
            const result = await upload.submit({ file, title: file.name.slice(0, 120) });
            if (result.sent) setNotification({ title: "Pemusnahan", message: DISPOSAL_UPLOADED_MESSAGE });
        } catch (error) {
            report(error);
        }
    };
    const resend = async () => {
        try {
            const result = await upload.resend();
            if (result.sent) setNotification({ title: "Pemusnahan", message: DISPOSAL_UPLOADED_MESSAGE });
        } catch (error) {
            report(error);
        }
    };
    return (
        <div className="flex flex-col items-end gap-2">
            <input ref={input} aria-label="Lampiran" type="file" hidden accept={ITEM_STOCK_FILE_ACCEPT}
                onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = ""; }} />
            <Button type="button" variant="outline" size="sm" disabled={upload.isSaving || uncertain} onClick={() => input.current?.click()}>
                {upload.isSaving ? "Mengunggah..." : "Unggah Lampiran"}
            </Button>
            {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
            {uncertain && (
                <MutationOutcomeNotice title="Status unggahan belum pasti" description="Lampiran mungkin sudah tersimpan. Kirim ulang aman: lampiran tidak akan ganda."
                    actionLabel="Kirim Ulang" disabled={!upload.canResend || upload.isSaving} onAction={() => void resend()} />
            )}
        </div>
    );
}
