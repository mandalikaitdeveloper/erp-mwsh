import { useQuery } from "@tanstack/react-query";
import type { QueryProdevSignOffDTO, RequestProdevRevokeDTO, RequestProdevSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { useActionSignOffMutation } from "@/features/forecast/sign-off/use.sign-off";
import { PRODEV_SIGN_OFF_KEY, prodevSignOffQueries } from "./sign-off.queries";
import * as signOffService from "./sign-off.service";

export const useProdevSignOff = (id: string | null, params: QueryProdevSignOffDTO | null) => useQuery(prodevSignOffQueries.view(id, params));

export const useActionProdevSignOff = (id: string) =>
    useActionSignOffMutation<RequestProdevSignOffDTO>(PRODEV_SIGN_OFF_KEY, (body) => signOffService.sign(id, body), "Rekomendasi ditandatangani");

export const useActionProdevRevokeSignOff = (id: string) =>
    useActionSignOffMutation<RequestProdevRevokeDTO>(PRODEV_SIGN_OFF_KEY, (body) => signOffService.revoke(id, body), "Tanda tangan dibatalkan");
