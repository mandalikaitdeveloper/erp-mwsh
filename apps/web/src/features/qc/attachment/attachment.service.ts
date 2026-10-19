import { apiFetch } from "@/lib/api";
import type { ResponseQCAttachmentDTO, ResponseQCAttachmentDownloadDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCVersionDTO, QCIdempotencyKeyDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";

export const attachmentService = {
  async upload(data: {
    file: File;
    title: string;
    owner_type: QCAttachmentOwnerTypeDTO;
    owner_slug: string;
    expected_version: number;
    idempotency_key: QCIdempotencyKeyDTO;
  }): Promise<ResponseQCAttachmentDTO> {
    const formData = new FormData();
    formData.append("file", data.file);
    formData.append("title", data.title.substring(0, 120));
    formData.append("expected_version", data.expected_version.toString());
    formData.append("idempotency_key", data.idempotency_key);

    const endpoint = `/qc/attachment/${data.owner_type}/${data.owner_slug}`;
    return apiFetch(endpoint, { method: "POST", formData });
  },

  async download(owner_type: QCAttachmentOwnerTypeDTO, owner_slug: string, attachment_slug: string): Promise<ResponseQCAttachmentDownloadDTO> {
    return apiFetch(`/qc/attachment/${owner_type}/${owner_slug}/${attachment_slug}/download`);
  },

  async delete(
    owner_type: QCAttachmentOwnerTypeDTO,
    owner_slug: string,
    attachment_slug: string,
    data: {
      expected_version: QCVersionDTO;
      reason: string;
      idempotency_key: QCIdempotencyKeyDTO;
    }
  ): Promise<ResponseQCAttachmentDTO> {
    return apiFetch(`/qc/attachment/${owner_type}/${owner_slug}/${attachment_slug}`, { method: "DELETE", json: data });
  },
};
