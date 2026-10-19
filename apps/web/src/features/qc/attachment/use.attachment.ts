import type { QueryKey } from "@tanstack/react-query";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";
import type { QCIdempotencyKeyDTO } from "@erp/shared/qc/incoming/incoming.schema";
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

// The hook owner (ownerType, ownerSlug) sets the request path. owner_type and owner_slug in the
// variables stay for the current callers only; the hook does not read them.
// A retry of the same file keeps the first idempotency key, also when the caller proposes a new one.
export function useAttachmentUpload(ownerType: QCAttachmentOwnerTypeDTO, ownerSlug: string) {
  return useQCMutation<
    ResponseQCAttachmentDTO,
    {
      file: File;
      title: string;
      owner_type: QCAttachmentOwnerTypeDTO;
      owner_slug: string;
      expected_version: number;
      idempotency_key: QCIdempotencyKeyDTO;
    }
  >({
    mutationFn: ({ file, title, expected_version }, idempotency_key) =>
      attachmentService.upload(ownerType, ownerSlug, { file, title, expected_version, idempotency_key }),
    fingerprint: ({ file, title, expected_version }) => ({ ownerType, ownerSlug, file, title, expected_version }),
    proposedKey: (variables) => variables.idempotency_key,
    invalidates: () => OWNER_KEYS[ownerType](ownerSlug),
    reloads: () => OWNER_KEYS[ownerType](ownerSlug),
  });
}

export function useAttachmentDelete(ownerType: QCAttachmentOwnerTypeDTO, ownerSlug: string) {
  return useQCMutation<
    ResponseQCAttachmentDTO,
    {
      attachment_slug: string;
      data: {
        expected_version: number;
        idempotency_key: QCIdempotencyKeyDTO;
        reason: string;
      };
    }
  >({
    mutationFn: ({ attachment_slug, data }, idempotency_key) =>
      attachmentService.remove(ownerType, ownerSlug, attachment_slug, { ...data, idempotency_key }),
    fingerprint: ({ attachment_slug, data }) => ({ ownerType, ownerSlug, attachment_slug, expected_version: data.expected_version, reason: data.reason }),
    proposedKey: (variables) => variables.data.idempotency_key,
    invalidates: () => OWNER_KEYS[ownerType](ownerSlug),
    reloads: () => OWNER_KEYS[ownerType](ownerSlug),
  });
}
