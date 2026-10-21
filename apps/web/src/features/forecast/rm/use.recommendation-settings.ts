import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type {
    RequestRmRecommendationSettingDTO,
    ResponseRmRecommendationSettingDTO,
} from "@erp/shared/forecast/rm/recommendation-settings.schema";
import type { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { forecastRmKeys } from "./rm.queries";
import * as recommendationSettingsService from "./recommendation-settings.service";

export const RM_PLANNING_GROUP_LABELS: Record<RmPlanningGroupDTO, string> = {
    FFO: "FFO",
    FP_IMPORT: "FP Import",
    FP_LOCAL: "FP Local",
    TESTER: "Kertas Tester",
};

/* ─── ACTION ────────────────────────────────────────────────────────────── */

export function useActionRmRecommendationSetting() {
    const client = useQueryClient();
    const notify = useSetAtom(notificationAtom);
    const error = useSetAtom(errorAtom);
    return useMutation<
        ResponseRmRecommendationSettingDTO,
        ApiClientError,
        { group: RmPlanningGroupDTO } & RequestRmRecommendationSettingDTO
    >({
        mutationKey: ["forecast-rm", "settings", "update"],
        mutationFn: ({ group, ...body }) => recommendationSettingsService.update(group, body),
        onSuccess: async (data) => {
            // Patch the cache first so the dropdowns show the saved value at
            // once; the saved horizons then change the periods of every
            // recommendation list, bulk-material scope and report, so the whole
            // namespace (minus run polling) refetches.
            client.setQueryData<ResponseRmRecommendationSettingDTO[]>(
                forecastRmKeys.recommendationSettings(),
                (rows) => rows?.map((row) => (row.group === data.group ? data : row)),
            );
            await client.invalidateQueries({
                predicate: (query) => query.queryKey[0] === forecastRmKeys.all[0] && query.queryKey[1] !== "run",
                type: "all",
            });
            notify({
                title: "Horizon rekomendasi",
                message: `Horizon ${RM_PLANNING_GROUP_LABELS[data.group]} disimpan: kebutuhan ${data.need_horizon} bulan, Open PO ${data.open_po_months} bulan. Berlaku untuk semua user.`,
            });
        },
        onError: (err) => error({ message: err.message || "Gagal menyimpan horizon rekomendasi" }),
    });
}
