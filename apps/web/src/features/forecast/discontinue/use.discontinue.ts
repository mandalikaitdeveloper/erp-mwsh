import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type {
    QueryDiscontinueFgDTO,
    QueryDiscontinuePeriodDTO,
    RequestDiscontinueAnchorSaveDTO,
    ResponseDiscontinueAnchorResetDTO,
    ResponseDiscontinueFgDTO,
} from "@erp/shared/forecast/discontinue/discontinue.schema";
import type { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { DISCONTINUE_KEY, discontinueQueries } from "./discontinue.queries";
import * as discontinueService from "./discontinue.service";

// 1. READ — a null input keeps the query idle (inactive tab, no FG chosen)
export const useDiscontinueFg = (params: QueryDiscontinueFgDTO | null) => useQuery(discontinueQueries.fgList(params));

export const useDiscontinueLoss = (fgSlug: string | null, period: QueryDiscontinuePeriodDTO) =>
    useQuery(discontinueQueries.loss(fgSlug, period));

// 2. WRITE — anchor upsert. The dialog maps field errors with handleApiFormError.
export function useFormDiscontinueAnchor() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const save = useMutation<ResponseDiscontinueFgDTO, ApiClientError, RequestDiscontinueAnchorSaveDTO>({
        mutationKey: [DISCONTINUE_KEY, "anchor", "save"],
        mutationFn: (body) => discontinueService.saveAnchor(body),
        onSuccess: () => {
            setNotif({ title: "Anchor Discontinue", message: "Anchor berhasil disimpan" });
            void qc.invalidateQueries({ queryKey: [DISCONTINUE_KEY], type: "all" });
        },
    });
    return { save };
}

// 3. ACTION — anchor reset (hard delete on the server)
export function useActionDiscontinueAnchorReset() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    return useMutation<ResponseDiscontinueAnchorResetDTO, ApiClientError, { fgSlug: string; period: QueryDiscontinuePeriodDTO }>({
        mutationKey: [DISCONTINUE_KEY, "anchor", "reset"],
        mutationFn: ({ fgSlug, period }) => discontinueService.resetAnchor(fgSlug, period),
        onSuccess: () => {
            setNotif({ title: "Anchor Discontinue", message: "Anchor berhasil direset" });
            void qc.invalidateQueries({ queryKey: [DISCONTINUE_KEY], type: "all" });
        },
        onError: (error) => setError({ message: error.message || "Gagal mereset anchor" }),
    });
}
