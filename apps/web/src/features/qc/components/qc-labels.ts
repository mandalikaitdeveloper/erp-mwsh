import { z } from "zod";
import { QCAttachmentDocumentType } from "@erp/shared/enums";
import type { QCSamplingPlanNotApplicableDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCIssueReversalBlockedDTO } from "@erp/shared/qc/issue/issue.schema";
import type { QCPenyerahanLotStatusDTO, QCPenyerahanStatusDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import type {
  QCAttachmentDocumentTypeDTO,
  QCAuditEventTypeDTO,
  QCCountOutcomeDTO,
  QCFullInspectionCheckDTO,
  QCFullInspectionReasonDTO,
  QCIncomingCorrectionKindDTO,
  QCIncomingStatusDTO,
  QCIssueCorrectionKindDTO,
  QCIssuePurposeDTO,
  QCIssueStatusDTO,
  QCIssueTypeDTO,
  QCLotQualityStatusDTO,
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

export const INCOMING_STATUS: Record<QCIncomingStatusDTO, StatusLabel> = {
  AWAITING_RECEIPT: { label: "Menunggu Terima", tone: "neutral" },
  QUANTITY_CHECK: { label: "Cek Kuantitas", tone: "info" },
  QUALITY_CHECK: { label: "Cek Kualitas", tone: "warning" },
  INSPECTION_COMPLETED: { label: "Pemeriksaan Selesai", tone: "success" },
  CANCELLED: { label: "Dibatalkan", tone: "destructive" },
};

// The quality status of a lot (lot-release BR6). Its words are the ones of the BA, the labels, and the reports.
export const LOT_QUALITY_STATUS: Record<QCLotQualityStatusDTO, StatusLabel> = {
  HOLD: { label: "HOLD", tone: "warning" },
  RELEASE: { label: "RELEASE", tone: "success" },
  REJECT: { label: "ISSUE", tone: "destructive" },
};

// A lot of "Siap Diserahkan" (lot-release BR13, final-decision BR36).
export const PENYERAHAN_LOT_STATUS: Record<QCPenyerahanLotStatusDTO, StatusLabel> = {
  WAITING: { label: "Menunggu keputusan rilis", tone: "warning" },
  RELEASE: LOT_QUALITY_STATUS.RELEASE,
};

// A Penyerahan waits for its warehouse, and QC can take it back before and after the receipt (final-decision BR37 to BR40).
export const PENYERAHAN_STATUS: Record<QCPenyerahanStatusDTO, StatusLabel> = {
  SENT: { label: "Menunggu diterima gudang", tone: "warning" },
  RECEIVED: { label: "Diterima gudang", tone: "success" },
  REJECTED: { label: "Ditolak gudang", tone: "destructive" },
  CANCELLED: { label: "Dibatalkan", tone: "destructive" },
  REVERSED: { label: "Dibatalkan", tone: "destructive" },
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
  PRODEV: "Prodev",
};

// The peminta of a sample of "Keputusan Akhir" (final-decision BR16). A sample for QC has the purpose SAMPLING.
export const SAMPLE_PURPOSE: Record<QCIssuePurposeDTO, string> = { ...ISSUE_PURPOSE, SAMPLING: "QC" };

// The result of a quantity or a quality check (final-decision BR4, BR12).
export const CHECK_OUTCOME: Record<QCCountOutcomeDTO, string> = { RECHECK: "Cek ulang", HOLD: "Hold", RELEASED: "Release" };

// The full inspection of a HOLD, and the step of a lot that waits for its result (full-inspection ui.md → Work step of a lot).
export const FULL_INSPECTION_NAME: Record<QCFullInspectionCheckDTO, string> = { COUNT: "Hitung 100%", QUALITY: "Sortir 100%" };
export const FULL_INSPECTION_WAIT: Record<QCFullInspectionCheckDTO, StatusLabel> = {
  COUNT: { label: "Menunggu hitung 100%", tone: "warning" },
  QUALITY: { label: "Menunggu sortir", tone: "warning" },
};

// Why the server refuses the reversal of a Goods Issue (full-inspection A5). A decided lot blocks no reversal (special-test AC57), so
// only an active sort result has a text.
export const ISSUE_REVERSAL_BLOCKED: Record<QCIssueReversalBlockedDTO, string> = {
  LOT_SORTED: "Lot sudah disortir. Koreksi hasil sortir dulu.",
};

// Attachment document type (FU07): a new enum value fails typecheck here.
export const QC_DOCUMENT_TYPE: Record<QCAttachmentDocumentTypeDTO, string> = {
  DELIVERY_NOTE: "Surat Jalan",
  PACKING_LIST: "Packing List",
  OTHER: "Lainnya",
  BERITA_ACARA: "Berita Acara",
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

// A file of an Incoming. The Berita Acara belongs to a HOLD and has its own dialog (lot-inspection BR52).
export const QCIncomingDocumentTypeSchema = z.enum(QCAttachmentDocumentType, { error: "Tipe dokumen wajib dipilih" }).exclude(["BERITA_ACARA"], { error: "Tipe dokumen wajib dipilih" });
export const QC_INCOMING_DOCUMENT_TYPE_OPTIONS: ReadonlyArray<{ value: QCAttachmentDocumentTypeDTO; label: string }> =
  QCIncomingDocumentTypeSchema.options.map((value) => ({ value, label: QC_DOCUMENT_TYPE[value] }));

// The stock condition HOLD is an undecided quantity. "HOLD" names only a lot with an open HOLD (lot-inspection BR50).
export const CONDITION_LABEL: Record<"GOOD" | "HOLD" | "REJECT", string> = {
  GOOD: "GOOD",
  HOLD: "Belum diputuskan",
  REJECT: "ISSUE",
};

export const AUDIT_EVENT: Record<QCAuditEventTypeDTO, string> = {
  INCOMING_CREATED: "Kedatangan dicatat",
  INCOMING_UPDATED: "Kedatangan diubah",
  INCOMING_CANCELLED: "Kedatangan dibatalkan",
  INCOMING_RECEIVED: "Diterima di gudang QC",
  INCOMING_COUNTED: "Cek kuantitas",
  INCOMING_DECIDED: "Cek kualitas atau keputusan akhir",
  INCOMING_CORRECTED: "Koreksi",
  ISSUE_POSTED: "Pengeluaran diposting",
  ISSUE_RETURNED: "Pengembalian pinjaman",
  ISSUE_SETTLED: "Penyelesaian pinjaman",
  ISSUE_REVERSED: "Pengeluaran dibalik",
  ISSUE_RETURN_REVERSED: "Pengembalian dibalik",
  ISSUE_SETTLEMENT_REVERSED: "Penyelesaian dibalik",
  HANDOVER_CREATED: "Draft penyerahan dibuat",
  HANDOVER_REVISED: "Penyerahan direvisi",
  HANDOVER_SUBMITTED: "Diajukan untuk approval",
  HANDOVER_QC_APPROVED: "Disetujui Kepala QC",
  HANDOVER_RM_APPROVED: "Disetujui Kepala Gudang RM",
  HANDOVER_REJECTED: "Penyerahan ditolak",
  HANDOVER_CANCELLED: "Penyerahan dibatalkan",
  HANDOVER_RECEIVED: "Diterima gudang RM",
  HANDOVER_REVERSED: "Penyerahan dibalik",
  ATTACHMENT_ADDED: "Lampiran ditambahkan",
  ATTACHMENT_DELETED: "Lampiran dihapus",
  LOT_PLACE_DECIDED: "Lokasi stok lot ditetapkan",
  // The release flow is removed (BR5), but old audit rows keep these values in the contract enum.
  ISSUE_RELEASED: "Stok REJECT dilepas ke Good",
  ISSUE_RELEASE_REVERSED: "Pelepasan ke Good dibalik",
};
