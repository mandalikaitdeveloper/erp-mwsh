// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { ResponsePurchaseTrackingBatchSchema, ResponsePurchaseTrackingItemSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { batch as batchFx, trackingItem } from "./fixtures";
import { READER_PERMISSIONS, WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

type MutateOptions = { onSuccess?: () => void; onError?: (error: ApiClientError) => void; onSettled?: () => void };
const createMutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
const updateMutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
const deleteMutate = vi.fn<(variables: unknown) => Promise<unknown>>();

// Like TanStack Query: when a request ends, `onSettled` runs after `onSuccess` or `onError`.
const settle = (mutate: typeof createMutate) => (variables: unknown, options: MutateOptions) => {
    let finished = false;
    mutate(variables, {
        ...options,
        onSuccess: () => { finished = true; options.onSuccess?.(); },
        onError: (error) => { finished = true; options.onError?.(error); },
    });
    if (finished) options.onSettled?.();
};

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useFormTrackingBatchCreate: () => ({ mutate: settle(createMutate), isPending: false }),
    useFormTrackingBatchUpdate: () => ({ mutate: settle(updateMutate), isPending: false }),
    useActionTrackingBatchDelete: () => ({ mutateAsync: deleteMutate, isPending: false }),
}));

import { TrackingBatchDialog, type TrackingBatchDialogProps } from "@/features/purchase/tracking/components/tracking-batch-dialog";

const item = (over: Record<string, unknown> = {}) => ResponsePurchaseTrackingItemSchema.parse(trackingItem({ net_ordered_qty: 1000, ordered_qty: 1000, ...over }));
const savedBatch = (over: Record<string, unknown> = {}) => ResponsePurchaseTrackingBatchSchema.parse(batchFx({ quantity: 600, production_days: 7, revision: 2, ...over }));
const EDIT = { mode: "EDIT", can_write: true } as const;
const onOpenChange = vi.fn();
const onReload = vi.fn();

const props = (over: Partial<TrackingBatchDialogProps> = {}): TrackingBatchDialogProps => {
    const base = over.item ?? item({ batches: [batchFx({ quantity: 600 })], finished_qty: 0, unallocated_qty: 400 });
    return { open: true, onOpenChange, poSlug: "po-a", item: base, batch: null, liveItem: base, capabilities: EDIT, onReload, ...over };
};
const view = (over: Partial<TrackingBatchDialogProps> = {}, permissions = WRITER_PERMISSIONS) =>
    render(<TrackingBatchDialog {...props(over)} />, { store: signInWith(permissions) });
const field = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const save = () => fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

beforeEach(() => {
    cleanup();
    for (const mock of [createMutate, updateMutate, deleteMutate, onOpenChange, onReload]) mock.mockReset();
});

describe("add a batch (PB-AC1, PB-AC2)", () => {
    test("the title says Tambah Batch Produksi, the quantity starts at the unallocated quantity, and the hint names it", () => {
        view();
        expect(screen.getByRole("dialog", { name: "Tambah Batch Produksi" })).toBeTruthy();
        expect(field(/Kuantitas/).value).toBe("400");
        expect(screen.getByText("Belum dialokasikan 400 KG.")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Hapus Batch" })).toBeNull();
    });

    test("Simpan sends the typed quantity, days, and note with no stage and no date, then closes", async () => {
        createMutate.mockImplementation((_variables, options) => options.onSuccess?.());
        view();
        fireEvent.change(field(/Kuantitas/), { target: { value: "250" } });
        fireEvent.change(field("Lama Produksi (hari)"), { target: { value: "10" } });
        fireEvent.change(field("Catatan kendala supplier"), { target: { value: " Menunggu bahan " } });
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        expect(createMutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", poItemSlug: "item-a", body: { quantity: 250, production_days: 10, blocker_note: "Menunggu bahan" } });
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("PB-AC2: the server refusal of a total above the net quantity shows at the field Kuantitas", async () => {
        createMutate.mockImplementation((_variables, options) => options.onError?.(new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: ["quantity"], message: "Total batch melebihi jumlah pesanan." }] })));
        view();
        save();
        expect(await screen.findByText("Total batch melebihi jumlah pesanan.")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("an empty or zero quantity is refused before any request", async () => {
        view();
        fireEvent.change(field(/Kuantitas/), { target: { value: "0" } });
        save();
        expect(await screen.findByText("Isi kuantitas lebih dari 0, maksimal 2 angka desimal.")).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });
});

describe("change a batch (PB-AC10, PB-AC12)", () => {
    const edit = (over: Partial<TrackingBatchDialogProps> = {}) => view({ batch: savedBatch(), ...over });

    test("the title and the fields come from the saved batch, and the stage is not a field", () => {
        edit();
        expect(screen.getByRole("dialog", { name: "Progres Produksi Supplier" })).toBeTruthy();
        expect(field(/Kuantitas/).value).toBe("600");
        expect(field("Lama Produksi (hari)").value).toBe("7");
        expect(screen.queryByLabelText("Tahap produksi supplier")).toBeNull();
        expect(screen.getByText("Hapus Batch")).toBeTruthy();
    });

    test("Simpan sends the revision of the batch with the typed values", async () => {
        updateMutate.mockImplementation((_variables, options) => options.onSuccess?.());
        edit();
        fireEvent.change(field("Lama Produksi (hari)"), { target: { value: "10" } });
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toEqual({
            poSlug: "po-a", poItemSlug: "item-a", batchSlug: "pbt-a",
            body: { expected_revision: 2, quantity: 600, production_days: 10, blocker_note: null },
        });
    });

    test("PB-AC10: a stale revision shows the notice, locks Simpan, and Muat ulang reloads the batch", async () => {
        updateMutate.mockImplementationOnce((_variables, options) => options.onError?.(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" })));
        const fresh = item({ batches: [batchFx({ quantity: 600, production_days: 9, revision: 3 })], finished_qty: 0, unallocated_qty: 400 });
        onReload.mockResolvedValue(fresh);
        edit();
        save();
        expect(await screen.findByText("Data sudah berubah. Muat ulang sebelum menyimpan lagi.")).toBeTruthy();
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: /Muat ulang/ }));
        await waitFor(() => expect(field("Lama Produksi (hari)").value).toBe("9"));
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("an auto-started batch shows the payment notice", () => {
        edit({ batch: savedBatch({ check_required: true }) });
        expect(screen.getByRole("status").textContent).toContain("Dimulai otomatis dari pembayaran");
    });
});

describe("remove a batch (PB-AC18)", () => {
    test("Hapus Batch asks first, then sends the revision and closes", async () => {
        deleteMutate.mockResolvedValue({ slug: "pbt-a", batch_no: 1 });
        view({ batch: savedBatch() });
        fireEvent.click(screen.getByRole("button", { name: "Hapus Batch" }));
        expect(screen.getByText("Hapus batch 1 Bahan A?")).toBeTruthy();
        expect(deleteMutate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
        await waitFor(() => expect(deleteMutate).toHaveBeenCalledTimes(1));
        expect(deleteMutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", poItemSlug: "item-a", batchSlug: "pbt-a", body: { expected_revision: 2 } });
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("a finished batch has no Hapus Batch", () => {
        view({ batch: savedBatch({ stage: "READY_TO_SHIP", actual_finish_date: "2026-12-20T00:00:00.000Z" }) });
        expect(screen.queryByRole("button", { name: "Hapus Batch" })).toBeNull();
    });

    test("a refused removal shows its message in the form", async () => {
        deleteMutate.mockRejectedValue(new ApiClientError(422, "Batch yang sudah selesai tidak dapat dihapus. Batalkan selesai dulu.", { code: "VALIDATION_ERROR" }));
        view({ batch: savedBatch() });
        fireEvent.click(screen.getByRole("button", { name: "Hapus Batch" }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
        expect(await screen.findByText(/Batch yang sudah selesai tidak dapat dihapus/)).toBeTruthy();
    });
});

describe("completed PO and read-only (IP-AC4, IP-AC15)", () => {
    test("a correction needs the reason: Catatan koreksi is required and has no Hapus Batch", async () => {
        const live = item({ batches: [batchFx({ quantity: 600 })], finished_qty: 0, unallocated_qty: 400 });
        view({ batch: savedBatch(), capabilities: { mode: "CORRECTION", can_write: true }, liveItem: live });
        expect(screen.queryByRole("button", { name: "Hapus Batch" })).toBeNull();
        save();
        expect(await screen.findByText("Catatan koreksi wajib diisi")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("a reader, or a completed PO whose batch is gone, sees the values as text with no form", () => {
        view({ batch: savedBatch() }, READER_PERMISSIONS);
        expect(screen.getByRole("note").textContent).toContain("Progres hanya dapat dilihat");
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        cleanup();
        view({ batch: savedBatch(), capabilities: { mode: "CORRECTION", can_write: true }, liveItem: item({ batches: [], unallocated_qty: 1000 }) });
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });
});

describe("uncertain answer (PB-BR10, FS12)", () => {
    const UNCERTAIN = "Hasil belum pasti. Muat ulang untuk memeriksa batch sebelum menyimpan lagi. Form ini tidak dapat ditutup sebelum itu.";

    test.each([
        ["a lost answer", new TypeError("Failed to fetch")],
        ["a server error", new ApiClientError(500, "Internal")],
        ["a 4xx without a body", new ApiClientError(400, "Bad request")],
    ])("create after %s locks the form, so a changed quantity cannot send a second create", async (_name, error) => {
        createMutate.mockImplementationOnce((_variables, options) => options.onError?.(error as ApiClientError));
        view();
        save();
        expect(await screen.findByText(UNCERTAIN)).toBeTruthy();
        // jsdom keeps `disabled` of a control inside a disabled fieldset false: ask the selector.
        expect(field(/Kuantitas/).matches(":disabled")).toBe(true);
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(createMutate).toHaveBeenCalledTimes(1);
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("Muat ulang reads the item again, shows the fresh unallocated quantity, and unlocks the form", async () => {
        createMutate.mockImplementationOnce((_variables, options) => options.onError?.(new TypeError("Failed to fetch") as unknown as ApiClientError));
        // The first create had committed: the fresh item holds batch 1 of 400 and nothing is unallocated.
        onReload.mockResolvedValue(item({ batches: [batchFx({ quantity: 400 }), batchFx({ slug: "pbt-b", batch_no: 2, quantity: 600 })], finished_qty: 0, unallocated_qty: 0 }));
        view();
        save();
        await screen.findByText(UNCERTAIN);
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(screen.queryByText(UNCERTAIN)).toBeNull());
        expect(field(/Kuantitas/).matches(":disabled")).toBe(false);
        expect(field(/Kuantitas/).value).toBe("");
        expect(onReload).toHaveBeenCalledWith("item-a");
    });

    test("the dialog cannot be closed while the answer is uncertain: Batal is disabled, and a reload releases it", async () => {
        createMutate.mockImplementationOnce((_variables, options) => options.onError?.(new TypeError("Failed to fetch") as unknown as ApiClientError));
        onReload.mockResolvedValue(item({ batches: [batchFx({ quantity: 600 })], finished_qty: 0, unallocated_qty: 400 }));
        view();
        save();
        await screen.findByText(UNCERTAIN);
        const cancel = screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement;
        expect(cancel.disabled).toBe(true);
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect((screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(false));
    });

    test("a failed reload keeps the lock and shows the reload message", async () => {
        createMutate.mockImplementationOnce((_variables, options) => options.onError?.(new TypeError("Failed to fetch") as unknown as ApiClientError));
        onReload.mockRejectedValue(new Error("offline"));
        view();
        save();
        await screen.findByText(UNCERTAIN);
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        expect(await screen.findByText(/Data gagal dimuat ulang|gagal/i)).toBeTruthy();
        // jsdom keeps `disabled` of a control inside a disabled fieldset false: ask the selector.
        expect(field(/Kuantitas/).matches(":disabled")).toBe(true);
    });

    test("update and delete after a lost answer lock the form too", async () => {
        updateMutate.mockImplementationOnce((_variables, options) => options.onError?.(new TypeError("Failed to fetch") as unknown as ApiClientError));
        view({ batch: savedBatch() });
        save();
        expect(await screen.findByText(UNCERTAIN)).toBeTruthy();
        cleanup();
        deleteMutate.mockRejectedValue(new TypeError("Failed to fetch"));
        view({ batch: savedBatch() });
        fireEvent.click(screen.getByRole("button", { name: "Hapus Batch" }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
        expect(await screen.findByText(UNCERTAIN)).toBeTruthy();
        expect((screen.getByRole("button", { name: "Hapus Batch" }) as HTMLButtonElement).disabled).toBe(true);
    });
});
