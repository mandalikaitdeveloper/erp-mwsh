import { QC_ATTACHMENT_MAX_BYTES, QC_ATTACHMENT_MIME_TYPES } from "@erp/shared/qc/attachment/attachment.schema";

export const QC_ATTACHMENT_ACCEPT = QC_ATTACHMENT_MIME_TYPES.join(",");
const SUPPORTED: readonly string[] = QC_ATTACHMENT_MIME_TYPES;

// Client-side UX check only; the server re-validates size, MIME and magic bytes.
export function validateQCAttachmentFile(file: File): string | null {
  if (file.size === 0) return "File kosong";
  if (file.size > QC_ATTACHMENT_MAX_BYTES) return "Ukuran maksimal 50 MB";
  if (!SUPPORTED.includes(file.type)) return "Format harus PDF, JPEG, PNG, atau WebP";
  return null;
}

export function defaultQCAttachmentTitle(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  return base.trim().slice(0, 120);
}

export function formatFileSize(bytes: number): string {
  const units = ["B", "KB", "MB"] as const;
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toLocaleString("id-ID", { maximumFractionDigits: 1 })} ${units[unit]}`;
}
