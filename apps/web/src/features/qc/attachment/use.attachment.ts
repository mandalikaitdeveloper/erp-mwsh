import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import { attachmentService } from "./attachment.service.js";
import { incomingQueries } from "../incoming/incoming.queries.js";
import { issueQueries } from "../issue/issue.queries.js";
import { handoverQueries } from "../handover/handover.queries.js";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCIdempotencyKeyDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";

export function useAttachmentUpload(ownerType: QCAttachmentOwnerTypeDTO, ownerSlug: string) {
  const queryClient = useQueryClient();
  return useMutation<
    ResponseQCAttachmentDTO,
    ApiClientError,
    {
      file: File;
      title: string;
      owner_type: QCAttachmentOwnerTypeDTO;
      owner_slug: string;
      expected_version: number;
      idempotency_key: QCIdempotencyKeyDTO;
    }
  >({
    mutationFn: (data) => attachmentService.upload(data),
    onSuccess: () => {
      if (ownerType === "INCOMING") {
        queryClient.invalidateQueries(incomingQueries.detail(ownerSlug));
      } else if (ownerType === "ISSUE") {
        queryClient.invalidateQueries(issueQueries.detail(ownerSlug));
      } else if (ownerType === "HANDOVER") {
        queryClient.invalidateQueries(handoverQueries.detail(ownerSlug));
      }
    },
  });
}

export function useAttachmentDelete(ownerType: QCAttachmentOwnerTypeDTO, ownerSlug: string) {
  const queryClient = useQueryClient();
  return useMutation<
    ResponseQCAttachmentDTO,
    ApiClientError,
    {
      attachment_slug: string;
      data: {
        expected_version: number;
        idempotency_key: QCIdempotencyKeyDTO;
        reason: string;
      };
    }
  >({
    mutationFn: (args) => attachmentService.delete(ownerType, ownerSlug, args.attachment_slug, args.data),
    onSuccess: () => {
      if (ownerType === "INCOMING") {
        queryClient.invalidateQueries(incomingQueries.detail(ownerSlug));
      } else if (ownerType === "ISSUE") {
        queryClient.invalidateQueries(issueQueries.detail(ownerSlug));
      } else if (ownerType === "HANDOVER") {
        queryClient.invalidateQueries(handoverQueries.detail(ownerSlug));
      }
    },
  });
}
