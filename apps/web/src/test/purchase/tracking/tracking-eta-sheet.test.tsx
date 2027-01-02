// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within, render as baseRender } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import type { ReactElement } from "react";
import {
    ResponsePurchaseTrackingEtaHistoryListSchema,
    ResponsePurchaseTrackingEtaSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { READER_PERMISSIONS, WRITER_PERMISSIONS, signInWith } from "./render-with-store";

// The panel runs on the real outcome hook; only the HTTP service is replaced.
const revisePoEtaMock = vi.fn();
const etaHistoryMock = vi.fn();
vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    revisePoEta: (...args: unknown[]) => revisePoEtaMock(...args),
    etaHistory: (...args: unknown[]) => etaHistoryMock(...args),
}));
const NEVER = new Promise<never>(() => undefined);

import { TrackingEtaSheet, type TrackingEtaSheetProps } from "@/features/purchase/tracking/components/tracking-eta-sheet";
import { TrackingEtaSection } from "@/features/purchase/tracking/components/tracking-eta-section";

const eta = (overrides: Record<string, unknown> = {}) =>
    ResponsePurchaseTrackingEtaSchema.parse({
        initial_eta_date: "2027-01-10T00:00:00.000Z",
        po_eta_date: "2027-01-15T00:00:00.000Z",
        latest_eta_date: "2027-01-15T00:00:00.000Z",
        initial_delay_days: 5,
        version: 2,
        can_revise: true,
        po_eta_lead_days: 14,
        ...overrides,
    });
const NO_ETA = { po_eta_date: null, latest_eta_date: null, initial_eta_date: null, initial_delay_days: null, po_eta_lead_days: null, version: 0 };
const PO_DATE = new Date("2027-01-01T00:00:00.000Z");
const onOpenChange = vi.fn();
const sheetProps = (overrides: Partial<TrackingEtaSheetProps> = {}): TrackingEtaSheetProps => ({
    open: true, onOpenChange, poSlug: "po-a", poNumber: "PO-A", poDate: PO_DATE, eta: eta(), ...overrides,
});
let lastStore: ReturnType<typeof signInWith>;
const renderWith = (ui: ReactElement, permissions = WRITER_PERMISSIONS) => {
    lastStore = signInWith(permissions);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return baseRender(<Provider store={lastStore}><QueryClientProvider client={client}>{ui}</QueryClientProvider></Provider>);
};
const renderSheet = (overrides: Partial<TrackingEtaSheetProps> = {}, permissions = WRITER_PERMISSIONS) => renderWith(<TrackingEtaSheet {...sheetProps(overrides)} />, permissions);

const sentBody = (index: number) => (revisePoEtaMock.mock.calls[index] as [string, Record<string, unknown>])[1];
const KEY = expect.stringMatching(/^[0-9a-f-]{36}$/);
const LOST = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const daysField = () => screen.getByLabelText(/^Lead time \(hari\)/) as HTMLInputElement;
const reasonField = () => screen.getByLabelText(/^Alasan perubahan/) as HTMLTextAreaElement;
const save = () => fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
const fill = (days: string, reason?: string) => {
    fireEvent.change(daysField(), { target: { value: days } });
    if (reason !== undefined) fireEvent.change(reasonField(), { target: { value: reason } });
};
const SAVED = { eta: { initial_eta_date: "2027-01-10T00:00:00.000Z", po_eta_date: "2027-01-18T00:00:00.000Z", latest_eta_date: "2027-01-18T00:00:00.000Z", initial_delay_days: 8, version: 3, can_revise: true, po_eta_lead_days: 17 } };

beforeEach(() => {
    revisePoEtaMock.mockReset();
    etaHistoryMock.mockReset();
    onOpenChange.mockReset();
});

describe("Ubah ETA panel", () => {
    test("AC17: shows the PO, the current ETA in days, and the field with po_eta_lead_days (DS-F04)", () => {
        renderSheet();
        expect(screen.getByRole("dialog", { name: /Ubah ETA · PO-A/ })).toBeTruthy();
        expect(screen.getByText("ETA saat ini: 15/01/2027 (14 hari dari tanggal PO 01/01/2027)")).toBeTruthy();
        expect(daysField().value).toBe("14");
        expect(daysField().type).toBe("number");
        expect(screen.getByText("ETA PO baru: 15/01/2027")).toBeTruthy();
        expect(reasonField().value).toBe("");
    });

    test("shows Belum ada, an empty field, and no preview when the PO has no ETA yet", () => {
        renderSheet({ eta: eta(NO_ETA) });
        expect(screen.getByText(/ETA saat ini: Belum ada/)).toBeTruthy();
        expect(daysField().value).toBe("");
        expect(screen.queryByText(/ETA PO baru:/)).toBeNull();
    });

    test("BR7: the preview follows the entered days", () => {
        renderSheet();
        fill("95");
        expect(screen.getByText("ETA PO baru: 06/04/2027")).toBeTruthy();
        fill("12.5");
        expect(screen.queryByText(/ETA PO baru:/)).toBeNull();
    });

    test("a changed ETA without a reason shows the error at the reason field and sends nothing", async () => {
        renderSheet();
        fill("20");
        save();
        expect(await screen.findByText("Isi alasan perubahan ETA.")).toBeTruthy();
        expect(revisePoEtaMock).not.toHaveBeenCalled();
    });

    test("an empty field shows the required message", async () => {
        renderSheet();
        fill("", "Kendala");
        save();
        expect(await screen.findByText("Isi lead time dalam hari.")).toBeTruthy();
        expect(revisePoEtaMock).not.toHaveBeenCalled();
    });

    test.each(["-1", "366", "12.5"])("AC15: %s shows the range message and sends nothing", async (value) => {
        renderSheet();
        fill(value, "Kendala");
        save();
        expect(await screen.findByText("Lead time harus bilangan bulat 0–365 hari.")).toBeTruthy();
        expect(revisePoEtaMock).not.toHaveBeenCalled();
    });

    test("the current days again show the unchanged message at the field", async () => {
        renderSheet();
        fill("14", "Kendala produksi");
        save();
        expect(await screen.findByText("ETA sama dengan ETA PO saat ini")).toBeTruthy();
        expect(revisePoEtaMock).not.toHaveBeenCalled();
    });

    test("AC14: a first ETA needs no reason and sends version 0", async () => {
        revisePoEtaMock.mockResolvedValue(SAVED);
        renderSheet({ eta: eta(NO_ETA) });
        fill("60");
        save();
        await waitFor(() => expect(revisePoEtaMock).toHaveBeenCalledTimes(1));
        expect(sentBody(0)).toEqual({ lead_time_days: 60, expected_version: 0, idempotency_key: KEY });
    });

    test("AC13: sends integer days, the trimmed reason, the version and the key, then toasts and closes", async () => {
        revisePoEtaMock.mockResolvedValue(SAVED);
        renderSheet();
        fill("17", "  Keterlambatan pengiriman ");
        save();
        await waitFor(() => expect(revisePoEtaMock).toHaveBeenCalledTimes(1));
        expect(revisePoEtaMock.mock.calls[0]?.[0]).toBe("po-a");
        expect(sentBody(0)).toEqual({ lead_time_days: 17, reason: "Keterlambatan pengiriman", expected_version: 2, idempotency_key: KEY });
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(lastStore.get(notificationAtom)?.message).toBe("ETA PO diubah.");
    });

    test("AC13: a 422 at the reason field reaches that field", async () => {
        revisePoEtaMock.mockRejectedValue(new ApiClientError(422, "Validasi gagal", { success: false, details: [{ path: ["reason"], message: "Alasan wajib diisi dari server" }] }));
        renderSheet();
        fill("17", "Kendala");
        save();
        expect(await screen.findByText("Alasan wajib diisi dari server")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("AC16: a 422 at lead_time_days reaches that field and keeps the draft", async () => {
        revisePoEtaMock.mockRejectedValue(new ApiClientError(422, "Validasi gagal", { success: false, details: [{ path: ["lead_time_days"], message: "ETA sama dengan ETA PO saat ini" }] }));
        renderSheet();
        fill("17", "Kendala");
        save();
        expect(await screen.findByText("ETA sama dengan ETA PO saat ini")).toBeTruthy();
        expect(daysField().value).toBe("17");
        expect(reasonField().value).toBe("Kendala");
    });

    test("a 409 ETA_NOT_REVISABLE shows the server message in an Alert and keeps the fields (BR22)", async () => {
        revisePoEtaMock.mockRejectedValue(new ApiClientError(409, "ETA PO tidak dapat diubah.", { success: false, code: "ETA_NOT_REVISABLE" }));
        renderSheet();
        fill("17", "Kendala");
        save();
        expect((await screen.findByRole("alert")).textContent).toContain("ETA PO tidak dapat diubah.");
        expect(reasonField().value).toBe("Kendala");
    });

    test("a 409 STALE_VERSION shows the stale text, and Muat Ulang uses the fresh version", async () => {
        revisePoEtaMock.mockRejectedValueOnce(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" }));
        revisePoEtaMock.mockResolvedValue(SAVED);
        const onReload = vi.fn().mockResolvedValue(eta({ version: 5, po_eta_date: "2027-01-16T00:00:00.000Z", po_eta_lead_days: 15 }));
        renderSheet({ onReload });
        fill("17", "Kendala");
        save();
        expect(await screen.findByText("ETA sudah diubah pengguna lain. Muat ulang untuk melihat ETA terbaru.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect(screen.getByText(/ETA saat ini: 16\/01\/2027/)).toBeTruthy());
        expect(reasonField().value).toBe("Kendala");
        save();
        await waitFor(() => expect(revisePoEtaMock).toHaveBeenCalledTimes(2));
        expect(sentBody(1)).toMatchObject({ expected_version: 5 });
    });

    test("shows Menyimpan... and blocks closing while a save runs", async () => {
        revisePoEtaMock.mockReturnValue(NEVER);
        renderSheet();
        fill("17", "Kendala");
        save();
        expect((await screen.findByRole("button", { name: "Menyimpan..." })).hasAttribute("disabled")).toBe(true);
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("asks Buang perubahan? before it closes a changed panel (DS-O05)", async () => {
        renderSheet();
        fill("17", "Kendala");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(await screen.findByText("Buang perubahan?")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Buang perubahan" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("closes an untouched panel at once", () => {
        renderSheet();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    describe("uncertain save outcome (FS12, DS-M07)", () => {
        const loseTheAnswer = async () => {
            revisePoEtaMock.mockRejectedValueOnce(LOST());
            renderSheet();
            fill("17", "Kendala");
            save();
            await screen.findByText("Status penyimpanan belum pasti");
        };

        test("a lost answer locks the form and keeps the first key on Kirim Ulang", async () => {
            await loseTheAnswer();
            expect(reasonField().matches(":disabled")).toBe(true);
            expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
            revisePoEtaMock.mockResolvedValueOnce(SAVED);
            fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
            await waitFor(() => expect(revisePoEtaMock).toHaveBeenCalledTimes(2));
            expect(sentBody(1)).toEqual(sentBody(0));
            expect(sentBody(0)).toEqual({ lead_time_days: 17, reason: "Kendala", expected_version: 2, idempotency_key: KEY });
            await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        });

        test("a rejected resend that proves nothing keeps the uncertain state", async () => {
            await loseTheAnswer();
            revisePoEtaMock.mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", { success: false }));
            fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
            await waitFor(() => expect(revisePoEtaMock).toHaveBeenCalledTimes(2));
            expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
            expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
        });

        test("Batal asks before it drops the pending save", async () => {
            await loseTheAnswer();
            fireEvent.click(screen.getByRole("button", { name: "Batal" }));
            expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeTruthy();
            expect(onOpenChange).not.toHaveBeenCalled();
        });
    });
});

const historyPage = (items: Record<string, unknown>[], total = items.length) => ResponsePurchaseTrackingEtaHistoryListSchema.parse({ items, total, page: 1, take: 10 });
const entry = (overrides: Record<string, unknown>) => ({
    kind: "INITIAL", revision_no: null, eta_date: "2027-01-10T00:00:00.000Z", previous_eta_date: null, source: "PO", shipment: null,
    reason: null, actor_email: null, created_at: "2027-01-02T01:00:00.000Z", ...overrides,
});
const HISTORY = [
    entry({}),
    entry({ kind: "PO_REVISION", revision_no: 1, eta_date: "2027-01-15T00:00:00.000Z", previous_eta_date: "2027-01-10T00:00:00.000Z", source: "TRACKING", reason: "Kendala produksi", actor_email: "rina@test.local", created_at: "2027-01-05T03:12:00.000Z" }),
    entry({ kind: "PO_REVISION", revision_no: 2, eta_date: "2027-01-18T00:00:00.000Z", previous_eta_date: "2027-01-15T00:00:00.000Z", source: "TRACKING", reason: "Keterlambatan pengiriman", actor_email: "rina@test.local", created_at: "2027-01-09T01:30:00.000Z" }),
    entry({ kind: "SHIPMENT_SET", eta_date: "2027-01-25T00:00:00.000Z", source: "SHIPMENT", shipment: { slug: "ship-a", reference: "BL-2027-0001" }, actor_email: "rina@test.local", created_at: "2027-01-11T02:00:00.000Z" }),
];

describe("Section ETA (AC11, AC12, AC27)", () => {
    const renderSection = (overrides: Partial<React.ComponentProps<typeof TrackingEtaSection>> = {}, permissions = WRITER_PERMISSIONS) =>
        renderWith(<TrackingEtaSection poSlug="po-a" poNumber="PO-A" status="ORDERED" poDate={PO_DATE} eta={eta({ po_eta_date: "2027-01-18T00:00:00.000Z", latest_eta_date: "2027-01-18T00:00:00.000Z", initial_delay_days: 8 })} onReload={vi.fn()} {...overrides} />, permissions);

    test("explains missing dates without calculating a delay from a shipment alone", () => {
        etaHistoryMock.mockResolvedValue(historyPage([]));
        renderSection({ eta: eta({ initial_eta_date: null, po_eta_date: null, latest_eta_date: "2027-01-25T00:00:00.000Z", initial_delay_days: null }) });
        expect(screen.getByText("ETA awal").nextSibling?.textContent).toBe("Belum tersedia");
        expect(screen.getByText("ETA PO").nextSibling?.textContent).toBe("Belum ditetapkan");
        expect(screen.getByText("Selisih dari ETA awal").nextSibling?.textContent).toBe("Belum bisa dihitung");
    });

    test("AC12: shows the key facts and Selisih dari ETA awal", async () => {
        etaHistoryMock.mockResolvedValue(historyPage(HISTORY));
        renderSection();
        expect(screen.getByText("ETA awal").nextSibling?.textContent).toBe("10 Jan 2027");
        expect(screen.getByText("ETA PO").nextSibling?.textContent).toBe("18 Jan 2027");
        expect(screen.getByText("ETA terbaru").nextSibling?.textContent).toBe("18 Jan 2027");
        expect(screen.getByText("Selisih dari ETA awal").nextSibling?.textContent).toBe("8 hari lebih lambat");
    });

    test("AC11: the history lists Awal, Revisi 1, Revisi 2 and the shipment ETA with reason, actor and time", async () => {
        etaHistoryMock.mockResolvedValue(historyPage(HISTORY));
        renderSection();
        const toggle = await screen.findByRole("button", { name: /Riwayat ETA 4/ });
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        expect(toggle.textContent).toContain("ETA pengiriman · 11 Jan 2027, 09.00 WIB");
        expect(screen.queryByText("Kendala produksi")).toBeNull();
        fireEvent.click(toggle);
        const list = screen.getByRole("list", { name: "Riwayat ETA" });
        const rows = within(list).getAllByRole("listitem").map((row) => within(row).getAllByRole("definition").map((cell) => cell.textContent));
        expect(rows[0]).toEqual(["Awal", "10 Jan 2027", "PO", "-", "-", "02 Jan 2027, 08.00 WIB"]);
        expect(rows[1]).toEqual(["Revisi 1", "15 Jan 2027 (dari 10 Jan 2027)", "PO Tracking", "Kendala produksi", "rina@test.local", "05 Jan 2027, 10.12 WIB"]);
        expect(rows[2]).toEqual(["Revisi 2", "18 Jan 2027 (dari 15 Jan 2027)", "PO Tracking", "Keterlambatan pengiriman", "rina@test.local", "09 Jan 2027, 08.30 WIB"]);
        expect(rows[3]?.slice(0, 3)).toEqual(["ETA pengiriman", "25 Jan 2027", "Pengiriman BL-2027-0001"]);
    });

    test("shows the empty text for a PO without any ETA", async () => {
        etaHistoryMock.mockResolvedValue(historyPage([]));
        renderSection();
        expect(await screen.findByText("Belum ada ETA.")).toBeTruthy();
    });

    test("shows an error with Coba lagi when the history fails", async () => {
        etaHistoryMock.mockRejectedValue(new ApiClientError(500, "boom", { success: false }));
        renderSection();
        expect(await screen.findByText("Riwayat ETA gagal dimuat.")).toBeTruthy();
        expect(screen.getByRole("button", { name: /Coba lagi/ })).toBeTruthy();
    });

    test("Muat lebih banyak loads the next page", async () => {
        etaHistoryMock.mockResolvedValueOnce(ResponsePurchaseTrackingEtaHistoryListSchema.parse({ items: HISTORY.slice(0, 2), total: 3, page: 1, take: 2 }));
        etaHistoryMock.mockResolvedValueOnce(ResponsePurchaseTrackingEtaHistoryListSchema.parse({ items: [HISTORY[2]], total: 3, page: 2, take: 2 }));
        renderSection();
        const toggle = await screen.findByRole("button", { name: /Riwayat ETA 3/ });
        expect(toggle.textContent).toContain("2 dari 3");
        expect(toggle.textContent).not.toContain("Revisi 1");
        fireEvent.click(toggle);
        fireEvent.click(await screen.findByRole("button", { name: "Muat lebih banyak" }));
        expect(await screen.findByText("Revisi 2")).toBeTruthy();
        fireEvent.click(toggle);
        expect(toggle.textContent).toContain("Revisi 2 · 09 Jan 2027, 08.30 WIB");
        expect(etaHistoryMock).toHaveBeenCalledTimes(2);
    });

    test("opens the panel from Ubah ETA", async () => {
        etaHistoryMock.mockResolvedValue(historyPage(HISTORY));
        renderSection();
        fireEvent.click(screen.getByRole("button", { name: "Ubah ETA" }));
        expect(await screen.findByRole("dialog", { name: /Ubah ETA · PO-A/ })).toBeTruthy();
    });

    test("returns focus to Ubah ETA after discarding a change", async () => {
        etaHistoryMock.mockResolvedValue(historyPage(HISTORY));
        renderSection();
        const opener = screen.getByRole("button", { name: "Ubah ETA" });
        opener.focus();
        fireEvent.click(opener);
        await screen.findByRole("dialog", { name: /Ubah ETA/ });
        fill("19", "Kendala");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(await screen.findByRole("button", { name: "Buang perubahan" }));
        await waitFor(() => expect(document.activeElement === opener).toBe(true));
    });

    test("AC27: hides Ubah ETA when can_revise is false and says why on an open PO", async () => {
        etaHistoryMock.mockResolvedValue(historyPage(HISTORY));
        renderSection({ eta: eta({ can_revise: false }) });
        expect(screen.queryByRole("button", { name: "Ubah ETA" })).toBeNull();
        expect(screen.getByText("ETA PO tidak dapat diubah: semua kuantitas sudah dikirim.")).toBeTruthy();
    });

    test("AC27: a cancelled PO hides Ubah ETA without the quantity message", async () => {
        etaHistoryMock.mockResolvedValue(historyPage(HISTORY));
        renderSection({ status: "CANCELLED", eta: eta({ can_revise: false }) });
        expect(screen.queryByRole("button", { name: "Ubah ETA" })).toBeNull();
        expect(screen.queryByText(/semua kuantitas sudah dikirim/)).toBeNull();
    });

    test("hides Ubah ETA without the tracking write key but still shows the values", async () => {
        etaHistoryMock.mockResolvedValue(historyPage(HISTORY));
        renderSection({}, READER_PERMISSIONS);
        expect(screen.queryByRole("button", { name: "Ubah ETA" })).toBeNull();
        expect(screen.getByText("ETA terbaru").nextSibling?.textContent).toBe("18 Jan 2027");
        fireEvent.click(await screen.findByRole("button", { name: /Riwayat ETA/ }));
        expect(await screen.findByText("Revisi 2")).toBeTruthy();
    });
});
