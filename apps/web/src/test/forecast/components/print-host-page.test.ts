/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeBroadcastChannel } from "./broadcast-channel.fixtures";

// Plan 2026-10-28-print-popup-low-spec-render N2: the static host that the ERP tab opens with noopener.
const hostHtml = readFileSync(join(process.cwd(), "public/print-host.html"), "utf8");
const hostScript = new DOMParser().parseFromString(hostHtml, "text/html").querySelector("script")?.textContent ?? "";
const JOB = "0b7c5e1a-3f4d-4c2b-9a8e-1d2f3a4b5c6d";

/** Runs the inline host script once per page, with that page's own document, URL, and channel class. */
function openHost(jobId = JOB) {
    const calls = { open: vi.fn(), write: vi.fn(), close: vi.fn(), closeTab: vi.fn() };
    const page = new DOMParser().parseFromString(hostHtml, "text/html");
    Object.assign(page, { open: calls.open, write: calls.write, close: calls.close });
    const url = new URL(`https://erp.test/print-host.html#${jobId}`);
    const location = { get hash() { return url.hash; }, get pathname() { return url.pathname; } };
    const history = { replaceState: (_state: unknown, _title: string, next: string) => { url.href = new URL(next, url).href; } };
    const run = new Function("location", "document", "history", "window", "BroadcastChannel", "setTimeout", "clearTimeout", hostScript);
    run(location, page, history, { close: calls.closeTab }, FakeBroadcastChannel, setTimeout, clearTimeout);
    const status = () => page.getElementById("status")?.textContent;
    return { page, url, calls, status };
}

function erpPeer(jobId = JOB) {
    return new FakeBroadcastChannel(`erp-print:${jobId}`);
}

describe("print host page", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        FakeBroadcastChannel.reset();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("shows the waiting text and announces ready on its own job channel", async () => {
        const peer = erpPeer();
        const received: unknown[] = [];
        peer.onmessage = (event) => received.push(event.data);
        const host = openHost();
        await vi.advanceTimersByTimeAsync(0);
        expect(host.status()).toBe("Menyiapkan laporan…");
        expect(host.page.title).toBe("Menyiapkan laporan…");
        expect(received).toEqual([{ type: "ready" }]);
    });

    it("confirms receipt before it writes the first valid report once and drops the job id from the URL", async () => {
        const peer = erpPeer();
        const received: unknown[] = [];
        peer.onmessage = (event) => received.push(event.data);
        const host = openHost();
        const hostChannel = FakeBroadcastChannel.channels.find((channel) => channel !== peer);
        let sentBeforeWrite: unknown[] = [];
        host.calls.write.mockImplementation(() => { sentBeforeWrite = [...(hostChannel?.sent ?? [])]; });
        await vi.advanceTimersByTimeAsync(0);
        peer.postMessage({ type: "ack" });
        peer.postMessage({ type: "report", html: "<p>Rekomendasi</p>" });
        peer.postMessage({ type: "report", html: "<p>Second</p>" });
        await vi.advanceTimersByTimeAsync(0);
        expect(host.calls.open).toHaveBeenCalledOnce();
        expect(host.calls.write.mock.calls).toEqual([["<p>Rekomendasi</p>"]]);
        expect(host.calls.close).toHaveBeenCalledOnce();
        expect(host.url.href).toBe("https://erp.test/print-host.html");
        expect(sentBeforeWrite).toEqual([{ type: "ready" }, { type: "received" }]);
        expect(received).toEqual([{ type: "ready" }, { type: "received" }]);
        expect(hostChannel?.closed).toBe(true);
    });

    it("ignores a report before ack, a report without string html, and other message types", async () => {
        const peer = erpPeer();
        const host = openHost();
        await vi.advanceTimersByTimeAsync(0);
        peer.postMessage({ type: "report", html: "<p>Too early</p>" });
        peer.postMessage({ type: "ack" });
        peer.postMessage({ type: "report", html: 5 });
        peer.postMessage({ type: "unknown", html: "<p>x</p>" });
        peer.postMessage("report");
        await vi.advanceTimersByTimeAsync(0);
        expect(host.calls.write).not.toHaveBeenCalled();
        expect(host.status()).toBe("Menyiapkan laporan…");
    });

    it("closes the tab on fail without writing", async () => {
        const peer = erpPeer();
        const host = openHost();
        await vi.advanceTimersByTimeAsync(0);
        peer.postMessage({ type: "ack" });
        peer.postMessage({ type: "fail" });
        await vi.advanceTimersByTimeAsync(0);
        expect(host.calls.closeTab).toHaveBeenCalledOnce();
        expect(host.calls.write).not.toHaveBeenCalled();
    });

    it("sends expired without ack after 15 s, also after an early report, and ignores a later report", async () => {
        const peer = erpPeer();
        const received: unknown[] = [];
        peer.onmessage = (event) => received.push(event.data);
        const host = openHost();
        await vi.advanceTimersByTimeAsync(0);
        peer.postMessage({ type: "report", html: "<p>Too early</p>" });
        await vi.advanceTimersByTimeAsync(14_999);
        expect(host.status()).toBe("Menyiapkan laporan…");
        await vi.advanceTimersByTimeAsync(1);
        expect(host.status()).toBe("Tab ERP tidak merespons. Tutup tab ini, kembali ke ERP, lalu klik tombol cetak lagi.");
        expect(received).toEqual([{ type: "ready" }, { type: "expired" }]);
        peer.postMessage({ type: "ack" });
        peer.postMessage({ type: "report", html: "<p>Late</p>" });
        await vi.advanceTimersByTimeAsync(0);
        expect(host.calls.write).not.toHaveBeenCalled();
    });

    it("sends expired 90 s after ack and a report at 95 s changes nothing", async () => {
        const peer = erpPeer();
        const received: unknown[] = [];
        peer.onmessage = (event) => received.push(event.data);
        const host = openHost();
        await vi.advanceTimersByTimeAsync(0);
        peer.postMessage({ type: "ack" });
        await vi.advanceTimersByTimeAsync(89_999);
        expect(received).toEqual([{ type: "ready" }]);
        await vi.advanceTimersByTimeAsync(1);
        expect(received).toEqual([{ type: "ready" }, { type: "expired" }]);
        expect(host.status()).toBe("Waktu menyiapkan laporan habis. Tutup tab ini lalu coba lagi.");
        await vi.advanceTimersByTimeAsync(5_000);
        peer.postMessage({ type: "report", html: "<p>Late</p>" });
        await vi.advanceTimersByTimeAsync(0);
        expect(host.calls.write).not.toHaveBeenCalled();
    });

    it("keeps two jobs apart", async () => {
        const otherJob = "9f8e7d6c-5b4a-4321-8fed-cba987654321";
        const peer = erpPeer();
        const first = openHost();
        const second = openHost(otherJob);
        await vi.advanceTimersByTimeAsync(0);
        peer.postMessage({ type: "ack" });
        peer.postMessage({ type: "report", html: "<p>First job</p>" });
        await vi.advanceTimersByTimeAsync(0);
        expect(first.calls.write.mock.calls).toEqual([["<p>First job</p>"]]);
        expect(second.calls.write).not.toHaveBeenCalled();
        expect(second.status()).toBe("Menyiapkan laporan…");
    });

    it("refuses a URL without a valid job id", async () => {
        const host = openHost("not-a-job");
        await vi.advanceTimersByTimeAsync(0);
        expect(host.status()).toBe("Laporan tidak dapat dimuat. Tutup tab ini lalu coba lagi.");
        expect(FakeBroadcastChannel.channels).toEqual([]);
    });
});
