import { apiFetch } from "@/lib/api";
import {
  ResponseQCAttachmentDownloadSchema,
  ResponseQCAttachmentSchema,
  type RequestQCAttachmentDTO,
  type QueryQCAttachmentDownloadDTO,
  type ResponseQCAttachmentDTO,
  type ResponseQCAttachmentDownloadDTO,
} from "@erp/shared/qc/attachment/attachment.schema";
import type { QCAttachmentDocumentTypeDTO, QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";
import { parseQCResponse } from "../incoming/qc-response";

const BASE = "/qc/attachment";
const INVALID = "Respons lampiran QC tidak valid. Coba lagi.";
// Contract maximum of RequestQCAttachmentSchema.title (after trim).
const TITLE_MAX = 120;

const path = (ownerType: QCAttachmentOwnerTypeDTO, ownerSlug: string, ...rest: string[]): string =>
  [BASE, ownerType, ownerSlug, ...rest].map((part, index) => (index === 0 ? part : encodeURIComponent(part))).join("/");

// The owner goes in the path; the strict multipart fields are file, title, document_type (owner INCOMING
// requires it; ISSUE sends none), expected_version, idempotency_key, and keeps_opening_version ("Unggah BA" only).
export const upload = async (
  ownerType: QCAttachmentOwnerTypeDTO,
  ownerSlug: string,
  data: {
    file: File;
    title: string;
    document_type?: QCAttachmentDocumentTypeDTO;
    expected_version: number;
    idempotency_key: RequestQCAttachmentDTO["idempotency_key"];
    keeps_opening_version?: boolean;
  },
  // A command hook passes it: a lost answer then is an ApiOutcomeUnknownError, so the hook keeps the attempt (FS12).
  isCurrent?: () => boolean,
): Promise<ResponseQCAttachmentDTO> => {
  const formData = new FormData();
  formData.append("file", data.file);
  formData.append("title", data.title.trim().slice(0, TITLE_MAX));
  if (data.document_type) formData.append("document_type", data.document_type);
  formData.append("expected_version", String(data.expected_version));
  formData.append("idempotency_key", data.idempotency_key);
  if (data.keeps_opening_version) formData.append("keeps_opening_version", "true");
  const res = await apiFetch<unknown>(path(ownerType, ownerSlug), { method: "POST", formData, ...(isCurrent && { isCurrent, throwOnUnknownOutcome: true }) });
  return parseQCResponse(ResponseQCAttachmentSchema, res, INVALID);
};

export const download = async (
  ownerType: QCAttachmentOwnerTypeDTO,
  ownerSlug: string,
  attachmentSlug: string,
  disposition: QueryQCAttachmentDownloadDTO["disposition"] = "inline",
): Promise<ResponseQCAttachmentDownloadDTO> =>
  parseQCResponse(
    ResponseQCAttachmentDownloadSchema,
    await apiFetch<unknown>(path(ownerType, ownerSlug, attachmentSlug, "download"), { searchParams: { disposition } }),
    INVALID,
  );

export const remove = async (
  ownerType: QCAttachmentOwnerTypeDTO,
  ownerSlug: string,
  attachmentSlug: string,
  body: { expected_version: number; idempotency_key: RequestQCAttachmentDTO["idempotency_key"]; reason: string },
): Promise<ResponseQCAttachmentDTO> =>
  parseQCResponse(
    ResponseQCAttachmentSchema,
    await apiFetch<unknown>(path(ownerType, ownerSlug, attachmentSlug), { method: "DELETE", json: body }),
    INVALID,
  );
