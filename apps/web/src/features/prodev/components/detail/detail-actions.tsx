import { useNavigate } from "@tanstack/react-router";
import type { ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { useActionProdevProjection } from "@/features/prodev/use.projection";
import { useCanEditProjection } from "./can-edit";
import { PRODEV_LIST_SEARCH } from "./detail-shell";

interface Props {
    projection: ResponseProdevProjectionDTO;
    onEdit: () => void;
}

/** Header actions: edit (the modal) and delete. A Prodev Work Order blocks the delete (BR17). */
export function DetailActions({ projection, onEdit }: Props) {
    const navigate = useNavigate();
    const { remove } = useActionProdevProjection();
    const canEdit = useCanEditProjection(projection.status);
    if (!canEdit) return null;

    return (
        <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onEdit}>
                Edit
            </Button>
            <ConfirmDialog
                trigger={
                    <Button size="sm" variant="outline" className="text-destructive" disabled={projection.work_order_count > 0}>
                        Hapus
                    </Button>
                }
                title="Hapus Proyeksi?"
                description="Proyeksi, salinan penjualan, forecast, dan grupnya akan dihapus."
                confirmLabel="Hapus Proyeksi"
                variant="destructive"
                onConfirm={async () => {
                    await remove.mutateAsync(projection.id);
                    await navigate({ to: "/prodev", search: PRODEV_LIST_SEARCH });
                }}
            />
        </div>
    );
}
