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

// removed in T30 with the candidates feature
export const useActionDiscontinueApproverSignOff = () =>
    useActionSignOffMutation<RequestDiscontinueSignOffDTO>(DISCONTINUE_SIGN_OFF_KEY, signOffService.signDiscontinueApprover, "Rekomendasi diketahui");
// removed in T30 with the candidates feature
export const useActionDiscontinueApproverRevokeSignOff = () =>
    useActionSignOffMutation<RequestDiscontinueRevokeDTO>(DISCONTINUE_SIGN_OFF_KEY, signOffService.revokeDiscontinueApprover, "Tanda tangan approver dibatalkan");
