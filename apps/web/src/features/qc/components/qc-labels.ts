import { QCAttachmentDocumentType } from "@erp/shared/enums";
import type { QCSamplingPlanNotApplicableDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type {
  QCAttachmentDocumentTypeDTO,
  QCAuditEventTypeDTO,
  QCFullInspectionReasonDTO,
  QCIncomingCorrectionKindDTO,
  QCIncomingStatusDTO,
  QCIssueCorrectionKindDTO,
  QCIssuePurposeDTO,
  QCIssueStatusDTO,
  QCIssueTypeDTO,
  QCPenyerahanStatusDTO,
} from "@erp/shared/enums";

// Badge tones map to semantic tokens in QCStatusBadge.
export type QCTone = "neutral" | "info" | "warning" | "success" | "destructive";
type StatusLabel = { label: string; tone: QCTone };

const SAMPLING_PLAN_REASON: Record<Exclude<QCSamplingPlanNotApplicableDTO["reason"], "UNIT_NOT_PCS">, string> = {
  QTY_NOT_WHOLE: "Qty lot PCS bukan bilangan bulat",
  QTY_ABOVE_LIMIT: "Qty lot di luar batas hitung",
  NO_ACTIVE_STANDARD: "Standar sampling belum berlaku",
};

export function samplingPlanReason(plan: QCSamplingPlanNotApplicableDTO): string {
  if (plan.reason === "UNIT_NOT_PCS") return plan.unit ? `Satuan ${plan.unit}` : "Satuan kosong";
  return SAMPLING_PLAN_REASON[plan.reason];
}

export const FULL_INSPECTION_REASON: Record<QCFullInspectionReasonDTO, string> = {
  LIMIT: "Inspeksi penuh: lot tidak melebihi batas inspeksi penuh.",
  LOT_NOT_ABOVE_SAMPLE: "Inspeksi penuh: lot tidak lebih besar dari n sel.",
};

// Penyerahan (S4-2): a DRAFT is made by the system; a posted document can be reversed once.
export const PENYERAHAN_STATUS: Record<QCPenyerahanStatusDTO, StatusLabel> = {
  DRAFT: { label: "Belum diajukan", tone: "neutral" },
  POSTED: { label: "Diajukan", tone: "success" },
  REVERSED: { label: "Dibalik", tone: "destructive" },
};

export const INCOMING_STATUS: Record<QCIncomingStatusDTO, StatusLabel> = {
  AWAITING_RECEIPT: { label: "Menunggu Terima", tone: "neutral" },
  QUANTITY_CHECK: { label: "Hitung Kuantitas", tone: "info" },
  QUALITY_CHECK: { label: "Cek Kualitas", tone: "warning" },
  INSPECTION_COMPLETED: { label: "Pemeriksaan Selesai", tone: "success" },
  CANCELLED: { label: "Dibatalkan", tone: "destructive" },
};

export const ISSUE_STATUS: Record<QCIssueStatusDTO, StatusLabel> = {
  POSTED: { label: "Diposting", tone: "info" },
  PARTIALLY_RETURNED: { label: "Kembali Sebagian", tone: "warning" },
  RETURNED: { label: "Kembali", tone: "success" },
  SETTLED: { label: "Diselesaikan", tone: "success" },
  REVERSED: { label: "Dibalik", tone: "destructive" },
};

export const ISSUE_TYPE: Record<QCIssueTypeDTO, string> = {
  CONSUMPTION: "Pemakaian Permanen",
  LOAN: "Pinjaman",
};

export const ISSUE_PURPOSE: Record<QCIssuePurposeDTO, string> = {
  SAMPLING: "Sampling",
  CUSTOMS: "Bea Cukai",
  OTHER: "Lainnya",
};

// Attachment document type (FU07): a new enum value fails typecheck here.
export const QC_DOCUMENT_TYPE: Record<QCAttachmentDocumentTypeDTO, string> = {
  SURAT_JALAN: "Surat Jalan",
  PACKING_LIST: "Packing List",
  OTHER: "Lainnya",
};

export const QC_INCOMING_CORRECTION_KIND: Record<QCIncomingCorrectionKindDTO, string> = {
  RECEIVE: "penerimaan",
  COUNT: "hitung",
  DECISION: "keputusan",
};

export const QC_ISSUE_CORRECTION_KIND: Record<QCIssueCorrectionKindDTO, string> = {
  ISSUE: "pengeluaran",
  RETURN: "pengembalian",
  SETTLEMENT: "penyelesaian",
};

export const QC_INCOMING_DOCUMENT_TYPE_OPTIONS: ReadonlyArray<{ value: QCAttachmentDocumentTypeDTO; label: string }> =
  QCAttachmentDocumentType.map((value) => ({ value, label: QC_DOCUMENT_TYPE[value] }));

export const CONDITION_LABEL: Record<"GOOD" | "HOLD" | "REJECT", string> = {
  GOOD: "GOOD",
  HOLD: "HOLD",
  REJECT: "REJECT",
};

export const AUDIT_EVENT: Record<QCAuditEventTypeDTO, string> = {
  INCOMING_CREATED: "Kedatangan dicatat",
  INCOMING_UPDATED: "Kedatangan diubah",
  INCOMING_CANCELLED: "Kedatangan dibatalkan",
  INCOMING_RECEIVED: "Diterima di gudang QC",
  INCOMING_COUNTED: "Hitung kuantitas",
  INCOMING_DECIDED: "Keputusan kualitas",
  INCOMING_CORRECTED: "Koreksi",
  ISSUE_POSTED: "Pengeluaran diposting",
  ISSUE_RETURNED: "Pengembalian pinjaman",
  ISSUE_SETTLED: "Penyelesaian pinjaman",
  ISSUE_REVERSED: "Pengeluaran dibalik",
  ISSUE_RETURN_REVERSED: "Pengembalian dibalik",
  ISSUE_SETTLEMENT_REVERSED: "Penyelesaian dibalik",
  ISSUE_RELEASED: "Stok REJECT dilepas ke Good",
  ISSUE_RELEASE_REVERSED: "Pelepasan ke Good dibalik",
  HANDOVER_CREATED: "Draft penyerahan dibuat",
  HANDOVER_REVISED: "Penyerahan direvisi",
  HANDOVER_SUBMITTED: "Diajukan untuk approval",
  HANDOVER_QC_APPROVED: "Disetujui Kepala QC",
  HANDOVER_RM_APPROVED: "Disetujui Kepala Gudang RM",
  HANDOVER_REJECTED: "Penyerahan ditolak",
  HANDOVER_CANCELLED: "Penyerahan dibatalkan",
  PENYERAHAN_POSTED: "Penyerahan ke gudang utama diajukan",
  PENYERAHAN_REVERSED: "Penyerahan ke gudang utama dibalik",
  HANDOVER_RECEIVED: "Diterima gudang RM",
  HANDOVER_REVERSED: "Penyerahan dibalik",
  ATTACHMENT_ADDED: "Lampiran ditambahkan",
  ATTACHMENT_DELETED: "Lampiran dihapus",
};
