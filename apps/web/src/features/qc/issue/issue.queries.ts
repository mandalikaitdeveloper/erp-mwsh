import { queryOptions } from "@tanstack/react-query";
import type { QueryQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import * as issueService from "./issue.service";

// Contract §13 key root: qc.issue. Mutations invalidate by these prefixes.
export const qcIssueKeys = {
  all: ["qc.issue"] as const,
  lists: () => [...qcIssueKeys.all, "list"] as const,
  list: (query: Partial<QueryQCIssueDTO>) => [...qcIssueKeys.lists(), query] as const,
  details: () => [...qcIssueKeys.all, "detail"] as const,
  detail: (slug: string) => [...qcIssueKeys.details(), slug] as const,
};

export const issueQueries = {
  list: (query: Partial<QueryQCIssueDTO>) =>
    queryOptions({
      queryKey: qcIssueKeys.list(query),
      queryFn: () => issueService.list(query),
    }),
  detail: (slug: string) =>
    queryOptions({
      queryKey: qcIssueKeys.detail(slug),
      queryFn: () => issueService.detail(slug),
    }),
};
