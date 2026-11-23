import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type {
    QueryDiscontinueSignOffDTO,
    QueryRmSignOffDTO,
    RequestDiscontinueRevokeDTO,
    RequestDiscontinueSignOffDTO,
    RequestRmRevokeDTO,
    RequestRmSignOffDTO,
    ResponseSignOffDTO,
} from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { SIGN_OFF_KEY, signOffQueries } from "./sign-off.queries";
import * as signOffService from "./sign-off.service";
import { isSignOffStale, signOffErrorMessage } from "./sign-off.errors";

// 1. READ — a null input gates the query (skipToken).
export const useRmSignOff = (params: QueryRmSignOffDTO | null) => useQuery(signOffQueries.rm(params));
export const useDiscontinueSignOff = (params: QueryDiscontinueSignOffDTO | null) => useQuery(signOffQueries.discontinue(params));

// 2. ACTION — sign and revoke. Both refetch the view of their unit.
// A stale conflict keeps the sign dialog open with its own Alert, so it sets no global error
// and does not refetch: the "Muat ulang" button does (ui.md → Sign dialog).
// Exported for the Prodev sign-off hooks (FA03 allows another feature's hooks); `rootKey` is the query root to refetch.
export function useActionSignOffMutation<TRequest>(
    rootKey: string,
    mutationFn: (body: TRequest) => Promise<ResponseSignOffDTO>,
    successMessage: string,
) {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    return useMutation<ResponseSignOffDTO, ApiClientError, TRequest>({
        mutationFn,
        onSuccess: () => {
            setNotif({ title: "Tanda Tangan", message: successMessage });
            void qc.invalidateQueries({ queryKey: [rootKey], type: "all" });
        },
        onError: (error) => {
            if (isSignOffStale(error)) return;
            setError({ message: signOffErrorMessage(error) });
            void qc.invalidateQueries({ queryKey: [rootKey], type: "all" });
        },
    });
}

export const useActionRmSignOff = () =>
    useActionSignOffMutation<RequestRmSignOffDTO>(SIGN_OFF_KEY, signOffService.signRm, "Rekomendasi ditandatangani");
export const useActionRmRevokeSignOff = () =>
    useActionSignOffMutation<RequestRmRevokeDTO>(SIGN_OFF_KEY, signOffService.revokeRm, "Tanda tangan dibatalkan");
export const useActionDiscontinueSignOff = () =>
    useActionSignOffMutation<RequestDiscontinueSignOffDTO>(SIGN_OFF_KEY, signOffService.signDiscontinue, "Rekomendasi ditandatangani");
export const useActionDiscontinueRevokeSignOff = () =>
    useActionSignOffMutation<RequestDiscontinueRevokeDTO>(SIGN_OFF_KEY, signOffService.revokeDiscontinue, "Tanda tangan dibatalkan");
