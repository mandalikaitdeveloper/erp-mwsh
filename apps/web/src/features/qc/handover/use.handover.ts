import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import { handoverService } from "./handover.service.js";
import { handoverQueries } from "./handover.queries.js";
import { incomingQueries } from "../incoming/incoming.queries.js";
import type { RequestQCHandoverDTO, ResponseQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";

type ListParams = Parameters<typeof handoverService.list>[0];

export function useHandoverList(params: ListParams) {
  return useQuery(handoverQueries.list(params));
}

export function useHandoverDetail(slug: string) {
  return useQuery(handoverQueries.detail(slug));
}

export function useHandoverPrintData(slug: string) {
  return useQuery(handoverQueries.printData(slug));
}

export function useHandoverCreate() {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCHandoverDTO, ApiClientError, RequestQCHandoverDTO>({
    mutationFn: (data: Parameters<typeof handoverService.create>[0]) => handoverService.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries(handoverQueries.lists());
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}

export function useHandoverEdit(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCHandoverDTO, ApiClientError, Parameters<typeof handoverService.edit>[1]>({
    mutationFn: (data: Parameters<typeof handoverService.edit>[1]) => handoverService.edit(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(handoverQueries.detail(slug));
      queryClient.invalidateQueries(handoverQueries.lists());
    },
  });
}

export function useHandoverSubmit(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCHandoverDTO, ApiClientError, Parameters<typeof handoverService.submit>[1]>({
    mutationFn: (data: Parameters<typeof handoverService.submit>[1]) => handoverService.submit(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(handoverQueries.detail(slug));
      queryClient.invalidateQueries(handoverQueries.lists());
    },
  });
}

export function useHandoverApproveQC(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCHandoverDTO, ApiClientError, Parameters<typeof handoverService.approveQC>[1]>({
    mutationFn: (data: Parameters<typeof handoverService.approveQC>[1]) => handoverService.approveQC(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(handoverQueries.detail(slug));
      queryClient.invalidateQueries(handoverQueries.lists());
    },
  });
}

export function useHandoverApproveRM(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCHandoverDTO, ApiClientError, Parameters<typeof handoverService.approveRM>[1]>({
    mutationFn: (data: Parameters<typeof handoverService.approveRM>[1]) => handoverService.approveRM(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(handoverQueries.detail(slug));
      queryClient.invalidateQueries(handoverQueries.lists());
    },
  });
}

export function useHandoverReceive(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCHandoverDTO, ApiClientError, Parameters<typeof handoverService.receive>[1]>({
    mutationFn: (data: Parameters<typeof handoverService.receive>[1]) => handoverService.receive(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(handoverQueries.detail(slug));
      queryClient.invalidateQueries(handoverQueries.lists());
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}

export function useHandoverCancel(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCHandoverDTO, ApiClientError, Parameters<typeof handoverService.cancel>[1]>({
    mutationFn: (data: Parameters<typeof handoverService.cancel>[1]) => handoverService.cancel(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(handoverQueries.detail(slug));
      queryClient.invalidateQueries(handoverQueries.lists());
    },
  });
}

export function useHandoverReverse(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCHandoverDTO, ApiClientError, Parameters<typeof handoverService.reverse>[1]>({
    mutationFn: (data: Parameters<typeof handoverService.reverse>[1]) => handoverService.reverse(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(handoverQueries.detail(slug));
      queryClient.invalidateQueries(handoverQueries.lists());
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}
