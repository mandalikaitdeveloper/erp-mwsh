import { ApiClientError } from "@/lib/api";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { printTableReport, renderTableReport } from "@/lib/utils/table-report";
import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";

// The host page is apps/web/public/print-host.html; protocol in docs/plans/2026-10-28-print-popup-low-spec-render.md N2.
const HOST_PATH = "/print-host.html";
const READY_TIMEOUT_MS = 10_000;

type Render = (report: ResponseTableReportDTO, preparedBy?: PrintReportIdentity) => string;
type Loaded = { report: ResponseTableReportDTO } | { error: unknown };

const messageType = (data: unknown): unknown => (typeof data === "object" && data !== null && "type" in data ? data.type : undefined);

const canUsePrintHost = (): boolean => typeof BroadcastChannel === "function" && typeof globalThis.crypto?.randomUUID === "function";

const settlesWithin = (promise: Promise<void>, ms: number): Promise<boolean> => new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    void promise.then(() => {
        clearTimeout(timer);
        resolve(true);
    });
});

/**
 * Same contract as printTableReport, but the report prints in a noopener host tab. A print dialog
 * there does not pause the ERP tab, unlike a document.write popup in the ERP tab's browsing context group.
 */
export async function printTableReportInHost(load: () => Promise<ResponseTableReportDTO>, preparedBy?: PrintReportIdentity, render: Render = renderTableReport): Promise<void> {
    if (!canUsePrintHost()) return printTableReport(load, preparedBy, render);
    const jobId = crypto.randomUUID();
    const channel = new BroadcastChannel(`erp-print:${jobId}`);
    let markReady = (): void => undefined;
    let markExpired = (): void => undefined;
    const ready = new Promise<void>((resolve) => { markReady = resolve; });
    const expired = new Promise<"expired">((resolve) => { markExpired = () => resolve("expired"); });
    let acked = false;
    channel.onmessage = (event: MessageEvent<unknown>) => {
        const type = messageType(event.data);
        if (type === "ready" && !acked) {
            acked = true;
            channel.postMessage({ type: "ack" });
            markReady();
        } else if (type === "expired") markExpired();
    };
    window.open(`${HOST_PATH}#${jobId}`, "_blank", "noopener");
    const loading: Promise<Loaded> = load().then((report) => ({ report }), (error: unknown) => ({ error }));
    let hostWaits = false;
    try {
        hostWaits = await settlesWithin(ready, READY_TIMEOUT_MS);
        // noopener makes window.open return null, so only a missing ready shows a blocked popup.
        if (!hostWaits) throw new ApiClientError(0, "Izinkan pop-up untuk mencetak laporan");
        const loaded = await Promise.race([loading, expired]);
        if (loaded === "expired") {
            hostWaits = false;
            throw new ApiClientError(0, "Waktu menyiapkan laporan habis. Coba lagi.");
        }
        if ("error" in loaded) throw loaded.error;
        if (loaded.report.total === 0) throw new ApiClientError(0, "Tidak ada data untuk dicetak");
        channel.postMessage({ type: "report", html: render(loaded.report, preparedBy) });
    } catch (error) {
        if (hostWaits) channel.postMessage({ type: "fail" });
        throw error;
    } finally {
        channel.close();
    }
}
