import { useEffect, useRef } from "react";
import { useSetAtom } from "jotai";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { useActionUploadOutletReturnAttachment } from "../use.outlet-return";

export const OUTLET_RETURN_POSTED_MESSAGE = "Retur outlet diterima ke Gudang Return";

/**
 * Uploads the attachment of a receipt that was just posted, then reports the result and calls `onDone`.
 * The receipt is posted before the upload, so a failed upload leaves a posted receipt and says so (file-upload skill).
 */
export function OutletReturnUpload({ slug, file, onDone }: { slug: string; file: File; onDone: () => void }) {
    const upload = useActionUploadOutletReturnAttachment(slug);
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const started = useRef(false);
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    useEffect(() => {
        if (started.current) return;
        started.current = true;
        void (async () => {
            try {
                const result = await upload.submit({ file, title: file.name.slice(0, 120) });
                if (!result.sent) throw new Error("Upload did not start");
                if (mounted.current) setNotification({ title: "Retur Outlet", message: OUTLET_RETURN_POSTED_MESSAGE });
            } catch (error) {
                if (mounted.current) setError({ message: error instanceof ApiClientError && error.status === 429 ? "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi." : "Retur outlet diterima, tetapi lampiran gagal diunggah." });
            }
            if (mounted.current) onDone();
        })();
    }, [file, onDone, setError, setNotification, upload.submit]);
    return null;
}
