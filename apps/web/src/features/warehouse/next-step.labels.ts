import { WAREHOUSE_ROLE_LABELS } from "@erp/shared/rbac/warehouse-roles";
import type {
  WarehouseNextStepCodeEnumDTO,
  WarehouseNextStepDTO,
  WarehouseNextStepRoleEnumDTO,
} from "@erp/shared/warehouse/next-step.schema";

// Wire role of a next step → Indonesian label. `staff` and `head` reuse the Role editor labels.
const NEXT_STEP_ROLE_LABELS: Record<WarehouseNextStepRoleEnumDTO, string> = {
  staff: WAREHOUSE_ROLE_LABELS.staff,
  head: WAREHOUSE_ROLE_LABELS.head,
  pic: "PJ",
};

// Final status of a transfer or an opname, shown in the card "Menunggu" when no step is open.
export type NextStepFinal =
  | { status: "COMPLETED" }
  | { status: "POSTED" }
  | { status: "CANCELLED"; kind: "TRANSFER" | "OPNAME"; reason: string | null };

// Noun phrase of each step code, used in the card line and in the NO_PERMISSION reason.
// The DTO label keeps the action name for the list column "Langkah Berikutnya".
const STEP_PHRASE_TEXT: Record<WarehouseNextStepCodeEnumDTO, string> = {
  SUBMIT: "Pengajuan draf",
  PREPARE: "Penyiapan barang",
  REQUEST_SEND: "Pengajuan persetujuan kirim",
  APPROVE_SEND: "Persetujuan kirim",
  SEND: "Pengiriman barang",
  RECEIVE: "Pencatatan penerimaan",
  APPROVE_RECEIPT: "Persetujuan penerimaan",
  APPROVE_LOSS: "Persetujuan kehilangan",
  CONFIRM_RETURN: "Konfirmasi retur",
  START: "Mulai hitung",
  COUNT: "Penghitungan",
  POST: "Posting hasil",
  DECIDE: "Approval",
};

// Reason of a step the actor cannot take, for ACTOR_RULE: the rule text of each step code.
// Codes without an actor rule in flow.md → Next steps keep a generic text.
const ACTOR_RULE_TEXT: Record<WarehouseNextStepCodeEnumDTO, string> = {
  SUBMIT: "Hanya pembuat transfer ini yang bisa mengajukan draf.",
  PREPARE: "Anda tidak bisa mengambil langkah ini.",
  REQUEST_SEND: "Anda tidak bisa mengambil langkah ini.",
  APPROVE_SEND: "Anda ikut menyiapkan transfer ini. Persetujuan kirim dilakukan oleh pengguna lain.",
  SEND: "Anda tidak bisa mengambil langkah ini.",
  RECEIVE: "Anda tidak bisa mengambil langkah ini.",
  APPROVE_RECEIPT: "Anda ikut mencatat penerimaan ini. Persetujuan penerimaan dilakukan oleh pengguna lain.",
  APPROVE_LOSS:
    "Anda mencatat kehilangan ini atau ikut mencatat penerimaan transfer ini. Persetujuan kehilangan dilakukan oleh pengguna lain.",
  CONFIRM_RETURN: "Anda tidak bisa mengambil langkah ini.",
  START: "Hanya PJ opname ini yang bisa memulai hitungan.",
  COUNT: "Hanya PJ opname ini yang bisa mengisi hitungan.",
  POST: "Hanya PJ opname ini yang bisa memposting hasil.",
  DECIDE: "Anda PJ opname ini. Persetujuan dilakukan oleh pengguna lain.",
};

// "Peran Gudang" part of the card line: "oleh Kepala Gudang" or "oleh PJ: <nama>".
export const nextStepPeranText = (step: WarehouseNextStepDTO): string =>
  step.role === "pic" ? `oleh ${NEXT_STEP_ROLE_LABELS.pic}: ${step.pic_name ?? ""}` : `oleh ${NEXT_STEP_ROLE_LABELS[step.role]}`;

// One line of the card "Menunggu": "Menunggu: <label> oleh <peran> · <gudang>".
export const nextStepLineText = (step: WarehouseNextStepDTO): string =>
  `Menunggu: ${STEP_PHRASE_TEXT[step.code]} ${nextStepPeranText(step)} · ${step.warehouse.name}`;

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

// Reason text when the actor cannot take the step (ui.md → Reason line, NOT_YET from flow.md).
// `scheduledOn` is the formatted date of the opname; only NOT_YET uses it.
export const nextStepReasonText = (step: WarehouseNextStepDTO, scheduledOn?: string | null): string | null => {
  switch (step.reason) {
    case null:
      return null;
    case "NO_PERMISSION":
      return `Anda tidak punya izin ${lowerFirst(STEP_PHRASE_TEXT[step.code])}.`;
    case "OUT_OF_SCOPE":
      return `Gudang ${step.warehouse.name} di luar akses Anda.`;
    case "ACTOR_RULE":
      return ACTOR_RULE_TEXT[step.code];
    case "NOT_YET":
      return `Dijadwalkan ${scheduledOn ?? ""}, PJ ${step.pic_name ?? ""}.`;
    case "WAREHOUSE_FROZEN":
      return `Gudang ${step.warehouse.name} sedang stock opname.`;
    case "BOOKING_SHORTAGE":
      return "Stok kurang setelah stock opname.";
  }
};

// Final status text (ui.md → States).
export const nextStepFinalText = (final: NextStepFinal): string => {
  switch (final.status) {
    case "COMPLETED":
      return "Transfer selesai.";
    case "POSTED":
      return "Stock opname diposting.";
    case "CANCELLED": {
      const documentName = final.kind === "TRANSFER" ? "Transfer" : "Stock opname";
      return final.reason ? `${documentName} dibatalkan: ${final.reason}.` : `${documentName} dibatalkan.`;
    }
  }
};
