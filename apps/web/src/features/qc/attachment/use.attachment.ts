import { useMutation, type QueryKey } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import type { QueryQCAttachmentDownloadDTO, ResponseQCAttachmentDTO, ResponseQCAttachmentDownloadDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCAttachmentDocumentTypeDTO, QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";
import { qcIncomingKeys } from "../incoming/incoming.queries";
import { useQCMutation } from "../incoming/qc-mutation";
import { qcIssueKeys } from "../issue/issue.queries";
import { qcHandoverKeys } from "../handover/handover.queries";
import * as attachmentService from "./attachment.service";

// An attachment change raises the owner version: refresh the owner detail and its lists.
const OWNER_KEYS: Record<QCAttachmentOwnerTypeDTO, (slug: string) => QueryKey[]> = {
  INCOMING: (slug) => [qcIncomingKeys.lists(), qcIncomingKeys.detail(slug)],
  ISSUE: (slug) => [qcIssueKeys.lists(), qcIssueKeys.detail(slug)],
  HANDOVER: (slug) => [qcHandoverKeys.lists(), qcHandoverKeys.detail(slug)],
};

// The hook arguments (ownerType, ownerSlug) set the request path. The hook owns idempotency_key
// (see useQCMutation): a retry of the same selection keeps the first key. The selection id (FS10) is random
// per file choice, so the same file chosen again is a new payload. It is part of the key fingerprint only and
// never goes to the service or the wire.
export function useAttachmentUpload(ownerType: QCAttachmentOwnerTypeDTO, ownerSlug: string) {
  return useQCMutation<
    ResponseQCAttachmentDTO,
    { file: File; title: string; document_type?: QCAttachmentDocumentTypeDTO; expected_version: number; selection_id: string }
  >({
    mutationFn: ({ selection_id: _selectionId, ...variables }, idempotency_key) =>
      attachmentService.upload(ownerType, ownerSlug, { ...variables, idempotency_key }),
    invalidates: () => OWNER_KEYS[ownerType](ownerSlug),
    reloads: () => OWNER_KEYS[ownerType](ownerSlug),
  });
}

export function useAttachmentDelete(ownerType: QCAttachmentOwnerTypeDTO, ownerSlug: string) {
  return useQCMutation<ResponseQCAttachmentDTO, { attachment_slug: string; expected_version: number; reason: string }>({
    mutationFn: ({ attachment_slug, ...body }, idempotency_key) =>
      attachmentService.remove(ownerType, ownerSlug, attachment_slug, { ...body, idempotency_key }),
    invalidates: () => OWNER_KEYS[ownerType](ownerSlug),
    reloads: () => OWNER_KEYS[ownerType](ownerSlug),
  });
}

// A download changes no data, so it refreshes no cache. The caller opens the URL only after this
// check: the browser must never navigate to a javascript: or data: link. The signed URL carries a
// short-lived credential, so plain http: is accepted only on an http: page (local development).
export function useAttachmentDownload(ownerType: QCAttachmentOwnerTypeDTO, ownerSlug: string) {
  return useMutation<ResponseQCAttachmentDownloadDTO, ApiClientError, { attachment_slug: string; disposition?: QueryQCAttachmentDownloadDTO["disposition"] }>({
    mutationFn: async ({ attachment_slug, disposition }) => {
      const link = await attachmentService.download(ownerType, ownerSlug, attachment_slug, disposition);
      const { protocol } = new URL(link.url);
      const safe = protocol === "https:" || (protocol === "http:" && window.location.protocol === "http:");
      if (!safe) throw new ApiClientError(502, "Tautan unduhan lampiran tidak aman.");
      return link;
    },
  });
}
