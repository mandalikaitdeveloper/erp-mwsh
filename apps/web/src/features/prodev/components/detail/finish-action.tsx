import { useSetAtom } from "jotai";
import type { ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { toastMessage } from "@/features/prodev/prodev.errors";
import { useActionProdevProjection, useProdevProjection } from "@/features/prodev/use.projection";

interface Props {
    projection: ResponseProdevProjectionDTO;
}

/**
 * "Selesai Proyeksi" (BR15). Shows for `prodev:finish` on an `OPEN` Projection. UX only: the server
 * refuses a finish with a `DRAFT` Work Order or a second finish with 409 (FS01).
 */
export function FinishAction({ projection }: Props) {
    const { has } = usePermissions();
    const setErrorToast = useSetAtom(errorAtom);
    const { finish } = useActionProdevProjection();
    const { refetch } = useProdevProjection(undefined, projection.id);
    if (projection.status !== "OPEN" || !has(PERMISSIONS.prodev.finish)) return null;

    const confirm = async () => {
        try {
            await finish.mutateAsync(projection.id);
        } catch (error) {
            setErrorToast({ message: toastMessage(error, "Gagal menyelesaikan proyeksi") });
            // A 409 means the Projection changed: reload and close. Another error keeps the dialog open for a retry.
            if (!(error instanceof ApiClientError && error.status === 409)) throw error;
            await refetch();
        }
    };

    return (
        <ConfirmDialog
            trigger={
                <Button size="sm" className="font-bold">
                    Selesai Proyeksi
                </Button>
            }
            title="Selesai Proyeksi?"
            description="FG item akan berstatus ACTIVE dan masuk forecast reguler."
            confirmLabel="Ya, Selesaikan"
            isPending={finish.isPending}
            onConfirm={confirm}
        />
    );
}
