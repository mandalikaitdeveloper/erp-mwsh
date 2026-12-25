import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { QueryProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";
import type { QueryProdevSignOffDTO, RequestProdevRevokeDTO, RequestProdevSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { useActionSignOffMutation } from "@/features/forecast/rm/sign-off/use.sign-off";
import { recommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { printHtmlInHost } from "@/lib/utils/print-host";
import { errorAtom } from "@/shared/store";
import { toastMessage } from "../prodev.errors";
import { projectionQueries } from "../projection.queries";
import { renderProdevRecommendationPrintHtml } from "../recommendation-print";
import { PRODEV_SIGN_OFF_KEY, prodevSignOffQueries } from "./sign-off.queries";
import * as signOffService from "./sign-off.service";

export const useProdevSignOff = (id: string | null, params: QueryProdevSignOffDTO | null) => useQuery(prodevSignOffQueries.view(id, params));

export const useActionProdevSignOff = (id: string) =>
    useActionSignOffMutation<RequestProdevSignOffDTO>(PRODEV_SIGN_OFF_KEY, (body) => signOffService.sign(id, body), "Rekomendasi ditandatangani");

export const useActionProdevRevokeSignOff = (id: string) =>
    useActionSignOffMutation<RequestProdevRevokeDTO>(PRODEV_SIGN_OFF_KEY, (body) => signOffService.revoke(id, body), "Tanda tangan dibatalkan");

export const useActionProdevApproverSignOff = (id: string) =>
    useActionSignOffMutation<RequestProdevSignOffDTO>(PRODEV_SIGN_OFF_KEY, (body) => signOffService.signApprover(id, body), "Rekomendasi diketahui");

export const useActionProdevApproverRevokeSignOff = (id: string) =>
    useActionSignOffMutation<RequestProdevRevokeDTO>(PRODEV_SIGN_OFF_KEY, (body) => signOffService.revokeApprover(id, body), "Tanda tangan approver dibatalkan");

// PRINT — the shown page of the Recommendation and a fresh sign-off, in the noopener print host (N8, L057).
// Both load together right before the print opens, so the presigned signature URLs are new.
// The host opens in the click task, before any await.
export function useActionProdevRecommendationPrint(id: string) {
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const busy = useRef(false);
    const [isPending, setPending] = useState(false);

    const printPdf = async (params: QueryProdevRecommendationDTO, period: QueryProdevSignOffDTO): Promise<void> => {
        if (busy.current) return;
        busy.current = true;
        setPending(true);
        try {
            await printHtmlInHost(async () => {
                // The unit read is the source of the boxes of a unit of the new flow; a legacy unit keeps its sign-off read (BR20, BR23, AC30).
                const readSource = async () => {
                    const unit = await qc.query({ ...recommendationQueries.unit({ kind: "PRODEV", key: id, ...period }), staleTime: 0 });
                    return unit.flow === "RECOMMENDATION" ? unit : qc.query({ ...prodevSignOffQueries.view(id, period), staleTime: 0 });
                };
                const [recommendation, source] = await Promise.all([
                    qc.query({ ...projectionQueries.recommendation(id, params), staleTime: 0 }),
                    readSource(),
                ]);
                // A search or a longer list than the page: the table holds part of the unit (F2).
                return renderProdevRecommendationPrintHtml(recommendation.items, period, source, Boolean(params.search) || params.priority !== undefined || recommendation.total > recommendation.items.length);
            });
        } catch (error) {
            setError({ message: toastMessage(error, "Gagal membuat laporan") });
        } finally {
            busy.current = false;
            setPending(false);
        }
    };
    return { printPdf, isPending };
}
