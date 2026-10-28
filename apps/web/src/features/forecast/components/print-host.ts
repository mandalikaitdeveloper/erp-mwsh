import { ApiClientError } from "@/lib/api";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { printTableReport, renderTableReport } from "@/lib/utils/table-report";
import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";

// The host page is apps/web/public/print-host.html; protocol in docs/plans/2026-10-28-print-popup-low-spec-render.md N2.
const HOST_PATH = "/print-host.html";
const READY_TIMEOUT_MS = 10_000;
const RECEIPT_TIMEOUT_MS = 10_000;
const HOST_TIMEOUT_MESSAGE = "Waktu menyiapkan laporan habis. Coba lagi.";

type Render = (report: ResponseTableReportDTO, preparedBy?: PrintReportIdentity) => string;
type Loaded = { report: ResponseTableReportDTO } | { error: unknown };

const messageType = (data: unknown): unknown => (typeof data === "object" && data !== null && "type" in data ? data.type : undefined);

const canUsePrintHost = (): boolean => typeof BroadcastChannel === "function" && typeof globalThis.crypto?.randomUUID === "function";

const within = <T>(promise: Promise<T>, ms: number): Promise<T | "timeout"> => new Promise((resolve) => {
    const timer = setTimeout(() => resolve("timeout"), ms);
    void promise.then((value) => {
        clearTimeout(timer);
        resolve(value);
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
    let markReceived = (): void => undefined;
    const ready = new Promise<void>((resolve) => { markReady = resolve; });
    const expired = new Promise<"expired">((resolve) => { markExpired = () => resolve("expired"); });
    const received = new Promise<"received">((resolve) => { markReceived = () => resolve("received"); });
    let acked = false;
    channel.onmessage = (event: MessageEvent<unknown>) => {
        const type = messageType(event.data);
        if (type === "ready" && !acked) {
            acked = true;
            channel.postMessage({ type: "ack" });
            markReady();
        } else if (type === "received") markReceived();
        else if (type === "expired") markExpired();
    };
    window.open(`${HOST_PATH}#${jobId}`, "_blank", "noopener");
    const loading: Promise<Loaded> = load().then((report) => ({ report }), (error: unknown) => ({ error }));
    let hostWaits = false;
    try {
        hostWaits = (await within(ready, READY_TIMEOUT_MS)) !== "timeout";
        // noopener makes window.open return null, so only a missing ready shows a blocked popup.
        if (!hostWaits) throw new ApiClientError(0, "Izinkan pop-up untuk mencetak laporan");
        const loaded = await Promise.race([loading, expired]);
        if (loaded === "expired") {
            hostWaits = false;
            throw new ApiClientError(0, HOST_TIMEOUT_MESSAGE);
        }
        if ("error" in loaded) throw loaded.error;
        if (loaded.report.total === 0) throw new ApiClientError(0, "Tidak ada data untuk dicetak");
        channel.postMessage({ type: "report", html: render(loaded.report, preparedBy) });
        // The host can expire while this tab is busy; only its receipt proves that the report arrived.
        const answer = await within(Promise.race([received, expired]), RECEIPT_TIMEOUT_MS);
        if (answer === "expired") hostWaits = false;
        if (answer !== "received") throw new ApiClientError(0, HOST_TIMEOUT_MESSAGE);
    } catch (error) {
        if (hostWaits) channel.postMessage({ type: "fail" });
        throw error;
    } finally {
        channel.close();
    }
}
