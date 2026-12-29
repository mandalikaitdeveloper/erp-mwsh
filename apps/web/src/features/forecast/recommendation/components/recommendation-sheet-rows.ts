import type {
    RecommendationUnitsFilterDTO,
    ResponseRecommendationUnitsDTO,
    ResponseRecommendationUnitsRowDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { APPROVAL_STAGE_LABELS } from "@/components/signature/unit-stage";
import { signedActionLimitReason } from "../recommendation-batch";
import { BLOCKER_CAUSE_TEXT } from "./blocker-text";
import { ACT_AS_REASON } from "./recommendation-unit-actions";
import type { ApproveEmptyRow, ApproveMonth, ApproveReadyRow } from "./recommendation-approve-dialog";
import type { ApproveNotReadyRow } from "./recommendation-approve-preview";

// The rules of the Sheet "Persetujuan Bulan" that need no React: the tabs, the enabled condition and the reason of each
// bulk button, and the split of a selection into the rows of the Setujui dialog (ui.md → Persetujuan Bulan, README AC9, AC61).

export type SheetRow = ResponseRecommendationUnitsRowDTO;
export type SheetCounts = ResponseRecommendationUnitsDTO["counts"];

export const SHEET_TABS: ReadonlyArray<{ label: string; filter: RecommendationUnitsFilterDTO; countKey: keyof SheetCounts; emptyText: string }> = [
    { label: "Semua", filter: "ALL", countKey: "all", emptyText: "Tidak ada unit" },
    { label: "Siap", filter: "READY", countKey: "ready", emptyText: "Tidak ada unit siap" },
    { label: "Kosong", filter: "EMPTY", countKey: "empty", emptyText: "Tidak ada unit kosong" },
    { label: "Belum Siap", filter: "NOT_READY", countKey: "not_ready", emptyText: "Tidak ada unit belum siap" },
    { label: "Selesai", filter: "DONE", countKey: "done", emptyText: "Belum ada unit selesai" },
];

export interface SheetBulkState {
    enabled: boolean;
    /** The `n` of the button label. */
    count: number;
    /** Set while the button is disabled (DS-G05, S4-R3-F10). */
    reason: string | null;
}

const PICK_FIRST = "Pilih unit dulu";

/** A new-flow unit with no WO of quantity above 0 that Konfirmasi Kosong can still confirm (BR14). Never a legacy or a confirmed unit. */
export const isConfirmableEmpty = (row: SheetRow): boolean =>
    row.flow === "RECOMMENDATION" && row.empty && (row.stage === "DRAFT" || row.stage === "REVISION_REQUIRED");

// Tolak sends the sign-off id of the level-1 row, so a unit with no maker row cannot be rejected from the Sheet.
export const isWaitingApproval = (row: SheetRow): boolean => row.flow === "RECOMMENDATION" && row.stage === "WAITING_APPROVAL" && row.maker_sign_off_id !== null;

const monthKey = ({ month, year }: ApproveMonth): string => `${year}-${month}`;

function confirmEmptyState(selected: readonly SheetRow[]): SheetBulkState {
    const qualifying = selected.filter(isConfirmableEmpty);
    if (selected.length === 0) return { enabled: false, count: 0, reason: PICK_FIRST };
    const empties = selected.filter((row) => row.empty);
    if (empties.length === 0) return { enabled: false, count: 0, reason: "Pilih unit kosong" };
    const newFlow = empties.filter((row) => row.flow === "RECOMMENDATION");
    if (newFlow.length === 0) return { enabled: false, count: 0, reason: "Unit lama diselesaikan di alur lama" };
    if (qualifying.length === 0) return { enabled: false, count: 0, reason: "Unit yang dipilih sudah terkonfirmasi kosong" };
    if (new Set(qualifying.map((row) => monthKey(row.unit))).size > 1) {
        return { enabled: false, count: qualifying.length, reason: "Konfirmasi Kosong hanya untuk satu bulan" };
    }
    return { enabled: true, count: qualifying.length, reason: null };
}

/**
 * The enabled condition and the reason of each bulk button (ui.md table "Enabled when"). The reason of Konfirmasi Kosong
 * follows the qualifying rows, not the selection. "Setujui Semua yang Siap" reads `counts.ready` and never the selection.
 */
export function sheetBulkStates({ selected, counts, actAs = false, responsive }: { responsive?: boolean; selected: readonly SheetRow[]; counts: SheetCounts | null; actAs?: boolean }): Record<"approve" | "reject" | "confirmEmpty" | "approveAll", SheetBulkState> {
    const readyCount = selected.filter((row) => row.ready).length;
    const waiting = selected.filter(isWaitingApproval);
    const rejectCount = waiting.length;
    const ready = counts?.ready ?? 0;
    // Tolak holds above the limits of the contract before a request leaves (R3-R1-F3, S15, S22).
    const rejectLimit = signedActionLimitReason(waiting);
    const confirmEmpty = confirmEmptyState(selected);
    const confirmEmptyLimit = confirmEmpty.enabled ? signedActionLimitReason(selected.filter(isConfirmableEmpty)) : null;
    const states = {
        approve: readyCount > 0
            ? { enabled: true, count: readyCount, reason: null }
            : { enabled: false, count: 0, reason: selected.length === 0 ? PICK_FIRST : "Pilih unit yang siap disetujui" },
        reject: rejectCount > 0
            ? { enabled: rejectLimit === null, count: rejectCount, reason: rejectLimit }
            : { enabled: false, count: 0, reason: selected.length === 0 ? PICK_FIRST : responsive ? "Pilih rekomendasi yang menunggu persetujuan" : "Pilih unit yang menunggu approval" },
        confirmEmpty: confirmEmptyLimit === null ? confirmEmpty : { ...confirmEmpty, enabled: false, reason: confirmEmptyLimit },
        // The counts of the months on screen are not read yet (a new month, or a failed read): the action waits (R3-R1-F4).
        approveAll: counts === null
            ? { enabled: false, count: 0, reason: "Memuat jumlah unit" }
            : ready > 0
                ? { enabled: true, count: ready, reason: null }
                : { enabled: false, count: 0, reason: "Tidak ada unit siap" },
    } satisfies Record<"approve" | "reject" | "confirmEmpty" | "approveAll", SheetBulkState>;
    // An act-as session denies the four signed actions for every role; the list stays readable (R3-R1-F1, BR19).
    return actAs
        ? {
            approve: { ...states.approve, enabled: false, reason: ACT_AS_REASON },
            reject: { ...states.reject, enabled: false, reason: ACT_AS_REASON },
            confirmEmpty: { ...states.confirmEmpty, enabled: false, reason: ACT_AS_REASON },
            approveAll: { ...states.approveAll, enabled: false, reason: ACT_AS_REASON },
        }
        : states;
}

/** The cause that names a row that the approve would not send: its first blocker, or its stage when the server sent none. */
export function sheetRowCause(row: SheetRow, responsive = false): string {
    const blocker = row.blockers[0];
    if (blocker) return BLOCKER_CAUSE_TEXT[blocker.cause];
    if (row.flow === "LEGACY") return BLOCKER_CAUSE_TEXT.LEGACY;
    switch (row.stage) {
        case "DRAFT": return BLOCKER_CAUSE_TEXT.NOT_SUBMITTED;
        case "REVISION_REQUIRED": return BLOCKER_CAUSE_TEXT.REVISION_REQUIRED;
        case "CONFIRMED_EMPTY": return "Sudah dikonfirmasi kosong";
        default: return responsive && row.stage === "WAITING_APPROVAL" ? "Menunggu Persetujuan" : `Tahap ${APPROVAL_STAGE_LABELS[row.stage]}`;
    }
}

/**
 * Splits a selection for the Setujui dialog (AC9): the ready rows are sent as `SIGNED`, the confirmable empty units wait behind
 * the box "Konfirmasi juga n unit kosong" (`EMPTY`), and every other row is named with its cause and never sent (BR8).
 * The values are those of the rows at this moment: the dialog freezes them (L461).
 */
export function sheetApproveRows(selected: readonly SheetRow[], responsive = false): { ready: ApproveReadyRow[]; empty: ApproveEmptyRow[]; notReady: ApproveNotReadyRow[] } {
    const ready: ApproveReadyRow[] = [];
    const empty: ApproveEmptyRow[] = [];
    const notReady: ApproveNotReadyRow[] = [];
    for (const row of selected) {
        const common = { unit: row.unit, label: row.label, fingerprint: row.fingerprint, work_order_count: row.work_order_count };
        if (row.ready && row.maker_sign_off_id !== null) {
            ready.push({ ...common, maker_sign_off_id: row.maker_sign_off_id, lifecycle_id: row.lifecycle_id });
        } else if (isConfirmableEmpty(row)) {
            empty.push({ ...common, lifecycle_id: row.lifecycle_id });
        } else {
            notReady.push({ label: row.label, cause: sheetRowCause(row, responsive), month: { month: row.unit.month, year: row.unit.year } });
        }
    }
    return { ready, empty, notReady };
}

/** The months that the filter "Bulan" offers: the read month of the screen and the 11 after it (up to 12, README C10). */
export function sheetMonthOptions(read: ApproveMonth): ApproveMonth[] {
    return Array.from({ length: 12 }, (_, index) => {
        const zeroBased = read.month - 1 + index;
        return { month: (zeroBased % 12) + 1, year: read.year + Math.floor(zeroBased / 12) };
        // The contract accepts the years 2000 to 2100 only: a later month would be refused (FF05, R3-R1-F9).
    }).filter(({ year }) => year <= RECOMMENDATION_MAX_YEAR);
}

const RECOMMENDATION_MAX_YEAR = 2100;
