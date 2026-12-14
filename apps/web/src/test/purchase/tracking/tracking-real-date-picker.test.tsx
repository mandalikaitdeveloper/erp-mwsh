// @vitest-environment jsdom
// These tests keep the real shared form components (no date picker stub): since Amendment S3-B (BR35) the production
// dialog and the shipment sheet have no calendar at all, not even a button that opens one.
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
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

describe("no calendar in the production dialog and the shipment sheet (BR35, AC49, AC53)", () => {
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

    test("AC53: the shipment sheet of a new shipment shows Tanggal Kirim as 'Hari ini (...)' text and has no date picker for it", () => {
        render(<TrackingShipmentSheet open onOpenChange={() => {}} poSlug="po-a" />, { store });
        const shipDate = screen.getByTestId("shipment-ship-date");
        expect(shipDate.textContent).toMatch(/^Hari ini \(\d{2}\/\d{2}\/\d{4}\)$/);
        expect(screen.queryByLabelText("Tanggal Kirim")).toBeNull();
        expect(screen.queryByRole("button", { name: /Hapus Tanggal Kirim|Hapus tanggal/i })).toBeNull();
    });

    test("AC53: a saved shipment shows its stored ship date as text and cannot change it", () => {
        render(<TrackingShipmentSheet open onOpenChange={() => {}} poSlug="po-a" shipmentSlug="ship-a" />, { store });
        expect(screen.getByTestId("shipment-ship-date").textContent).toBe("12/11/2026");
        expect(screen.queryByLabelText("Tanggal Kirim")).toBeNull();
    });
});
