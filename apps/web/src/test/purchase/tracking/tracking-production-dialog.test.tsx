// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ResponsePurchaseTrackingItemSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { trackingItem } from "./fixtures";

type MutateOptions = { onSuccess?: () => void; onError?: (error: ApiClientError) => void };
const mutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
const refresh = vi.fn(() => Promise.resolve());

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useFormTrackingProduction: () => ({ mutate, isPending: false }),
    useRefreshTracking: () => refresh,
}));

import { TrackingProductionDialog } from "@/features/purchase/tracking/components/tracking-production-dialog";

const item = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingItemSchema.parse(trackingItem(overrides));
const onOpenChange = vi.fn();

function renderDialog(options: { item?: ReturnType<typeof item>; correction?: boolean } = {}) {
    return render(<TrackingProductionDialog open onOpenChange={onOpenChange} poSlug="po-a" item={options.item ?? item()} correction={options.correction ?? false} />);
}

beforeEach(() => {
    mutate.mockReset();
    refresh.mockClear();
    onOpenChange.mockReset();
});

describe("TrackingProductionDialog", () => {
    test("fills the saved production and sends the expected revision (AC18, AC41)", async () => {
        renderDialog();
        expect((screen.getByLabelText("Mulai (rencana)") as HTMLInputElement).value).toBe("2026-11-01");
        fireEvent.change(screen.getByLabelText("Catatan kendala"), { target: { value: " Menunggu bahan " } });
        fireEvent.change(screen.getByLabelText("Selesai (rencana)"), { target: { value: "2026-12-05" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toEqual({
            poSlug: "po-a",
            poItemSlug: "item-a",
            body: {
                expected_revision: 2,
                stage: "IN_PRODUCTION",
                planned_start_date: "2026-11-01",
                planned_finish_date: "2026-12-05",
                actual_start_date: "2026-11-02",
                actual_finish_date: null,
                blocker_note: "Menunggu bahan",
            },
        });
    });

    test("starts a first save at WAITING with revision 0 (AC21)", async () => {
        renderDialog({ item: item({ production: null }) });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ body: { expected_revision: 0, stage: "WAITING" } });
    });

    test("shows a field error for a finish date before its start and does not save", async () => {
        renderDialog();
        fireEvent.change(screen.getByLabelText("Selesai (aktual)"), { target: { value: "2026-10-01" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Tanggal selesai tidak boleh sebelum tanggal mulai")).toBeTruthy();
        expect(mutate).not.toHaveBeenCalled();
    });

    test("requires a reason on a completed PO (AC29)", async () => {
        renderDialog({ correction: true });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Alasan koreksi wajib diisi")).toBeTruthy();
        expect(mutate).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText(/Alasan koreksi/), { target: { value: "Tanggal salah" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ body: { reason: "Tanggal salah" } });
    });

    test("closes after a successful save", async () => {
        mutate.mockImplementation((_variables, options) => options.onSuccess?.());
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("keeps the attempted input after a stale save until the user reloads", async () => {
        mutate.mockImplementation((_variables, options) => options.onError?.(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" })));
        renderDialog();
        fireEvent.change(screen.getByLabelText("Catatan kendala"), { target: { value: "Kendala baru" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Data sudah berubah. Muat ulang sebelum menyimpan lagi.")).toBeTruthy();
        expect((screen.getByLabelText("Catatan kendala") as HTMLTextAreaElement).value).toBe("Kendala baru");
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    });

    test("starts from the newer revision after a reload", async () => {
        mutate.mockImplementation((_variables, options) => options.onError?.(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" })));
        const view = renderDialog();
        fireEvent.change(screen.getByLabelText("Catatan kendala"), { target: { value: "Kendala baru" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await screen.findByText("Data sudah berubah. Muat ulang sebelum menyimpan lagi.");
        view.rerender(
            <TrackingProductionDialog
                open
                onOpenChange={onOpenChange}
                poSlug="po-a"
                item={item({ production: { ...trackingItem().production, revision: 3, blocker_note: "Dari server" } })}
                correction={false}
            />,
        );
        await waitFor(() => expect((screen.getByLabelText("Catatan kendala") as HTMLTextAreaElement).value).toBe("Dari server"));
        expect(screen.queryByText("Data sudah berubah. Muat ulang sebelum menyimpan lagi.")).toBeNull();
    });

    test("shows another server error in the form", async () => {
        mutate.mockImplementation((_variables, options) => options.onError?.(new ApiClientError(409, "PO tidak dapat diubah", { success: false, code: "PO_NOT_EDITABLE" })));
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect((await screen.findByRole("alert")).textContent).toBe("PO tidak dapat diubah");
    });
});
