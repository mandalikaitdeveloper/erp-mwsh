import type { QueryForecastRmDTO, ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useForecastRmBulkMaterials } from "../use.rm";
import { BulkMaterialDialog, type RmBulkAction } from "./bulk-material-dialog";

export function BulkHorizonMaterialDialog({ query, onClose, onChoose }: {
    query: QueryForecastRmDTO;
    onClose: () => void;
    onChoose: (rows: ResponseForecastRmDTO[], action: RmBulkAction) => void;
}) {
    const materials = useForecastRmBulkMaterials(query);
    return <BulkMaterialDialog action="horizon" fullScope rows={materials.data ?? []}
        isLoading={materials.isPending || materials.isFetching} isError={materials.isError}
        onRetry={() => void materials.refetch()} onClose={onClose} onChoose={onChoose} />;
}
