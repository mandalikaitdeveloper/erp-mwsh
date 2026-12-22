import { queryOptions } from "@tanstack/react-query";
import type { QCSamplingPlanPurposeDTO, QueryQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError } from "@/lib/api";
import * as incomingDecisionService from "./incoming-decision.service";
import * as incomingService from "./incoming.service";

// Contract §13 key root: qc.incoming. Mutations invalidate by these prefixes.
export const qcIncomingKeys = {
  all: ["qc.incoming"] as const,
  lists: () => [...qcIncomingKeys.all, "list"] as const,
  list: (query: Partial<QueryQCIncomingDTO>) => [...qcIncomingKeys.lists(), query] as const,
  details: () => [...qcIncomingKeys.all, "detail"] as const,
  detail: (slug: string) => [...qcIncomingKeys.details(), slug] as const,
  scopedDetail: (slug: string, scope: string) => [...qcIncomingKeys.detail(slug), scope] as const,
  // Under the scoped detail: a scope change, a decision, and a default move retire it with the detail. The purpose splits
  // the visual and the special plans of one version (special-test BR5).
  samplingPlans: (slug: string, scope: string, standard: string, purpose: QCSamplingPlanPurposeDTO = "VISUAL") =>
    [...qcIncomingKeys.scopedDetail(slug, scope), "sampling-plans", purpose, standard] as const,
  // Under the scoped detail: the link ends with the session of its reader.
  defectPhoto: (slug: string, scope: string, photoSlug: string) =>
    [...qcIncomingKeys.scopedDetail(slug, scope), "defect-photos", photoSlug] as const,
  decisionPhotos: (slug: string, scope: string, decisionSlug: string) =>
    [...qcIncomingKeys.scopedDetail(slug, scope), "decision-photos", decisionSlug] as const,
  // Under the scoped detail: a scope change reads again (AB30). The date part is null after the receipt (stored date).
  internalBatchSuggestion: (slug: string, scope: string, receivedOn: string | undefined) =>
    [...qcIncomingKeys.scopedDetail(slug, scope), "internal-batch-suggestion", receivedOn ?? null] as const,
  // Under the scoped detail, and new for each print.
  signedPrint: (slug: string, scope: string) => [...qcIncomingKeys.scopedDetail(slug, scope), "signed-print", crypto.randomUUID()] as const,
  destinationWarehouses: () => [...qcIncomingKeys.all, "destination-warehouses"] as const,
};

// A read of one session scope. Cancellation belongs to this read even when its grants later return.
async function scopedRead<T>(scope: string, currentScope: () => string, signal: AbortSignal, read: (isCurrent: () => boolean) => Promise<T>): Promise<T> {
  const isCurrent = () => !signal.aborted && scope !== "" && currentScope() === scope;
  const assertCurrent = () => {
    if (!isCurrent()) throw new ApiClientError(401, "Identitas sesi berubah. Muat ulang halaman.");
  };
  assertCurrent();
  const result = await read(isCurrent);
  assertCurrent();
  return result;
}

export const incomingQueries = {
  list: (query: Partial<QueryQCIncomingDTO>) =>
    queryOptions({
      queryKey: qcIncomingKeys.list(query),
      queryFn: () => incomingService.list(query),
    }),
  destinationWarehouses: () =>
    queryOptions({
      queryKey: qcIncomingKeys.destinationWarehouses(),
      queryFn: () => incomingService.destinationWarehouses(),
    }),
  detail: (slug: string, scope: string, currentScope: () => string) =>
    queryOptions({
      queryKey: qcIncomingKeys.scopedDetail(slug, scope),
      queryFn: ({ signal }) => scopedRead(scope, currentScope, signal, (isCurrent) => incomingService.detail(slug, isCurrent)),
    }),
  /**
   * The detail for one print that QC signs: a BA or the inspection form. It is not the read of the page: a print never joins a read from
   * before a save, a refresh of the page that cancels its own read gives no print the older detail, and a failed print does not hide the
   * page (form-templates BR5).
   */
  signedPrint: (slug: string, scope: string, currentScope: () => string) =>
    queryOptions({
      queryKey: qcIncomingKeys.signedPrint(slug, scope),
      queryFn: ({ signal }) => scopedRead(scope, currentScope, signal, (isCurrent) => incomingService.detail(slug, isCurrent)),
      staleTime: 0,
      gcTime: 0,
    }),
  samplingPlans: (slug: string, standard: string, scope: string, currentScope: () => string, purpose: QCSamplingPlanPurposeDTO = "VISUAL") =>
    queryOptions({
      queryKey: qcIncomingKeys.samplingPlans(slug, scope, standard, purpose),
      // The visual read sends no purpose: the server default, as before the special test.
      queryFn: ({ signal }) => scopedRead(scope, currentScope, signal, (isCurrent) => purpose === "VISUAL"
        ? incomingDecisionService.samplingPlans(slug, standard, isCurrent)
        : incomingDecisionService.samplingPlans(slug, standard, isCurrent, purpose)),
    }),
  // The suggestion reserves nothing and another Incoming can take it, so each dialog open reads it again (BR58, BR59).
  internalBatchSuggestion: (slug: string, receivedOn: string | undefined, scope: string, currentScope: () => string) =>
    queryOptions({
      queryKey: qcIncomingKeys.internalBatchSuggestion(slug, scope, receivedOn),
      queryFn: ({ signal }) =>
        scopedRead(scope, currentScope, signal, (isCurrent) => incomingService.internalBatchSuggestion(slug, receivedOn, isCurrent)),
      staleTime: 0,
    }),
  // The link ends after a few minutes, so each open reads a new one.
  defectPhoto: (slug: string, photoSlug: string, scope: string, currentScope: () => string) =>
    queryOptions({
      queryKey: qcIncomingKeys.defectPhoto(slug, scope, photoSlug),
      queryFn: ({ signal }) =>
        scopedRead(scope, currentScope, signal, (isCurrent) => incomingDecisionService.defectPhotoLink(slug, photoSlug, isCurrent)),
      staleTime: 0,
      gcTime: 0,
    }),
  // Every photo of one decision for the BA print (final-decision BR52). The links end after a few minutes, so each print reads new ones.
  decisionPhotos: (slug: string, decisionSlug: string, scope: string, currentScope: () => string) =>
    queryOptions({
      queryKey: qcIncomingKeys.decisionPhotos(slug, scope, decisionSlug),
      queryFn: ({ signal }) =>
        scopedRead(scope, currentScope, signal, (isCurrent) => incomingDecisionService.decisionPhotoLinks(slug, decisionSlug, isCurrent)),
      staleTime: 0,
      gcTime: 0,
    }),
};
