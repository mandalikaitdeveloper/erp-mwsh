import { Link } from "@tanstack/react-router";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useSignature, useSignatureImageRetry } from "@/features/me/signature/use.signature";
import { safeSignatureSrc } from "@/lib/utils/print-signature";

/**
 * The own signature in a sign dialog: the legacy sign dialog and the Ajukan and Konfirmasi Kosong dialogs share it. It
 * mounts only while the dialog is open, so the read runs on demand. A user without a signature signs with name and time
 * only, and the Alert says where to upload one.
 */
export function OwnSignaturePreview() {
    const { data, isLoading, isError, refetch } = useSignature();
    const { imageFailed, onImageError } = useSignatureImageRetry(data?.id, refetch);

    if (isLoading) return <Skeleton className="h-16 w-full" />;
    if (isError || imageFailed) {
        return (
            <Alert>
                <AlertDescription>TTD tidak dapat dimuat</AlertDescription>
            </Alert>
        );
    }
    const src = data ? safeSignatureSrc(data.url) : null;
    if (!data || !src) {
        return (
            <Alert>
                <AlertDescription>
                    Anda belum punya TTD. Hanya nama dan waktu yang tersimpan.{" "}
                    <Link to="/me" className="font-semibold text-primary underline underline-offset-2">Unggah di Profil</Link>
                </AlertDescription>
            </Alert>
        );
    }
    return (
        <div className="flex h-16 items-center justify-center rounded-md border border-border bg-card p-2">
            <img src={src} alt="Tanda tangan Anda" onError={onImageError} className="max-h-full max-w-full object-contain" />
        </div>
    );
}
