import { QCInspectionLevel } from "@erp/shared";
import { QC_SAMPLING_AQL_VALUES, type ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import type { QCTone } from "../components/qc-labels";

export const standardStatus = {
    DRAFT: { label: "Draft", tone: "warning" },
    PUBLISHED: { label: "Terbit", tone: "info" },
    ARCHIVED: { label: "Arsip", tone: "neutral" },
} satisfies Record<ResponseQCSamplingStandardDTO["status"], { label: string; tone: QCTone }>;

const aqlFormat = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 3 });
/** An AQL value with at least one decimal, as ISO 2859-1 writes it: 4 → "4,0", 0.65 → "0,65". */
export const formatAql = (aql: number): string => aqlFormat.format(aql);

// AC28: the AQL select offers only the six ISO values. DS-O02: a select for 2 to 12 options.
export const aqlOptions = QC_SAMPLING_AQL_VALUES.map(value => ({ value, label: formatAql(value) }));
export const levelOptions = QCInspectionLevel.map(level => ({ value: level, label: level }));

/** Number range of one lot row: "3.201–10.000", or "≥ 500.001" for the open last row. */
const lotFormat = new Intl.NumberFormat("id-ID");
export const formatLotRange = (lot_min: number | null, lot_max: number | null): string => {
    const start = lot_min === null ? "—" : lotFormat.format(lot_min);
    return lot_max === null ? `≥ ${start}` : `${start}–${lotFormat.format(lot_max)}`;
};

export const standardText = {
    // AC27: a fact for a reader, not a problem, so muted text instead of an Alert.
    maintainer: "Standar sampling diatur oleh pengguna dengan hak Ubah atau Terbitkan Standar Sampling.",
    // BR19: a legacy version has no ISO comparison.
    legacy: "Matriks lama, tanpa pembanding ISO",
    isoLegend: (aql: number) => `Matriks dari ISO 2859-1, AQL ${formatAql(aql)}, inspeksi normal, sampling tunggal.`,
};

// special-test ui.md → Version: the mark "Default Uji Khusus" (BR6). It moves and has no clear action.
export const specialDefaultText = {
    pill: "Default Uji Khusus",
    action: "Jadikan Default Uji Khusus",
    // AC45: the first mark asks, because ERP cannot go back to "no Default Uji Khusus" (DS-M03, DS-W04).
    question: (name: string) => `Jadikan ${name} default uji khusus?`,
    description: "Tanda ini bisa dipindah, tetapi tidak bisa dihapus.",
    toast: (name: string) => `${name} ditetapkan sebagai default uji khusus`,
};

export const standardNotice = {
    stale: "Draft sudah diubah di sesi lain. Muat ulang untuk melihat data terbaru.",
    staleVersion: "Versi ini sudah diubah di sesi lain. Muat ulang untuk melihat data terbaru.",
    published: "Draft ini sudah diterbitkan di sesi lain.",
    changed: "Status versi ini sudah berubah di sesi lain.",
    isDefault: "Versi default tidak dapat diarsipkan.",
    // special-test AC13: the archive of the version with the mark "Default Uji Khusus" is refused.
    isSpecialDefault: "Versi default uji khusus tidak dapat diarsipkan.",
    saved: "Standar sampling tersimpan. Data terbaru gagal dimuat.",
    uncertain: "Status penyimpanan belum pasti",
    // AC32 (BR20): the server cannot replay a send from before the change.
    replayUnavailable: "Muat ulang halaman untuk memeriksa hasil",
};
