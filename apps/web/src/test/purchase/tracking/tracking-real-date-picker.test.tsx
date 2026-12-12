// @vitest-environment jsdom
// These tests keep the real shared DatePickerForm (no stub): clearing a date must reach the API as `null`.
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import {
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingItemSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { detail, shipment, trackingItem } from "./fixtures";
import { WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

type MutateOptions = { onSuccess?: () => void; onError?: (error: unknown) => void; onSettled?: () => void };
const productionMutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
const updateMutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
let detailState: { data?: unknown; isPending: boolean; isError: boolean; refetch: () => void };
let shipmentState: { data?: unknown; isPending: boolean; isError: boolean; refetch: () => void };

vi.mock("@/features/qc/incoming/use.incoming", () => import("./incoming-hooks.stub"));
vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useActionTrackingDocumentDelete: () => ({ ready: false, isPending: false, remove: vi.fn() }),
    useFormTrackingProduction: () => ({ mutate: productionMutate, isPending: false }),
    useTrackingDetail: () => detailState,
    useTrackingShipment: () => shipmentState,
    useFormTrackingShipment: () => {
        const command = (mutate: typeof updateMutate) => ({
            status: "idle",
            isSaving: false,
            resending: false,
            attempt: null,
            postReplayRejection: null,
            firstSendFailure: null,
            acknowledge: () => false,
            canResend: false,
            error: null,
            reloadError: null,
            submit: async (variables: unknown) => { mutate(variables, {}); return { sent: true as const, response: { slug: "ship-a" } }; },
            resend: async () => ({ sent: false as const, reason: "blocked" as const }),
            checkData: async () => true,
            discard: () => {},
        });
        return { create: command(vi.fn()), update: command(updateMutate) };
    },
}));
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => vi.fn(),
    useBlocker: () => ({ status: "idle", proceed: undefined, reset: undefined }),
}));

import { TrackingProductionDialog } from "@/features/purchase/tracking/components/tracking-production-dialog";
import { TrackingShipmentSheet } from "@/features/purchase/tracking/components/tracking-shipment-sheet";

const refetch = vi.fn();

let store: ReturnType<typeof signInWith>;

beforeEach(() => {
    productionMutate.mockReset();
    updateMutate.mockReset();
    store = signInWith(WRITER_PERMISSIONS);
    detailState = { data: ResponsePurchaseTrackingDetailSchema.parse(detail()), isPending: false, isError: false, refetch };
    shipmentState = { data: ResponsePurchaseTrackingShipmentSchema.parse(shipment()), isPending: false, isError: false, refetch };
});

describe("real DatePickerForm", () => {
    test("clearing a production date sends null", async () => {
        const item = ResponsePurchaseTrackingItemSchema.parse(trackingItem());
        render(
            <TrackingProductionDialog
                open
                onOpenChange={vi.fn()}
                poSlug="po-a"
                item={item}
                liveItem={item}
                capabilities={{ mode: "EDIT", can_write: true }}
                onReload={vi.fn()}
            />,
            { store },
        );
        const dialog = screen.getByRole("dialog");
        const start = within(dialog).getByText("Mulai aktual (supplier)").closest("div") as HTMLElement;
        fireEvent.click(within(start).getByRole("button", { name: "Hapus tanggal" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(productionMutate).toHaveBeenCalledTimes(1));
        expect(productionMutate.mock.calls[0]?.[0]).toMatchObject({ body: { actual_start_date: null } });
    });

    test("clearing the start date while days are saved asks for the start date and does not save (BR17)", async () => {
        const item = ResponsePurchaseTrackingItemSchema.parse(trackingItem({ production: { ...trackingItem().production, production_days: 30 } }));
        render(
            <TrackingProductionDialog open onOpenChange={vi.fn()} poSlug="po-a" item={item} liveItem={item} capabilities={{ mode: "EDIT", can_write: true }} onReload={vi.fn()} />,
            { store },
        );
        const start = within(screen.getByRole("dialog")).getByText("Mulai Produksi").closest("div") as HTMLElement;
        fireEvent.click(within(start).getByRole("button", { name: "Hapus tanggal" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Isi Mulai Produksi terlebih dahulu.")).toBeTruthy();
        expect(productionMutate).not.toHaveBeenCalled();
    });

    test("clearing the ship date and the transit days of a shipment sends null for both", async () => {
        render(<TrackingShipmentSheet open onOpenChange={() => {}} poSlug="po-a" shipmentSlug="ship-a" />, { store });
        const shipped = screen.getByText("Tanggal Kirim").closest("div") as HTMLElement;
        fireEvent.click(within(shipped).getByRole("button", { name: "Hapus tanggal" }));
        fireEvent.change(screen.getByLabelText("Lama Pengiriman (hari)"), { target: { value: "" } });
        // BR12: clearing an existing ship date and ETA is a change of them, so the note is required.
        fireEvent.change(screen.getByLabelText(/Catatan/), { target: { value: "Jadwal belum pasti" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ body: { shipped_on: null, transit_days: null, note: "Jadwal belum pasti" } });
    });
});
