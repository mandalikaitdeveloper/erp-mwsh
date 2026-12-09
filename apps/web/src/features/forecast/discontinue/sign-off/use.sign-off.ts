import { useQuery } from "@tanstack/react-query";
import type {
    QueryDiscontinueSignOffDTO,
    RequestDiscontinueRevokeDTO,
    RequestDiscontinueSignOffDTO,
} from "@erp/shared/forecast/sign-off/sign-off.schema";
import { useActionSignOffMutation } from "@/features/forecast/rm/sign-off/use.sign-off";
import { DISCONTINUE_SIGN_OFF_KEY, discontinueSignOffQueries } from "./sign-off.queries";
import * as signOffService from "./sign-off.service";

export const useDiscontinueSignOff = (params: QueryDiscontinueSignOffDTO | null) => useQuery(discontinueSignOffQueries.view(params));

export const useActionDiscontinueSignOff = () =>
    useActionSignOffMutation<RequestDiscontinueSignOffDTO>(DISCONTINUE_SIGN_OFF_KEY, signOffService.signDiscontinue, "Rekomendasi ditandatangani");
export const useActionDiscontinueRevokeSignOff = () =>
    useActionSignOffMutation<RequestDiscontinueRevokeDTO>(DISCONTINUE_SIGN_OFF_KEY, signOffService.revokeDiscontinue, "Tanda tangan dibatalkan");

export const useActionDiscontinueApproverSignOff = () =>
    useActionSignOffMutation<RequestDiscontinueSignOffDTO>(DISCONTINUE_SIGN_OFF_KEY, signOffService.signDiscontinueApprover, "Rekomendasi diketahui");
export const useActionDiscontinueApproverRevokeSignOff = () =>
    useActionSignOffMutation<RequestDiscontinueRevokeDTO>(DISCONTINUE_SIGN_OFF_KEY, signOffService.revokeDiscontinueApprover, "Tanda tangan approver dibatalkan");
