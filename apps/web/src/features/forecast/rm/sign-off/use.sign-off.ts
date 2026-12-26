import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type {
    QueryRmSignOffDTO,
    RequestRmRevokeDTO,
    RequestRmSignOffDTO,
    ResponseSignOffDTO,
} from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { ApiClientError } from "@/lib/api";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { invalidateRecommendationReads } from "@/features/forecast/recommendation/recommendation.queries";
import { errorAtom, notificationAtom } from "@/shared/store";
import { useRefreshAfterLegacyClosed } from "../use.recommendation-work-order";
import { RM_SIGN_OFF_KEY, rmSignOffQueries } from "./sign-off.queries";
import * as signOffService from "./sign-off.service";
import { isLegacyClosed, isSignOffStale, signOffErrorMessage } from "./sign-off.errors";

// 1. READ — a null input gates the query (skipToken).
export const useRmSignOff = (params: QueryRmSignOffDTO | null) => useQuery(rmSignOffQueries.view(params));

// 2. ACTION — sign and revoke. Both refetch the view of their unit.
// A stale conflict keeps the sign dialog open with its own Alert, so it sets no global error
// and does not refetch: the "Muat ulang" button does (ui.md → Sign dialog).
// Exported for the Discontinue and Prodev sign-off hooks (FA03 allows another feature's hooks); `rootKey` is the query root to refetch.
export function useActionSignOffMutation<TRequest>(
    rootKey: string,
    mutationFn: (body: TRequest) => Promise<ResponseSignOffDTO>,
    successMessage: string,
) {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const refreshAfterLegacyClosed = useRefreshAfterLegacyClosed();

    return useMutation<ResponseSignOffDTO, ApiClientError, TRequest>({
        mutationFn,
        onSuccess: () => {
            setNotif({ title: "Tanda Tangan", message: successMessage });
            void qc.invalidateQueries({ queryKey: [rootKey], type: "all" });
            // A stage change shows or hides Work Orders and the unit rows of the candidates (BR24), and moves the stage
            // and the blockers of the Recommendation unit (T19, PD1).
            void qc.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" });
            void invalidateRecommendationReads(qc);
        },
        onError: (error) => {
            if (isSignOffStale(error)) return;
            setError({ message: signOffErrorMessage(error) });
            void qc.invalidateQueries({ queryKey: [rootKey], type: "all" });
            void qc.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" });
            // A legacy unit that finished after the screen loaded (BR27): read again what the token may open, no retry (T91).
            if (isLegacyClosed(error)) refreshAfterLegacyClosed();
        },
    });
}

export const useActionRmSignOff = () =>
    useActionSignOffMutation<RequestRmSignOffDTO>(RM_SIGN_OFF_KEY, signOffService.signRm, "Rekomendasi ditandatangani");
export const useActionRmRevokeSignOff = () =>
    useActionSignOffMutation<RequestRmRevokeDTO>(RM_SIGN_OFF_KEY, signOffService.revokeRm, "Tanda tangan dibatalkan");

export const useActionRmApproverSignOff = () =>
    useActionSignOffMutation<RequestRmSignOffDTO>(RM_SIGN_OFF_KEY, signOffService.signRmApprover, "Rekomendasi diketahui");
export const useActionRmApproverRevokeSignOff = () =>
    useActionSignOffMutation<RequestRmRevokeDTO>(RM_SIGN_OFF_KEY, signOffService.revokeRmApprover, "Tanda tangan approver dibatalkan");
