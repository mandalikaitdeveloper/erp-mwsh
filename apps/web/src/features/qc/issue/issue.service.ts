import { apiFetch } from "@/lib/api";
import type { RequestQCIssueDTO, ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import type { QCVersionDTO, QCIdempotencyKeyDTO } from "@erp/shared/qc/incoming/incoming.schema";

export const issueService = {
  async list(query: {
    page?: number;
    take?: number;
    search?: string;
    status?: string;
    type?: string;
    incoming_slug?: string;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
  }): Promise<ResponseQCIssueDTO> {
    return apiFetch("/qc/issue", { searchParams: query });
  },

  async detail(slug: string): Promise<ResponseQCIssueDTO> {
    return apiFetch(`/qc/issue/${slug}`);
  },

  async create(data: RequestQCIssueDTO): Promise<ResponseQCIssueDTO> {
    return apiFetch("/qc/issue", { method: "POST", json: data });
  },

  async return(
    slug: string,
    data: RequestQCIssueDTO & {
      expected_version: QCVersionDTO;
      return_items: Array<{
        issue_item_slug: string;
        expected_lot_version: QCVersionDTO;
        qty: number;
      }>;
    }
  ): Promise<ResponseQCIssueDTO> {
    return apiFetch(`/qc/issue/${slug}/returns`, { method: "POST", json: data });
  },

  async settle(
    slug: string,
    data: RequestQCIssueDTO & {
      expected_version: QCVersionDTO;
      settlement_items: Array<{
        issue_item_slug: string;
        expected_lot_version: QCVersionDTO;
        qty: number;
      }>;
      reason: string;
    }
  ): Promise<ResponseQCIssueDTO> {
    return apiFetch(`/qc/issue/${slug}/settlements`, { method: "POST", json: data });
  },

  async reverse(
    slug: string,
    data: {
      expected_version: QCVersionDTO;
      reason: string;
      idempotency_key: QCIdempotencyKeyDTO;
    }
  ): Promise<ResponseQCIssueDTO> {
    return apiFetch(`/qc/issue/${slug}/reverse`, { method: "POST", json: data });
  },

  async reverseReturn(
    slug: string,
    eventSlug: string,
    data: {
      expected_version: QCVersionDTO;
      reason: string;
      idempotency_key: QCIdempotencyKeyDTO;
    }
  ): Promise<ResponseQCIssueDTO> {
    return apiFetch(`/qc/issue/${slug}/returns/${eventSlug}/reverse`, { method: "POST", json: data });
  },

  async reverseSettle(
    slug: string,
    eventSlug: string,
    data: {
      expected_version: QCVersionDTO;
      reason: string;
      idempotency_key: QCIdempotencyKeyDTO;
    }
  ): Promise<ResponseQCIssueDTO> {
    return apiFetch(`/qc/issue/${slug}/settlements/${eventSlug}/reverse`, { method: "POST", json: data });
  },
};
