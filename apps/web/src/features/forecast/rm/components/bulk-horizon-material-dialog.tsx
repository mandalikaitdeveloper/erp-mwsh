import type { QueryForecastRmDTO, ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useForecastRmBulkMaterials } from "../use.rm";
import { BulkMaterialDialog, type RmBulkAction } from "./bulk-material-dialog";

/** Full-scope picker (all pages of the active filter) for horizon and hide/show. */
export function BulkHorizonMaterialDialog({ action = "horizon", query, onClose, onChoose }: {
    action?: Exclude<RmBulkAction, "reset">;
    query: QueryForecastRmDTO;
    onClose: () => void;
    onChoose: (rows: ResponseForecastRmDTO[], action: RmBulkAction) => void;
}) {
    const materials = useForecastRmBulkMaterials(query);
    const rows = (materials.data ?? []).filter(row => action === "hide" ? row.planning?.hidden_at === null
        : action === "show" ? row.planning?.hidden_at != null : true);
    return <BulkMaterialDialog action={action} fullScope rows={rows}
        isLoading={materials.isPending || materials.isFetching} isError={materials.isError}
        onRetry={() => void materials.refetch()} onClose={onClose} onChoose={onChoose} />;
}
