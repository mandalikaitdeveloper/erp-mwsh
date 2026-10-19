import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import { issueService } from "./issue.service.js";
import { issueQueries } from "./issue.queries.js";
import { incomingQueries } from "../incoming/incoming.queries.js";
import type { RequestQCIssueDTO, ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";

type ListParams = Parameters<typeof issueService.list>[0];

export function useIssueList(params: ListParams) {
  return useQuery(issueQueries.list(params));
}

export function useIssueDetail(slug: string) {
  return useQuery(issueQueries.detail(slug));
}

export function useIssueCreate() {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCIssueDTO, ApiClientError, RequestQCIssueDTO>({
    mutationFn: (data: Parameters<typeof issueService.create>[0]) => issueService.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries(issueQueries.lists());
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}

export function useIssueReturn(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCIssueDTO, ApiClientError, Parameters<typeof issueService.return>[1]>({
    mutationFn: (data: Parameters<typeof issueService.return>[1]) => issueService.return(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(issueQueries.detail(slug));
      queryClient.invalidateQueries(issueQueries.lists());
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}

export function useIssueSettle(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCIssueDTO, ApiClientError, Parameters<typeof issueService.settle>[1]>({
    mutationFn: (data: Parameters<typeof issueService.settle>[1]) => issueService.settle(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(issueQueries.detail(slug));
      queryClient.invalidateQueries(issueQueries.lists());
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}

export function useIssueReverse(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<ResponseQCIssueDTO, ApiClientError, Parameters<typeof issueService.reverse>[1]>({
    mutationFn: (data: Parameters<typeof issueService.reverse>[1]) => issueService.reverse(slug, data),
    onSuccess: () => {
      queryClient.invalidateQueries(issueQueries.detail(slug));
      queryClient.invalidateQueries(issueQueries.lists());
      queryClient.invalidateQueries(incomingQueries.lists());
    },
  });
}
