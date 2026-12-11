import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";

export function poOutcomeDescription(reloadError: unknown, error: unknown, noDuplicate = "Data tidak akan tersimpan dua kali."): string {
    if (reloadError instanceof Error) return reloadError.message;
    if (error instanceof ApiOutcomeUnknownError && error.reason === "identity") return "Sesi berubah. Muat ulang halaman.";
    if (error instanceof ApiClientError && ([401, 403, 404].includes(error.status) || classifyMutationOutcome(error) !== "uncertain")) return error.message;
    return `Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. ${noDuplicate}`;
}

export function poFailureMessage(error: unknown): string | null {
    if (error === null || error instanceof ApiClientError) return null;
    if (error instanceof ApiOutcomeUnknownError && error.reason === "identity") return "Sesi berubah. Muat ulang halaman.";
    return "Permintaan PO gagal. Coba lagi.";
}
