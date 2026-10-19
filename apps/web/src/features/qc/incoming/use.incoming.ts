import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import { incomingService } from "./incoming.service.js";
import { incomingQueries } from "./incoming.queries.js";
import { issueQueries } from "../issue/issue.queries.js";
import { handoverQueries } from "../handover/handover.queries.js";
import type { RequestQCIncomingDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";

type ListParams = Parameters<typeof incomingService.list>[0];

export function useIncomingList(params: ListParams) {
  return useQuery(incomingQueries.list(params));
}

export function useIncomingDetail(slug: string) {
  return useQuery(incomingQueries.detail(slug));
}

export function useIncomingCreate() {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCIncomingDTO, ApiClientError, RequestQCIncomingDTO>({
    mutationFn: (data: Parameters<typeof incomingService.create>[0]) => incomingService.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}

export function useIncomingEdit(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCIncomingDTO, ApiClientError, Parameters<typeof incomingService.edit>[1]>({
    mutationFn: (data: Parameters<typeof incomingService.edit>[1]) => incomingService.edit(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(incomingQueries.detail(slug));
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}

export function useIncomingReceive(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCIncomingDTO, ApiClientError, Parameters<typeof incomingService.receive>[1]>({
    mutationFn: (data: Parameters<typeof incomingService.receive>[1]) => incomingService.receive(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(incomingQueries.detail(slug));
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}

export function useIncomingCount(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCIncomingDTO, ApiClientError, Parameters<typeof incomingService.count>[1]>({
    mutationFn: (data: Parameters<typeof incomingService.count>[1]) => incomingService.count(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(incomingQueries.detail(slug));
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}

export function useIncomingDecide(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCIncomingDTO, ApiClientError, Parameters<typeof incomingService.decide>[1]>({
    mutationFn: (data: Parameters<typeof incomingService.decide>[1]) => incomingService.decide(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(incomingQueries.detail(slug));
      queryClient.invalidateQueries(incomingQueries.lists());
      queryClient.invalidateQueries(handoverQueries.lists());
    },
  });
}

export function useIncomingCorrect(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCIncomingDTO, ApiClientError, Parameters<typeof incomingService.correct>[1]>({
    mutationFn: (data: Parameters<typeof incomingService.correct>[1]) => incomingService.correct(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(incomingQueries.detail(slug));
      queryClient.invalidateQueries(incomingQueries.lists());
      queryClient.invalidateQueries(issueQueries.lists());
    },
  });
}

export function useIncomingCancel(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCIncomingDTO, ApiClientError, Parameters<typeof incomingService.cancel>[1]>({
    mutationFn: (data: Parameters<typeof incomingService.cancel>[1]) => incomingService.cancel(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(incomingQueries.detail(slug));
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}
