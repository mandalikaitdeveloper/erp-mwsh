// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { ResponsePurchaseTrackingRemarkSchema, ResponsePurchaseTrackingDetailSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { detail } from "./fixtures";
import { READER_PERMISSIONS, WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

type MutateOptions = { onSuccess?: () => void; onError?: (error: ApiClientError) => void; onSettled?: () => void };
const mutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
let pending = false;

// Like TanStack Query: when a request ends in success or error, `onSettled` runs after it.
const settleLikeQuery = (variables: unknown, options: MutateOptions) => {
    let finished = false;
    mutate(variables, {
        ...options,
        onSuccess: () => { finished = true; options.onSuccess?.(); },
        onError: (error) => { finished = true; options.onError?.(error); },
    });
    if (finished) options.onSettled?.();
};

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useFormTrackingRemark: () => ({ mutate: settleLikeQuery, isPending: pending }),
}));

import { TrackingRemarkDialog, type TrackingRemarkDialogProps } from "@/features/purchase/tracking/components/tracking-remark-dialog";
import { TrackingRemarkSection } from "@/features/purchase/tracking/components/tracking-remark-section";

const remark = (overrides: Record<string, unknown> = {}) =>
    ResponsePurchaseTrackingRemarkSchema.parse({ text: "Supplier minta DP 30% sebelum kirim", version: 3, updated_by: "rina@test.local", updated_at: "2026-12-14T03:00:00.000Z", ...overrides });
const capabilities = (mode: "EDIT" | "CORRECTION" | "READ_ONLY") => ResponsePurchaseTrackingDetailSchema.parse(detail({ capabilities: { mode, can_write: mode !== "READ_ONLY" } })).capabilities;
const onOpenChange = vi.fn();
const props = (overrides: Partial<TrackingRemarkDialogProps> = {}): TrackingRemarkDialogProps => ({
    open: true, onOpenChange, poSlug: "po-a", remark: null, capabilities: capabilities("EDIT"), ...overrides,
});
const renderDialog = (overrides: Partial<TrackingRemarkDialogProps> = {}, permissions = WRITER_PERMISSIONS) =>
    render(<TrackingRemarkDialog {...props(overrides)} />, { store: signInWith(permissions) });
const field = () => screen.getByLabelText(/^Keterangan/) as HTMLTextAreaElement;
const save = () => fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

beforeEach(() => {
    mutate.mockReset();
    onOpenChange.mockReset();
    pending = false;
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
        mutate.mockImplementation((_variables, options) => options.onSuccess?.());
        renderDialog();
        fireEvent.change(field(), { target: { value: " Supplier minta DP 30% sebelum kirim " } });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", body: { expected_version: 0, remark: "Supplier minta DP 30% sebelum kirim" } });
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("replaces a saved remark against its version (AC29)", async () => {
        renderDialog({ remark: remark() });
        expect(field().value).toBe("Supplier minta DP 30% sebelum kirim");
        fireEvent.change(field(), { target: { value: "DP sudah dibayar 2026-12-14" } });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", body: { expected_version: 3, remark: "DP sudah dibayar 2026-12-14" } });
    });

    test("sends an empty text to clear the remark", async () => {
        renderDialog({ remark: remark() });
        fireEvent.change(field(), { target: { value: "" } });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", body: { expected_version: 3, remark: "" } });
    });

    test("refuses 1,001 characters with a field error and sends nothing (AC30)", async () => {
        renderDialog();
        fireEvent.change(field(), { target: { value: "a".repeat(1001) } });
        save();
        expect(await screen.findByText("Keterangan maksimal 1.000 karakter")).toBeTruthy();
        expect(mutate).not.toHaveBeenCalled();
    });

    test("requires a correction note on a completed PO (AC33)", async () => {
        renderDialog({ capabilities: capabilities("CORRECTION") });
        fireEvent.change(field(), { target: { value: "Baru" } });
        save();
        expect(await screen.findByText("Catatan koreksi wajib diisi")).toBeTruthy();
        expect(mutate).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText(/Catatan koreksi/), { target: { value: "Salah ketik" } });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", body: { expected_version: 0, remark: "Baru", note: "Salah ketik" } });
    });

    test("maps a 422 detail at remark and at note to its field", async () => {
        mutate.mockImplementation((_variables, options) =>
            options.onError?.(new ApiClientError(422, "Validasi gagal", { success: false, details: [{ path: ["note"], message: "Catatan wajib diisi" }] })),
        );
        renderDialog({ capabilities: capabilities("CORRECTION") });
        fireEvent.change(field(), { target: { value: "Baru" } });
        fireEvent.change(screen.getByLabelText(/Catatan koreksi/), { target: { value: "x" } });
        save();
        expect(await screen.findByText("Catatan wajib diisi")).toBeTruthy();
    });

    test("shows the stale-version Alert text and keeps the draft (X8)", async () => {
        mutate.mockImplementation((_variables, options) => options.onError?.(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" })));
        renderDialog({ remark: remark() });
        fireEvent.change(field(), { target: { value: "Draf saya" } });
        save();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Keterangan sudah diubah pengguna lain. Muat ulang untuk melihat versi terbaru.");
        expect(field().value).toBe("Draf saya");
    });

    test("Muat ulang replaces the draft with the fresh remark and the next save uses its version", async () => {
        mutate.mockImplementationOnce((_variables, options) => options.onError?.(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" })));
        const onReload = vi.fn().mockResolvedValue(remark({ text: "Versi terbaru", version: 4 }));
        renderDialog({ remark: remark(), onReload });
        fireEvent.change(field(), { target: { value: "Draf saya" } });
        save();
        fireEvent.click(await screen.findByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(field().value).toBe("Versi terbaru"));
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(2));
        expect(mutate.mock.calls[1]?.[0]).toEqual({ poSlug: "po-a", body: { expected_version: 4, remark: "Versi terbaru" } });
    });

    test("keeps the draft and shows the reload error when Muat ulang fails", async () => {
        mutate.mockImplementation((_variables, options) => options.onError?.(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" })));
        renderDialog({ remark: remark(), onReload: vi.fn().mockRejectedValue(new Error("offline")) });
        fireEvent.change(field(), { target: { value: "Draf saya" } });
        save();
        fireEvent.click(await screen.findByRole("button", { name: "Muat ulang" }));
        expect(await screen.findByText(/Data terbaru gagal dimuat/)).toBeTruthy();
        expect(field().value).toBe("Draf saya");
    });

    test("shows another server error in the form", async () => {
        mutate.mockImplementation((_variables, options) => options.onError?.(new ApiClientError(409, "PO sudah dibatalkan", { success: false, code: "PO_NOT_EDITABLE" })));
        renderDialog();
        save();
        expect((await screen.findByRole("alert")).textContent).toBe("PO sudah dibatalkan");
    });

    test("shows Menyimpan... and blocks closing while a save runs", () => {
        pending = true;
        renderDialog();
        expect(screen.getByRole("button", { name: "Menyimpan..." }).hasAttribute("disabled")).toBe(true);
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("turns read-only when the PO becomes cancelled while open (AC32)", () => {
        renderDialog({ capabilities: capabilities("READ_ONLY"), remark: remark() });
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.getByText("Supplier minta DP 30% sebelum kirim")).toBeTruthy();
    });

    test("offers no Simpan without the write permission (AC31)", () => {
        renderDialog({}, READER_PERMISSIONS);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });
});
