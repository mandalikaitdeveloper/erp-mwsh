// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { shipment } from "./fixtures";
import { WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

const mutateAsync = vi.fn();
const refresh = vi.fn();
let pending = false;

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useFormTrackingArrival: () => ({ mutateAsync, isPending: pending }),
    useRefreshTracking: () => refresh,
}));
const retryOptions = vi.fn();
let optionsError = false;
vi.mock("@/features/qc/incoming/use.incoming", () => ({
    useQCWarehouseOptions: () => ({ options: [{ value: "qc-pusat", label: "QC Incoming Pusat" }], isLoading: false, emptyMessage: null, isError: optionsError, retry: retryOptions }),
}));
vi.mock("@/components/ui/form/date-picker", () => import("./date-picker.stub"));
vi.mock("@/components/ui/form/select", () => import("./select.stub"));

import { TrackingArrivalDialog } from "@/features/purchase/tracking/components/tracking-arrival-dialog";

const row = ResponsePurchaseTrackingShipmentSchema.parse(
    shipment({
        reference: "SJ-OASE-0001",
        revision: 3,
        items: [{ po_item_slug: "item-a", rm_code: "RM-A", rm_name: "Bahan A", unit: "KG", quantity: 600, arrival_room_qty: 1000 }],
    }),
);
const onOpenChange = vi.fn();
const view = (store = signInWith(WRITER_PERMISSIONS)) =>
    render(<TrackingArrivalDialog open onOpenChange={onOpenChange} poSlug="po-a" shipment={row} />, { store });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Tandai Tiba" }));

beforeEach(() => {
    mutateAsync.mockReset();
    refresh.mockReset();
    onOpenChange.mockReset();
    retryOptions.mockReset();
    optionsError = false;
    pending = false;
});

describe("TrackingArrivalDialog", () => {
    test("CF1-F1: a failed warehouse options read shows a field error under Gudang QC and Coba lagi reads it again", () => {
        optionsError = true;
        view();
        expect(screen.getByText("Pilihan gudang QC gagal dimuat.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(retryOptions).toHaveBeenCalledTimes(1);
    });

    test("CF1-F1: no options error shows no Coba lagi", () => {
        view();
        expect(screen.queryByText("Pilihan gudang QC gagal dimuat.")).toBeNull();
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });

    test("prefills the SJ from the shipment and shows the arrival room of each item", () => {
        view();
        expect(screen.getByRole("dialog", { name: /Tandai Tiba — SJ-OASE-0001/ })).toBeTruthy();
        expect((screen.getByLabelText(/Nomor SJ/) as HTMLInputElement).value).toBe("SJ-OASE-0001");
        expect((screen.getByLabelText(/Tanggal SJ/) as HTMLInputElement).value).toBe("2026-11-12");
        expect(screen.getByText(/Bahan A · 600 KG · Dapat tiba 1\.000 KG/)).toBeTruthy();
    });

    test("refuses a missing QC warehouse at the field and sends nothing (AC3)", async () => {
        view();
        submit();
        expect(await screen.findByText("Gudang QC wajib dipilih")).toBeTruthy();
        expect(mutateAsync).not.toHaveBeenCalled();
    });

    test("sends the arrival with the shipment revision, tells the QC code and closes (AC2, AC18)", async () => {
        const store = signInWith(WRITER_PERMISSIONS);
        mutateAsync.mockResolvedValueOnce({ qc_incoming: { slug: "qci-1", code: "QCI-0003", status: "AWAITING_RECEIPT" } });
        view(store);
        fireEvent.change(screen.getByLabelText("Gudang QC"), { target: { value: "qc-pusat" } });
        submit();
        await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
        expect(mutateAsync.mock.calls[0]?.[0]).toEqual({
            poSlug: "po-a",
            shipmentSlug: "ship-a",
            body: expect.objectContaining({ expected_revision: 3, qc_warehouse_slug: "qc-pusat", sj_number: "SJ-OASE-0001", sj_date: "2026-11-12" }),
        });
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(store.get(notificationAtom).message).toBe("SJ-OASE-0001 ditandai tiba. Dokumen QC QCI-0003 dibuat.");
    });

    test("shows a stale or double arrival (409) as an alert with Muat ulang and keeps the dialog open", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(409, "Pengiriman sudah tiba"));
        refresh.mockResolvedValueOnce(undefined);
        view();
        fireEvent.change(screen.getByLabelText("Gudang QC"), { target: { value: "qc-pusat" } });
        submit();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Pengiriman sudah tiba");
        expect(onOpenChange).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("maps a 422 detail to its field", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", { details: [{ path: ["qc_warehouse_slug"], message: "Gudang bukan QC Incoming" }] }));
        view();
        fireEvent.change(screen.getByLabelText("Gudang QC"), { target: { value: "qc-pusat" } });
        submit();
        expect(await screen.findByText("Gudang bukan QC Incoming")).toBeTruthy();
    });

    test("#397: a 422 ARRIVAL_ROOM_EXCEEDED message shows as the server sent it and keeps the dialog open", async () => {
        const message = "Jumlah Bahan A melebihi ruang tiba: 600 KG dikirim, ruang tiba 400 KG";
        mutateAsync.mockRejectedValueOnce(new ApiClientError(422, message, { code: "ARRIVAL_ROOM_EXCEEDED" }));
        view();
        fireEvent.change(screen.getByLabelText("Gudang QC"), { target: { value: "qc-pusat" } });
        submit();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toBe(message);
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("locks the buttons while the request runs", () => {
        pending = true;
        view();
        expect((screen.getByRole("button", { name: "Menyimpan..." }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(true);
    });
});
