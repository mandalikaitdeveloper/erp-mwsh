// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, act, render as baseRender } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import type { ReactElement } from "react";
import { ResponsePurchaseTrackingRemarkSchema, ResponsePurchaseTrackingDetailSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { detail } from "./fixtures";
import { currentUserAtom } from "@/features/auth/auth.store";
import { READER_PERMISSIONS, WRITER_PERMISSIONS, render, signInWith, testUser } from "./render-with-store";

// The dialog runs on the real outcome hook; only the HTTP service is replaced.
const setRemarkMock = vi.fn();
vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    setRemark: (...args: unknown[]) => setRemarkMock(...args),
}));
const NEVER = new Promise<never>(() => undefined);

import { TrackingRemarkDialog, type TrackingRemarkDialogProps } from "@/features/purchase/tracking/components/tracking-remark-dialog";
import { TrackingRemarkSection } from "@/features/purchase/tracking/components/tracking-remark-section";

const remark = (overrides: Record<string, unknown> = {}) =>
    ResponsePurchaseTrackingRemarkSchema.parse({ text: "Supplier minta DP 30% sebelum kirim", version: 3, updated_by: "rina@test.local", updated_at: "2026-12-14T03:00:00.000Z", ...overrides });
const capabilities = (mode: "EDIT" | "CORRECTION" | "READ_ONLY") => ResponsePurchaseTrackingDetailSchema.parse(detail({ capabilities: { mode, can_write: mode !== "READ_ONLY" } })).capabilities;
const onOpenChange = vi.fn();
const props = (overrides: Partial<TrackingRemarkDialogProps> = {}): TrackingRemarkDialogProps => ({
    open: true, onOpenChange, poSlug: "po-a", remark: null, capabilities: capabilities("EDIT"), ...overrides,
});
const renderDialog = (overrides: Partial<TrackingRemarkDialogProps> = {}, permissions = WRITER_PERMISSIONS) => {
    const store = signInWith(permissions);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrap = (ui: ReactElement) => <Provider store={store}><QueryClientProvider client={client}>{ui}</QueryClientProvider></Provider>;
    return baseRender(wrap(<TrackingRemarkDialog {...props(overrides)} />));
};
// The calls of the mocked service: the PO slug, the request with its key, and the session guard.
const sentBody = (index: number) => (setRemarkMock.mock.calls[index] as [string, Record<string, unknown>])[1];
const sentWithoutKey = (index: number) => { const { idempotency_key: _key, ...rest } = sentBody(index); return rest; };
const KEY = expect.stringMatching(/^[0-9a-f-]{36}$/);
const LOST = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const field = () => screen.getByLabelText(/^Keterangan/) as HTMLTextAreaElement;
// A disabled fieldset disables the field without setting its `disabled` property.
const fieldLocked = () => field().matches(":disabled");
const save = () => fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
const SAVED = { remark: { text: "x", version: 4, updated_by: "a", updated_at: "2026-12-14T00:00:00.000Z" } };

beforeEach(() => {
    setRemarkMock.mockReset();
    onOpenChange.mockReset();
});

describe("Keterangan section (AC28, AC31, AC32)", () => {
    const renderSection = (value: ReturnType<typeof remark> | null, canEdit: boolean, onEdit = vi.fn()) => {
        render(<TrackingRemarkSection remark={value} canEdit={canEdit} onEdit={onEdit} />);
        return onEdit;
    };

    test("shows the text, the author, and the change date", () => {
        renderSection(remark(), true);
        expect(screen.getByText("Supplier minta DP 30% sebelum kirim")).toBeTruthy();
        expect(screen.getByText(/rina@test\.local/)).toBeTruthy();
        expect(screen.getByText(/14 Des 2026/)).toBeTruthy();
    });

    test("shows the empty text when no remark exists", () => {
        renderSection(null, true);
        expect(screen.getByText("Belum ada keterangan.")).toBeTruthy();
    });

    test("opens the dialog from Ubah Keterangan", () => {
        const onEdit = renderSection(remark(), true);
        fireEvent.click(screen.getByRole("button", { name: "Ubah Keterangan" }));
        expect(onEdit).toHaveBeenCalledTimes(1);
    });

    test("hides Ubah Keterangan without the edit right (AC31, AC32)", () => {
        renderSection(remark(), false);
        expect(screen.queryByRole("button", { name: "Ubah Keterangan" })).toBeNull();
        expect(screen.getByText("Supplier minta DP 30% sebelum kirim")).toBeTruthy();
    });
});

describe("Keterangan dialog", () => {
    test("shows the title, the counter, and an empty field for a PO without a remark", () => {
        renderDialog();
        expect(screen.getByRole("dialog", { name: "Ubah Keterangan" })).toBeTruthy();
        expect(field().value).toBe("");
        expect(screen.getByText("0/1000")).toBeTruthy();
        expect(screen.queryByLabelText(/Catatan koreksi/)).toBeNull();
    });

    test("sends version 0 for a first remark and closes after a save (AC28)", async () => {
        setRemarkMock.mockResolvedValue(SAVED);
        renderDialog();
        fireEvent.change(field(), { target: { value: " Supplier minta DP 30% sebelum kirim " } });
        save();
        await waitFor(() => expect(setRemarkMock).toHaveBeenCalledTimes(1));
        expect(setRemarkMock.mock.calls[0]?.[0]).toBe("po-a");
        expect(sentBody(0)).toEqual({ expected_version: 0, remark: "Supplier minta DP 30% sebelum kirim", idempotency_key: KEY });
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("replaces a saved remark against its version (AC29)", async () => {
        setRemarkMock.mockResolvedValue(SAVED);
        renderDialog({ remark: remark() });
        expect(field().value).toBe("Supplier minta DP 30% sebelum kirim");
        fireEvent.change(field(), { target: { value: "DP sudah dibayar 2026-12-14" } });
        save();
        await waitFor(() => expect(setRemarkMock).toHaveBeenCalledTimes(1));
        expect(sentWithoutKey(0)).toEqual({ expected_version: 3, remark: "DP sudah dibayar 2026-12-14" });
    });

    test("sends an empty text to clear the remark", async () => {
        setRemarkMock.mockResolvedValue(SAVED);
        renderDialog({ remark: remark() });
        fireEvent.change(field(), { target: { value: "" } });
        save();
        await waitFor(() => expect(setRemarkMock).toHaveBeenCalledTimes(1));
        expect(sentWithoutKey(0)).toEqual({ expected_version: 3, remark: "" });
    });

    test("refuses 1,001 characters with a field error and sends nothing (AC30)", async () => {
        renderDialog();
        fireEvent.change(field(), { target: { value: "a".repeat(1001) } });
        save();
        expect(await screen.findByText("Keterangan maksimal 1.000 karakter")).toBeTruthy();
        expect(setRemarkMock).not.toHaveBeenCalled();
    });

    test("requires a correction note on a completed PO (AC33)", async () => {
        setRemarkMock.mockResolvedValue(SAVED);
        renderDialog({ capabilities: capabilities("CORRECTION") });
        fireEvent.change(field(), { target: { value: "Baru" } });
        save();
        expect(await screen.findByText("Catatan koreksi wajib diisi")).toBeTruthy();
        expect(setRemarkMock).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText(/Catatan koreksi/), { target: { value: "Salah ketik" } });
        save();
        await waitFor(() => expect(setRemarkMock).toHaveBeenCalledTimes(1));
        expect(sentWithoutKey(0)).toEqual({ expected_version: 0, remark: "Baru", note: "Salah ketik" });
    });

    test("maps a 422 detail at remark and at note to its field", async () => {
        setRemarkMock.mockRejectedValue(new ApiClientError(422, "Validasi gagal", { success: false, details: [{ path: ["note"], message: "Catatan wajib diisi" }] }));
        renderDialog({ capabilities: capabilities("CORRECTION") });
        fireEvent.change(field(), { target: { value: "Baru" } });
        fireEvent.change(screen.getByLabelText(/Catatan koreksi/), { target: { value: "x" } });
        save();
        expect(await screen.findByText("Catatan wajib diisi")).toBeTruthy();
    });

    test("shows the stale-version Alert text and keeps the draft (X8)", async () => {
        setRemarkMock.mockRejectedValue(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" }));
        renderDialog({ remark: remark() });
        fireEvent.change(field(), { target: { value: "Draf saya" } });
        save();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Keterangan sudah diubah pengguna lain. Muat ulang untuk melihat versi terbaru.");
        expect(field().value).toBe("Draf saya");
    });

    test("Muat ulang replaces the draft with the fresh remark and the next save uses its version", async () => {
        setRemarkMock.mockRejectedValueOnce(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" }));
        setRemarkMock.mockResolvedValue(SAVED);
        const onReload = vi.fn().mockResolvedValue(remark({ text: "Versi terbaru", version: 4 }));
        renderDialog({ remark: remark(), onReload });
        fireEvent.change(field(), { target: { value: "Draf saya" } });
        save();
        fireEvent.click(await screen.findByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(field().value).toBe("Versi terbaru"));
        save();
        await waitFor(() => expect(setRemarkMock).toHaveBeenCalledTimes(2));
        expect(sentWithoutKey(1)).toEqual({ expected_version: 4, remark: "Versi terbaru" });
    });

    test("keeps the draft and shows the reload error when Muat ulang fails", async () => {
        setRemarkMock.mockRejectedValue(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" }));
        renderDialog({ remark: remark(), onReload: vi.fn().mockRejectedValue(new Error("offline")) });
        fireEvent.change(field(), { target: { value: "Draf saya" } });
        save();
        fireEvent.click(await screen.findByRole("button", { name: "Muat ulang" }));
        expect(await screen.findByText(/Data terbaru gagal dimuat/)).toBeTruthy();
        expect(field().value).toBe("Draf saya");
    });

    test("shows another server error in the form", async () => {
        setRemarkMock.mockRejectedValue(new ApiClientError(409, "PO sudah dibatalkan", { success: false, code: "PO_NOT_EDITABLE" }));
        renderDialog();
        save();
        expect((await screen.findByRole("alert")).textContent).toBe("PO sudah dibatalkan");
    });

    test("shows Menyimpan... and blocks closing while a save runs", async () => {
        setRemarkMock.mockReturnValue(NEVER);
        renderDialog();
        save();
        expect((await screen.findByRole("button", { name: "Menyimpan..." })).hasAttribute("disabled")).toBe(true);
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("turns read-only when the PO becomes cancelled while open (AC32)", () => {
        renderDialog({ capabilities: capabilities("READ_ONLY"), remark: remark() });
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.getByText("Supplier minta DP 30% sebelum kirim")).toBeTruthy();
    });

    describe("uncertain save outcome (FS12, DS-M07)", () => {
        const loseTheAnswer = async () => {
            setRemarkMock.mockRejectedValueOnce(LOST());
            renderDialog({ remark: remark() });
            fireEvent.change(field(), { target: { value: "DP sudah dibayar" } });
            save();
            await screen.findByText("Status penyimpanan belum pasti");
        };

        test("a lost answer turns the form read-only and offers Kirim Ulang", async () => {
            await loseTheAnswer();
            expect(fieldLocked()).toBe(true);
            expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
            expect(screen.getByRole("button", { name: "Periksa Data" })).toBeTruthy();
            expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
            expect(onOpenChange).not.toHaveBeenCalled();
        });

        test("Kirim Ulang sends the first key and the first payload, then closes on the replay", async () => {
            await loseTheAnswer();
            setRemarkMock.mockResolvedValueOnce(SAVED);
            fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
            await waitFor(() => expect(setRemarkMock).toHaveBeenCalledTimes(2));
            expect(sentBody(1)).toEqual(sentBody(0));
            expect(sentBody(0)).toEqual({ expected_version: 3, remark: "DP sudah dibayar", idempotency_key: KEY });
            await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        });

        test("a rejected resend that proves nothing keeps the uncertain state", async () => {
            await loseTheAnswer();
            setRemarkMock.mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", { success: false }));
            fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
            await waitFor(() => expect(setRemarkMock).toHaveBeenCalledTimes(2));
            expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
            expect(fieldLocked()).toBe(true);
            expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
        });

        test("a resend answered with STALE_VERSION unlocks the form with the stale notice", async () => {
            await loseTheAnswer();
            setRemarkMock.mockRejectedValueOnce(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" }));
            fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
            expect(await screen.findByText(/Keterangan sudah diubah pengguna lain/)).toBeTruthy();
            await waitFor(() => expect(fieldLocked()).toBe(false));
            expect(field().value).toBe("DP sudah dibayar");
        });

        test("Batal asks before it drops the pending save, and Tutup closes", async () => {
            await loseTheAnswer();
            fireEvent.click(screen.getByRole("button", { name: "Batal" }));
            expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeTruthy();
            expect(onOpenChange).not.toHaveBeenCalled();
            fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
            await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        });

        test("keeps the notice and the locked payload when the write permission is removed", async () => {
            setRemarkMock.mockRejectedValueOnce(LOST());
            const store = signInWith(WRITER_PERMISSIONS);
            const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
            const wrap = (ui: ReactElement) => <Provider store={store}><QueryClientProvider client={client}>{ui}</QueryClientProvider></Provider>;
            const view = baseRender(wrap(<TrackingRemarkDialog {...props({ remark: remark() })} />));
            fireEvent.change(field(), { target: { value: "DP sudah dibayar" } });
            save();
            await screen.findByText("Status penyimpanan belum pasti");
            act(() => { store.set(currentUserAtom, testUser(READER_PERMISSIONS)); });
            view.rerender(wrap(<TrackingRemarkDialog {...props({ remark: remark(), capabilities: capabilities("READ_ONLY") })} />));
            expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
            expect(screen.getByRole("button", { name: "Periksa Data" })).toBeTruthy();
            expect(field().value).toBe("DP sudah dibayar");
            expect(fieldLocked()).toBe(true);
            expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
            fireEvent.click(screen.getByRole("button", { name: /^(Batal|Tutup)$/ }));
            expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeTruthy();
            expect(onOpenChange).not.toHaveBeenCalled();
        });

        test("keeps Kirim Ulang when only the PO turns read-only and the write key stays", async () => {
            setRemarkMock.mockRejectedValueOnce(LOST());
            const store = signInWith(WRITER_PERMISSIONS);
            const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
            const wrap = (ui: ReactElement) => <Provider store={store}><QueryClientProvider client={client}>{ui}</QueryClientProvider></Provider>;
            const view = baseRender(wrap(<TrackingRemarkDialog {...props({ remark: remark() })} />));
            save();
            await screen.findByText("Status penyimpanan belum pasti");
            view.rerender(wrap(<TrackingRemarkDialog {...props({ remark: remark(), capabilities: capabilities("READ_ONLY") })} />));
            expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
            expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
        });

        test("a confirmed rejection of the first send is not uncertain", async () => {
            setRemarkMock.mockRejectedValueOnce(new ApiClientError(409, "PO sudah dibatalkan", { success: false, code: "PO_NOT_EDITABLE" }));
            renderDialog();
            save();
            await screen.findByText("PO sudah dibatalkan");
            expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
            expect(fieldLocked()).toBe(false);
        });
    });

    test("offers no Simpan without the write permission (AC31)", () => {
        renderDialog({}, READER_PERMISSIONS);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });
});
