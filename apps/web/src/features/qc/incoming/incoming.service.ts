import { apiFetch } from "@/lib/api";
import type {
  RequestQCIncomingDTO,
  ResponseQCIncomingDTO,
  QCVersionDTO,
  QCIdempotencyKeyDTO,
} from "@erp/shared/qc/incoming/incoming.schema";

export const incomingService = {
  async list(query: {
    page?: number;
    take?: number;
    search?: string;
    status?: string;
    po_slug?: string;
    qc_warehouse_slug?: string;
    destination_warehouse_slug?: string;
    dateFrom?: string;
    dateTo?: string;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
  }): Promise<ResponseQCIncomingDTO> {
    return apiFetch("/qc/incoming", { searchParams: query });
  },

  async detail(slug: string): Promise<ResponseQCIncomingDTO> {
    return apiFetch(`/qc/incoming/${slug}`);
  },

  async create(data: RequestQCIncomingDTO): Promise<ResponseQCIncomingDTO> {
    return apiFetch("/qc/incoming", { method: "POST", json: data });
  },

  async edit(slug: string, data: RequestQCIncomingDTO & { expected_version: QCVersionDTO }): Promise<ResponseQCIncomingDTO> {
    return apiFetch(`/qc/incoming/${slug}`, { method: "PATCH", json: data });
  },

  async receive(
    slug: string,
    data: RequestQCIncomingDTO & {
      expected_version: QCVersionDTO;
      items: Array<{ po_item_slug: string; received_qty: number; over_receipt_reason?: string }>;
    }
  ): Promise<ResponseQCIncomingDTO> {
    return apiFetch(`/qc/incoming/${slug}/receive`, { method: "POST", json: data });
  },

  async count(
    slug: string,
    data: RequestQCIncomingDTO & {
      expected_version: QCVersionDTO;
      count_items: Array<{
        lot_slug: string;
        expected_lot_version: QCVersionDTO;
        matches_sj: boolean;
        actual_qty?: number;
        reason?: string;
        over_receipt_reason?: string;
      }>;
    }
  ): Promise<ResponseQCIncomingDTO> {
    return apiFetch(`/qc/incoming/${slug}/counts`, { method: "POST", json: data });
  },

  async decide(
    slug: string,
    data: RequestQCIncomingDTO & {
      expected_version: QCVersionDTO;
      decision_items: Array<{
        lot_slug: string;
        expected_lot_version: QCVersionDTO;
        good_qty: number;
        reject_qty: number;
        reason?: string;
        notes?: string;
      }>;
    }
  ): Promise<ResponseQCIncomingDTO> {
    return apiFetch(`/qc/incoming/${slug}/decisions`, { method: "POST", json: data });
  },

  async correct(
    slug: string,
    data: RequestQCIncomingDTO & {
      expected_version: QCVersionDTO;
      correction_kind: "RECEIVE" | "COUNT" | "DECISION";
      source_event_slug: string;
      reason: string;
    }
  ): Promise<ResponseQCIncomingDTO> {
    return apiFetch(`/qc/incoming/${slug}/corrections`, { method: "POST", json: data });
  },

  async cancel(
    slug: string,
    data: {
      expected_version: QCVersionDTO;
      reason: string;
      idempotency_key: QCIdempotencyKeyDTO;
    }
  ): Promise<ResponseQCIncomingDTO> {
    return apiFetch(`/qc/incoming/${slug}/cancel`, { method: "POST", json: data });
  },
};
