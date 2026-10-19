import { apiFetch } from "@/lib/api";
import type { RequestQCHandoverDTO, ResponseQCHandoverDTO, ResponseQCHandoverPrintDataDTO } from "@erp/shared/qc/handover/handover.schema";
import type { QCVersionDTO, QCIdempotencyKeyDTO } from "@erp/shared/qc/incoming/incoming.schema";

export const handoverService = {
  async list(query: {
    page?: number;
    take?: number;
    search?: string;
    status?: string;
    incoming_slug?: string;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
  }): Promise<ResponseQCHandoverDTO> {
    return apiFetch("/qc/handover", { searchParams: query });
  },

  async detail(slug: string): Promise<ResponseQCHandoverDTO> {
    return apiFetch(`/qc/handover/${slug}`);
  },

  async create(data: RequestQCHandoverDTO): Promise<ResponseQCHandoverDTO> {
    return apiFetch("/qc/handover", { method: "POST", json: data });
  },

  async edit(
    slug: string,
    data: RequestQCHandoverDTO & { expected_version: QCVersionDTO }
  ): Promise<ResponseQCHandoverDTO> {
    return apiFetch(`/qc/handover/${slug}`, { method: "PATCH", json: data });
  },

  async submit(
    slug: string,
    data: { expected_version: QCVersionDTO; idempotency_key: QCIdempotencyKeyDTO }
  ): Promise<ResponseQCHandoverDTO> {
    return apiFetch(`/qc/handover/${slug}/submit`, { method: "POST", json: data });
  },

  async approveQC(
    slug: string,
    data: {
      expected_version: QCVersionDTO;
      decision: "APPROVED" | "REJECTED";
      reason?: string;
      idempotency_key: QCIdempotencyKeyDTO;
    }
  ): Promise<ResponseQCHandoverDTO> {
    return apiFetch(`/qc/handover/${slug}/approve-qc`, { method: "POST", json: data });
  },

  async approveRM(
    slug: string,
    data: {
      expected_version: QCVersionDTO;
      decision: "APPROVED" | "REJECTED";
      reason?: string;
      idempotency_key: QCIdempotencyKeyDTO;
    }
  ): Promise<ResponseQCHandoverDTO> {
    return apiFetch(`/qc/handover/${slug}/approve-rm`, { method: "POST", json: data });
  },

  async receive(
    slug: string,
    data: { expected_version: QCVersionDTO; idempotency_key: QCIdempotencyKeyDTO }
  ): Promise<ResponseQCHandoverDTO> {
    return apiFetch(`/qc/handover/${slug}/receive`, { method: "POST", json: data });
  },

  async cancel(
    slug: string,
    data: {
      expected_version: QCVersionDTO;
      reason: string;
      idempotency_key: QCIdempotencyKeyDTO;
    }
  ): Promise<ResponseQCHandoverDTO> {
    return apiFetch(`/qc/handover/${slug}/cancel`, { method: "POST", json: data });
  },

  async reverse(
    slug: string,
    data: {
      expected_version: QCVersionDTO;
      reason: string;
      idempotency_key: QCIdempotencyKeyDTO;
    }
  ): Promise<ResponseQCHandoverDTO> {
    return apiFetch(`/qc/handover/${slug}/reverse`, { method: "POST", json: data });
  },

  async printData(slug: string): Promise<ResponseQCHandoverPrintDataDTO> {
    return apiFetch(`/qc/handover/${slug}/print-data`);
  },
};
