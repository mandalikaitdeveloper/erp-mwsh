// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { useForm } from "react-hook-form";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PERMISSIONS } from "@/shared/permissions";
import { Form } from "@/components/ui/form/main";
import { ResponsePurchaseTrackingItemSchema, ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { shipmentFormDefaults, type ShipmentFormValues } from "@/features/purchase/tracking/tracking-form.schema";
import { shipment, trackingItem } from "./fixtures";
import { WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

// The sheet reads the incoming version from the shipment response. A Purchasing user may lack `qc:incoming:read`, so the
// incoming detail read must never run: the mock of it throws.
const deleteMutate = vi.fn<(input: { attachment_slug: string; expected_version: number; reason: string }) => Promise<unknown>>();
vi.mock("@/features/qc/attachment/use.attachment", () => ({
    useAttachmentDelete: () => ({ mutateAsync: deleteMutate, isPending: false }),
}));
vi.mock("@/features/qc/incoming/use.incoming", () => ({
    useIncomingDetail: () => {
        throw new Error("The shipment sheet must not read the incoming detail.");
    },
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}));
vi.mock("@/components/ui/form/date-picker", () => import("./date-picker.stub"));
vi.mock("@/components/ui/form/select", () => import("./select.stub"));

import { TrackingShipmentDocuments } from "@/features/purchase/tracking/components/tracking-shipment-documents";

const WAREHOUSES = { options: [], finishGoodsOptions: [], isLoading: false, emptyMessage: null, isError: false, retry: vi.fn() };
const doc = (slug: string, type: string) => ({ slug, file_name: `${slug}.pdf`, document_type: type, size: 10, url: "https://files.test/x.pdf" });
const item = ResponsePurchaseTrackingItemSchema.parse(trackingItem());
const parse = (incoming: Record<string, unknown>) =>
    ResponsePurchaseTrackingShipmentSchema.parse(shipment({ qc_incoming: incoming, documents: [doc("att-1", "DELIVERY_NOTE"), doc("att-2", "PACKING_LIST")] }));

function Harness({ saved }: { saved: ReturnType<typeof parse> }) {
    const form = useForm<ShipmentFormValues>({ defaultValues: shipmentFormDefaults(saved, [item]) });
    return (
        <Form methods={form} onSubmit={(event) => event.preventDefault()}>
            <TrackingShipmentDocuments form={form} category="IMPORT" saved={saved} warehouses={WAREHOUSES} locked={false} disabled={false} />
        </Form>
    );
}
const view = (saved: ReturnType<typeof parse>, permissions: string[]) =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <Harness saved={saved} />
        </QueryClientProvider>,
        { store: signInWith(permissions) },
    );

// Purchasing: tracking write, QC create, and the category receive key; no `qc:incoming:read`.
const PURCHASING = [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive];

beforeEach(() => {
    deleteMutate.mockReset();
    deleteMutate.mockResolvedValue({});
});

describe("stored document delete without the QC incoming read key", () => {
    test("a user without qc:incoming:read sees the delete and sends the version of the shipment response", async () => {
        view(parse({ slug: "qci-1", code: "QCI-0001", status: "AWAITING_RECEIPT", version: 7 }), PURCHASING);
        fireEvent.click(screen.getByRole("button", { name: "Hapus dokumen att-1.pdf" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Catatan"), { target: { value: "File salah" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));
        await waitFor(() => expect(deleteMutate).toHaveBeenCalledWith({ attachment_slug: "att-1", expected_version: 7, reason: "File salah" }));
    });

    test("without a version in the response there is no delete control", () => {
        view(parse({ slug: "qci-1", code: "QCI-0001", status: "AWAITING_RECEIPT" }), PURCHASING);
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
    });
});
