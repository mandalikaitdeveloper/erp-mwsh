import { useSetAtom } from "jotai";
import { Trash2 } from "lucide-react";
import type { ResponseProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { toastMessage } from "@/features/prodev/prodev.errors";
import { useActionProdevProjection } from "@/features/prodev/use.projection";

interface Props {
    id: string;
    row: ResponseProdevRecommendationDTO;
    /** The unit is submitted or released (BR22); the server answers 409 anyway. */
    locked: boolean;
    /** A Work Order changed under the user: the caller reloads the list. */
    onConflict: () => void;
}

/** Discards the `DRAFT` Prodev Work Orders of one component item, each with the version the user read (BR11). */
export function DiscardDraft({ id, row, locked, onConflict }: Props) {
    const setErrorToast = useSetAtom(errorAtom);
    const { discardWorkOrders } = useActionProdevProjection();
    const drafts = row.work_orders.filter((wo) => wo.status === "DRAFT");
    if (drafts.length === 0) return null;

    const confirm = async () => {
        try {
            await discardWorkOrders.mutateAsync({
                id,
                body: { rows: drafts.map((wo) => ({ work_order_id: wo.id, expected_version: wo.version })) },
            });
        } catch (error) {
            setErrorToast({ message: toastMessage(error, "Gagal membuang draft Work Order") });
            // A 409 means the draft changed or got approved: reload and close. Another error keeps the dialog open.
            if (!(error instanceof ApiClientError && error.status === 409)) throw error;
            onConflict();
        }
    };

    return (
        <ConfirmDialog
            trigger={
                <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="text-destructive"
                    disabled={locked}
                    aria-label={`Buang draft ${row.sku}`}
                >
                    <Trash2 className="size-4" aria-hidden="true" />
                </Button>
            }
            title="Buang draft WO?"
            description="Draft WO yang dipilih akan dihapus."
            confirmLabel="Buang Draft"
            variant="destructive"
            isPending={discardWorkOrders.isPending}
            onConfirm={confirm}
        />
    );
}
