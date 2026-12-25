import type {
    RecommendationBlockerActionDTO,
    RecommendationBlockerCauseDTO,
    RecommendationBlockerDTO,
    RecommendationBlockerOwnerDTO,
    RecommendationItemRowCauseDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { formatQuantity } from "@/lib/utils";

// The text of every blocker code (ui.md → Blocking indicators, column Codes; SE2). The three records are exhaustive over
// the `@erp/shared` code lists, so a new code fails to compile until it has its text (BR24).

/** The owner roles of README → Actors. */
export const BLOCKER_OWNER_LABELS: Record<RecommendationBlockerOwnerDTO, string> = {
    PPIC: "PPIC",
    MANAGER_SC: "Manager SC",
    PURCHASE: "Purchase",
    ADMIN_FORECAST: "Admin Forecast",
    ADMIN_KURS: "Admin Kurs",
};

export const BLOCKER_ACTION_TEXT: Record<RecommendationBlockerActionDTO, string> = {
    SET_PREFERRED_SUPPLIER: "Atur supplier utama item",
    SUBMIT: "Ajukan",
    APPROVE_OR_REJECT: "Setujui atau Tolak",
    CONFIRM_EMPTY: "Konfirmasi Kosong",
    EDIT_AND_RESUBMIT: "Ubah, lalu ajukan ulang",
    VIEW_DRAFT_PO: "Lihat Draft PO",
    DELETE_DRAFT_WITH_REASON: "Hapus draft dengan alasan",
    REQUEST_CORRECTION_THEN_DELETE: "Minta koreksi, lalu hapus draft",
    CANCEL_PO_QTY: "Batalkan qty PO",
    REJECT_THEN_RESUBMIT: "Tolak, lalu PPIC mengajukan ulang",
    UNFINALIZE_PERIOD: "Buka periode (Unfinalize)",
    REFRESH_RATE: "Perbarui kurs",
    FINISH_ON_CANDIDATES: "Selesaikan di halaman Kandidat WO",
    NO_ACTION: "Tidak ada aksi",
};

/** The text of a cause that has no list of rows or POs. The PO causes and REVISION_REQUIRED build their line in `blockerLines`. */
export const BLOCKER_CAUSE_TEXT: Record<RecommendationBlockerCauseDTO, string> = {
    SUPPLIER_MISSING: "Supplier belum tersedia",
    NOT_SUBMITTED: "Belum diajukan PPIC",
    WAITING_APPROVAL: "Menunggu Approval Manager Supply Chain",
    EMPTY_CONFIRMATION_REQUIRED: "Perlu konfirmasi kosong — Manager SC",
    REVISION_REQUIRED: "Perlu revisi",
    DRAFT_PO_CREATED: "Draft PO sudah dibuat",
    DRAFT_PO_OPEN: "Draft PO masih terbuka",
    PO_PENDING_APPROVAL: "PO menunggu persetujuan",
    PO_OPEN_QTY: "PO berjalan",
    SIGN_OFF_STALE: "Isi berubah setelah diajukan",
    RM_PERIOD_FINALIZED: "Periode sudah di-finalize",
    RATE_MISSING: "Kurs belum tersedia",
    LEGACY: "Unit masih memakai alur lama",
    LEGACY_FINISHED: "Unit lama sudah selesai. Tidak ada aksi lagi.",
};

/** The cause of one item row of a list cause. */
export const BLOCKER_ITEM_ROW_TEXT: Record<RecommendationItemRowCauseDTO, string> = {
    NO_PREFERRED_SUPPLIER: "Supplier belum tersedia",
    MULTIPLE_PREFERRED_SUPPLIERS: "Supplier utama lebih dari satu",
    RATE_MISSING: "Kurs belum tersedia",
};

/** "PPIC", "PPIC dan Manager SC": one or two owners. */
export const ownersText = (owners: readonly RecommendationBlockerOwnerDTO[]): string =>
    owners.map((owner) => BLOCKER_OWNER_LABELS[owner]).join(" dan ");

type BlockerPo = NonNullable<RecommendationBlockerDTO["pos"]>[number];

const poLabel = (po: BlockerPo): string => po.po_number ?? "Draft";

/** The PO with its supplier: "PO-0012 — PT Wangi". */
export const poHeadline = (po: BlockerPo): string => `${poLabel(po)} — ${po.supplier_name}`;

/** One PO of a PO cause with the entries of its lines. `po` is the first entry; every entry names the same PO. */
export interface BlockerPoGroup {
    po: BlockerPo;
    lines: BlockerPo[];
}

/**
 * The entries of a PO cause are one per PO line, each with its own `open_qty` in the unit of its line (be-core r3). This groups
 * them by `po_slug` in the order of the first entry, so a screen shows one entry per PO and each line under it. The quantities
 * of two lines are never added: their units can differ.
 */
export function groupPosBySlug(pos: readonly BlockerPo[]): BlockerPoGroup[] {
    const groups = new Map<string, BlockerPoGroup>();
    for (const entry of pos) {
        const group = groups.get(entry.po_slug);
        if (group) group.lines.push(entry);
        else groups.set(entry.po_slug, { po: entry, lines: [entry] });
    }
    return [...groups.values()];
}

/**
 * The quantity text of one PO line: "<SKU>: <open_qty> <unit>" (D2, merge CODE r1), so two lines of one PO in other units are not
 * matched by guess. A legacy line without an item or a unit drops the missing part: "qty terbuka 10".
 */
export const lineQuantityText = (line: BlockerPo): string => {
    const quantity = `${formatQuantity(line.open_qty)}${line.unit_name ? ` ${line.unit_name}` : ""}`;
    return line.item_sku ? `${line.item_sku}: ${quantity}` : `qty terbuka ${quantity}`;
};

/**
 * The lines of one cause: the cause text, then one line for each PO or item row that the cause names. The lines of a PO
 * cause carry the PO number (or "Draft"), the supplier, and the open quantity (ui.md → Blocking indicators). A PO shows once; a
 * PO with several lines shows its headline and then one line for each PO line with its own quantity.
 */
export function blockerLines(blocker: RecommendationBlockerDTO, rejectNote: string | null): string[] {
    const text = BLOCKER_CAUSE_TEXT[blocker.cause];
    const groups = groupPosBySlug(blocker.pos ?? []);
    switch (blocker.cause) {
        case "REVISION_REQUIRED":
            return [rejectNote ? `${text}: ${rejectNote}` : text];
        case "DRAFT_PO_CREATED":
            return groups.length > 0 ? [`${text}: ${groups.map(({ po }) => poLabel(po)).join(", ")}`] : [text];
        case "DRAFT_PO_OPEN":
        case "PO_PENDING_APPROVAL":
            return groups.length > 0 ? groups.map(({ po }) => `${text}: ${poHeadline(po)}`) : [text];
        case "PO_OPEN_QTY":
            return groups.length > 0
                ? groups.flatMap(({ po, lines }) => lines.length === 1
                    ? [`${text}: ${poHeadline(po)}, ${lineQuantityText(po)}`]
                    : [`${text}: ${poHeadline(po)}`, ...lines.map((line) => lineQuantityText(line))])
                : [text];
        default:
            return [text];
    }
}

/** The line of one item row of a list cause: "RM-005 (Botol) — Supplier belum tersedia". */
export const itemRowLine = (row: NonNullable<RecommendationBlockerDTO["rows"]>[number]): string =>
    `${row.sku} (${row.name}) — ${BLOCKER_ITEM_ROW_TEXT[row.cause]}`;
