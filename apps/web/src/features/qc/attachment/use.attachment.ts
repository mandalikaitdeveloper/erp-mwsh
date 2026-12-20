import { useMutation, type QueryKey } from "@tanstack/react-query";
import { isSafeFileUrl } from "@/lib/file-url";
import { ApiClientError } from "@/lib/api";
import type { QueryQCAttachmentDownloadDTO, ResponseQCAttachmentDTO, ResponseQCAttachmentDownloadDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCAttachmentDocumentTypeDTO, QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";
import { qcIncomingKeys } from "../incoming/incoming.queries";
import { useQCMutation } from "../incoming/qc-mutation";
import { qcIssueKeys } from "../issue/issue.queries";
import { qcPenyerahanKeys } from "../penyerahan/penyerahan.queries";
import * as attachmentService from "./attachment.service";

// An attachment change raises the owner version: refresh the owner detail and its lists.
const OWNER_KEYS: Record<QCAttachmentOwnerTypeDTO, (slug: string) => QueryKey[]> = {
  INCOMING: (slug) => [qcIncomingKeys.lists(), qcIncomingKeys.detail(slug)],
  ISSUE: (slug) => [qcIssueKeys.lists(), qcIssueKeys.detail(slug)],
  // The slug names the HOLD, and its Incoming is not known here.
  DECISION: () => [qcIncomingKeys.lists(), qcIncomingKeys.details(), qcPenyerahanKeys.lots()],
  COUNT: () => [qcIncomingKeys.lists(), qcIncomingKeys.details()],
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
// check of isSafeFileUrl.
export function useAttachmentDownload(ownerType: QCAttachmentOwnerTypeDTO, ownerSlug: string) {
  return useMutation<ResponseQCAttachmentDownloadDTO, ApiClientError, { attachment_slug: string; disposition?: QueryQCAttachmentDownloadDTO["disposition"] }>({
    mutationFn: async ({ attachment_slug, disposition }) => {
      const link = await attachmentService.download(ownerType, ownerSlug, attachment_slug, disposition);
      if (!isSafeFileUrl(link.url)) throw new ApiClientError(502, "Tautan unduhan lampiran tidak aman.");
      return link;
    },
  });
}
