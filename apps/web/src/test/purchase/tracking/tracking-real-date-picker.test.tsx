// @vitest-environment jsdom
// These tests keep the real shared form components (no date picker stub): the production dialog has no calendar (BR35)
// and the shipment sheet has one date picker, `Tanggal Kirim` (BR39).
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import {
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingItemSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { detail, shipment, trackingItem } from "./fixtures";
import { WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

type MutateOptions = { onSuccess?: () => void; onError?: (error: unknown) => void; onSettled?: () => void };
const productionMutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
let detailState: { data?: unknown; isPending: boolean; isError: boolean; refetch: () => void };
let shipmentState: { data?: unknown; isPending: boolean; isError: boolean; refetch: () => void };

vi.mock("@/features/qc/incoming/use.incoming", () => import("./incoming-hooks.stub"));
vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useActionTrackingDocumentDelete: () => ({ ready: false, isPending: false, remove: vi.fn() }),
    useFormTrackingBatchCreate: () => ({ mutate: productionMutate, isPending: false }),
    useFormTrackingBatchUpdate: () => ({ mutate: productionMutate, isPending: false }),
    useActionTrackingBatchDelete: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useTrackingDetail: () => detailState,
    useTrackingShipment: () => shipmentState,
    useFormTrackingShipment: () => {
        const command = () => ({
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
            submit: async () => ({ sent: true as const, response: { slug: "ship-a" } }),
            resend: async () => ({ sent: false as const, reason: "blocked" as const }),
            checkData: async () => true,
            discard: () => {},
        });
        return { create: command(), update: command() };
    },
}));
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => vi.fn(),
    useBlocker: () => ({ status: "idle", proceed: undefined, reset: undefined }),
}));

import { TrackingBatchDialog } from "@/features/purchase/tracking/components/tracking-batch-dialog";
import { TrackingShipmentSheet } from "@/features/purchase/tracking/components/tracking-shipment-sheet";

const refetch = vi.fn();
let store: ReturnType<typeof signInWith>;

beforeEach(() => {
    productionMutate.mockReset();
    store = signInWith(WRITER_PERMISSIONS);
    detailState = { data: ResponsePurchaseTrackingDetailSchema.parse(detail()), isPending: false, isError: false, refetch };
    shipmentState = { data: ResponsePurchaseTrackingShipmentSchema.parse(shipment()), isPending: false, isError: false, refetch };
});

describe("no calendar in the production dialog (BR35, AC49)", () => {
    test("the batch dialog shows the start and the estimate as text and has no date picker", () => {
        const item = ResponsePurchaseTrackingItemSchema.parse(trackingItem());
        render(
            <TrackingBatchDialog open onOpenChange={vi.fn()} poSlug="po-a" item={item} batch={null} liveItem={item} capabilities={{ mode: "EDIT", can_write: true }} onReload={vi.fn()} />,
            { store },
        );
        const dialog = screen.getByRole("dialog");
        expect(dialog.querySelector("input[type=date]")).toBeNull();
        expect(within(dialog).queryByRole("button", { name: /Hapus tanggal|Pilih tanggal|tanggal/i })).toBeNull();
        expect(within(dialog).getByText("Mulai Produksi")).toBeTruthy();
        expect(within(dialog).getByText("Estimasi Selesai")).toBeTruthy();
    });
});

describe("Tanggal Kirim is a date picker (BR39, AC59, AC60, AC61)", () => {
    afterEach(() => { vi.useRealTimers(); });
    const freezeAt = (iso: string) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(iso));
    };

    test("AC59: a new shipment shows today in the picker button and no native date input", () => {
        freezeAt("2027-03-10T03:00:00.000Z");
        detailState = { data: ResponsePurchaseTrackingDetailSchema.parse(detail({ po_date: "2027-03-05T00:00:00.000Z" })), isPending: false, isError: false, refetch };
        render(<TrackingShipmentSheet open onOpenChange={() => {}} poSlug="po-a" />, { store });
        const trigger = screen.getByRole("button", { name: "Tanggal Kirim" });
        expect(trigger.textContent).toContain("10 Maret 2027");
        expect(screen.getByRole("dialog").querySelector("input[type=date]")).toBeNull();
        expect(screen.queryByTestId("shipment-ship-date")).toBeNull();
    });

    test("AC60: the calendar disables the days after today and before the PO date", () => {
        freezeAt("2027-03-10T03:00:00.000Z");
        detailState = { data: ResponsePurchaseTrackingDetailSchema.parse(detail({ po_date: "2027-03-05T00:00:00.000Z" })), isPending: false, isError: false, refetch };
        render(<TrackingShipmentSheet open onOpenChange={() => {}} poSlug="po-a" />, { store });
        fireEvent.click(screen.getByRole("button", { name: "Tanggal Kirim" }));
        const day = (label: string) => screen.getByRole("button", { name: new RegExp(`(^|\\D)${label} Maret 2027`) }) as HTMLButtonElement;
        expect(day("11").disabled).toBe(true);
        expect(day("4").disabled).toBe(true);
        expect(day("5").disabled).toBe(false);
        expect(day("10").disabled).toBe(false);
    });

    test("AC61: after Terima Fisik the stored ship date shows as text and cannot change", () => {
        shipmentState = { data: ResponsePurchaseTrackingShipmentSchema.parse(shipment({ arrived_on: "2026-11-20T00:00:00.000Z", is_received: true })), isPending: false, isError: false, refetch };
        render(<TrackingShipmentSheet open onOpenChange={() => {}} poSlug="po-a" shipmentSlug="ship-a" />, { store });
        expect(screen.getByTestId("shipment-ship-date").textContent).toBe("12/11/2026");
        expect(screen.queryByRole("button", { name: "Tanggal Kirim" })).toBeNull();
    });
});
