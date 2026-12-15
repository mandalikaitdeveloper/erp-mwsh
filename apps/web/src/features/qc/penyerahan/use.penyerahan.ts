import { skipToken, useQuery } from "@tanstack/react-query";
import type {
  QueryQCPenyerahanDTO,
  RequestQCPenyerahanReverseDTO,
  RequestQCPenyerahanSubmitDTO,
  ResponseQCPenyerahanDTO,
} from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { qcIncomingKeys } from "../incoming/incoming.queries";
import { useQCMutation } from "../incoming/qc-mutation";
import { penyerahanQueries, qcPenyerahanKeys } from "./penyerahan.queries";
import * as penyerahanService from "./penyerahan.service";

// The hook owns idempotency_key (see useQCMutation): one key per payload, kept for a retry, new after a success.
type Vars<T> = Omit<T, "idempotency_key">;

// A submit or a reverse changes the document, the list rows, the print data, and the incoming detail (penyerahan[] and
// the remaining GOOD of its lots).
const own = (slug: string) => [qcPenyerahanKeys.lists(), qcPenyerahanKeys.detail(slug), qcPenyerahanKeys.printData(slug), qcIncomingKeys.all];
// A 409 reloads the document so the next attempt sends the current version.
const reloadOwn = (slug: string) => [qcPenyerahanKeys.lists(), qcPenyerahanKeys.detail(slug), qcPenyerahanKeys.printData(slug)];

export function usePenyerahanList(query: Partial<Omit<QueryQCPenyerahanDTO, "take">>) {
  return useQuery(penyerahanQueries.list(query));
}

// skipToken (not enabled) also blocks a manual refetch without a slug.
export function usePenyerahanDetail(slug: string | undefined) {
  return useQuery({
    ...penyerahanQueries.detail(slug ?? ""),
    queryFn: slug ? penyerahanQueries.detail(slug).queryFn : skipToken,
  });
}

export function usePenyerahanPrintData(slug: string | undefined) {
  return useQuery({
    ...penyerahanQueries.printData(slug ?? ""),
    queryFn: slug ? penyerahanQueries.printData(slug).queryFn : skipToken,
  });
}

export function useActionSubmitPenyerahan(slug: string) {
  return useQCMutation<ResponseQCPenyerahanDTO, Vars<RequestQCPenyerahanSubmitDTO>>({
    mutationFn: (body, idempotency_key) => penyerahanService.submit(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => reloadOwn(slug),
  });
}

export function useActionReversePenyerahan(slug: string) {
  return useQCMutation<ResponseQCPenyerahanDTO, Vars<RequestQCPenyerahanReverseDTO>>({
    mutationFn: (body, idempotency_key) => penyerahanService.reverse(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => reloadOwn(slug),
  });
}
