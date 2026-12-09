import type { ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import type { QCTone } from "../components/qc-labels";

export const standardStatus = {
    DRAFT: { label: "Draft", tone: "warning" },
    PUBLISHED: { label: "Terbit", tone: "info" },
    ARCHIVED: { label: "Arsip", tone: "neutral" },
} satisfies Record<ResponseQCSamplingStandardDTO["status"], { label: string; tone: QCTone }>;

export const standardNotice = {
    stale: "Draft sudah diubah di sesi lain. Muat ulang untuk melihat data terbaru.",
    published: "Draft ini sudah diterbitkan di sesi lain.",
    saved: "Standar sampling tersimpan. Data terbaru gagal dimuat.",
    past: "Standar tidak dapat diterbitkan. Tanggal berlaku sudah lewat. Ubah tanggal berlaku.",
    uncertain: "Status penyimpanan belum pasti",
    // AC32 (BR20): the server cannot replay a send from before the change.
    replayUnavailable: "Muat ulang halaman untuk memeriksa hasil",
};
