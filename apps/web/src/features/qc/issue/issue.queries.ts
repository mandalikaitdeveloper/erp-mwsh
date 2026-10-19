import { queryOptions } from "@tanstack/react-query";
import { issueService } from "./issue.service.js";

type ListParams = Parameters<typeof issueService.list>[0];

export const issueQueries = {
  list: (params: ListParams) =>
    queryOptions({
      queryKey: ["qc_issue", "list", params],
      queryFn: () => issueService.list(params),
    }),

  detail: (slug: string) =>
    queryOptions({
      queryKey: ["qc_issue", slug],
      queryFn: () => issueService.detail(slug),
    }),

  lists: () => ({
    queryKey: ["qc_issue", "list"],
  }),
};
