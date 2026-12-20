/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { wireIncoming, wireIncomingItem } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";
import * as service from "@/features/qc/incoming/incoming.service";
import { useIncomingReceive, useIncomingReceiveSlot } from "@/features/qc/incoming/use.incoming";
import { IncomingReceiveDialog } from "@/features/qc/incoming/components/incoming-receive-dialog";

vi.mock("@/components/ui/form/date-picker", () => import("@/test/purchase/tracking/date-picker.stub"));
vi.mock("@/components/ui/form/select", () => import("@/test/purchase/tracking/select.stub"));

const ROLL = { unit: "ROLL", itemUnit: "PCS", ratio: { n: "500", d: "1" } };
const FG = { sku: "KTP-GOR", name: "Kertas Tester GOR", type: "FG" as const, unit: "PCS" };

const incomingOf = (items: Record<string, unknown>[], overrides: Record<string, unknown> = {}): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
    ...wireIncoming, items, timeline: [], attachments: [], ...overrides,
});

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("Terima Fisik at the QC Warehouse (AC40, AC41, AC47, AC16)", () => {
    let receiveMock: MockInstance<typeof service.receive>;
    // Q holds the main RM and the main FG Warehouse as the only destination choices (BR13).
    const DESTINATIONS = [
        { slug: "gudang-rm-a", name: "Gudang Utama RM", kind: "RM" as const },
        { slug: "gudang-fg-a", name: "Gudang Utama FG", kind: "FG" as const },
    ];
    // An arrival with a stored Surat Jalan: the dialog needs no file. The FG item has no pair: only its type counts.
    const arrival = (): ResponseQCIncomingDTO => incomingOf([
        wireIncomingItem({ slug: "item-rm", po_item_slug: "po-rm", lots: [] }, ROLL),
        wireIncomingItem({ slug: "item-fg", po_item_slug: "po-fg", delivery_note_qty: 100, allocated_qty: 100, lots: [], item_unit_qty: 100 }, FG),
    ], {
        status: "AWAITING_RECEIPT", delivery_note_number: "SJ-01", delivery_note_date: "2026-12-08", received_on: null,
        attachments: [{
            slug: "sj-0123", owner_type: "INCOMING", document_type: "DELIVERY_NOTE", title: "SJ", original_name: "sj.pdf", mime_type: "application/pdf",
            size_bytes: 2048, uploaded_by: "p@example.com", created_at: "2026-12-08T03:00:00.000Z", deleted_at: null,
        }],
    });
    function Host({ incoming }: { incoming: ResponseQCIncomingDTO }): ReactNode {
        const slot = useIncomingReceiveSlot();
        const receive = useIncomingReceive(incoming.slug, slot);
        return <IncomingReceiveDialog open onOpenChange={vi.fn()} incoming={incoming} receive={receive} reload={async () => true} />;
    }
    const dialog = () => within(screen.getByRole("dialog"));
    const options = (label: string) => Array.from((dialog().getByLabelText(label) as HTMLSelectElement).options).map((option) => option.textContent);

    beforeEach(() => {
        receiveMock = vi.spyOn(service, "receive");
        vi.spyOn(service, "destinationWarehouses").mockResolvedValue(DESTINATIONS);
    });

    it("AC13: states that the goods go into Gudang QC and shows the SJ quantity in ROLL with 1.500 PCS", async () => {
        render(<Host incoming={arrival()} />, { wrapper: setupQueryClient().wrapper });
        expect(dialog().getByText(/Masuk ke Gudang QC/)).toBeDefined();
        expect(dialog().getByText("SHR-10")).toBeDefined();
        expect(dialog().getAllByText("3 ROLL").length).toBeGreaterThan(0);
        expect(dialog().getAllByText("= 1.500 PCS").length).toBeGreaterThan(0);
    });

    it("AC40/AC41: every line offers the main RM holder; only the FG item line also offers the main FG holder", async () => {
        render(<Host incoming={arrival()} />, { wrapper: setupQueryClient().wrapper });
        await waitFor(() => expect(options("Tujuan Kertas Tester GOR")).toContain("Gudang Utama FG"));
        expect(options("Tujuan Kertas Tester GOR")).toEqual(["—", "Gudang Utama RM", "Gudang Utama FG"]);
        expect(options("Tujuan Shrink 10")).toEqual(["—", "Gudang Utama RM"]);
    });

    it("AC47: a refused receive shows the server message in the dialog and keeps it open", async () => {
        receiveMock.mockRejectedValueOnce(new ApiClientError(400, "Gudang QC berada di Sampah", { code: "STOCK_LOCATION_INVALID" }));
        render(<Host incoming={arrival()} />, { wrapper: setupQueryClient().wrapper });
        fireEvent.click(dialog().getByRole("button", { name: "Terima ke Gudang QC" }));
        expect((await screen.findByRole("alert")).textContent).toBe("Gudang QC berada di Sampah");
        expect(screen.getByRole("dialog")).toBeDefined();
    });

    // BR13 (FB1-f1-F1): the Tujuan field shows the refusal of a destination that is not the main holder.
    const REFUSAL = "Gudang tujuan harus gudang utama RM atau FG";

    it("BR13: a 422 QC_DESTINATION_NOT_ALLOWED with a path shows on the Tujuan field of that item only", async () => {
        receiveMock.mockRejectedValueOnce(new ApiClientError(422, REFUSAL, {
            code: "QC_DESTINATION_NOT_ALLOWED",
            details: [{ path: ["items", 1, "destination_warehouse_slug"], message: REFUSAL }],
        }));
        render(<Host incoming={arrival()} />, { wrapper: setupQueryClient().wrapper });
        fireEvent.click(dialog().getByRole("button", { name: "Terima ke Gudang QC" }));
        await waitFor(() => expect(dialog().getAllByText(REFUSAL)).toHaveLength(1));
        // The path names the FG line (index 1): one field shows it, and the dialog root does not repeat it.
        expect(dialog().queryByRole("alert")).toBeNull();
    });

    it("BR13: a 422 QC_DESTINATION_NOT_ALLOWED without a path shows the server message on every Tujuan field", async () => {
        receiveMock.mockRejectedValueOnce(new ApiClientError(422, REFUSAL, { code: "QC_DESTINATION_NOT_ALLOWED" }));
        render(<Host incoming={arrival()} />, { wrapper: setupQueryClient().wrapper });
        fireEvent.click(dialog().getByRole("button", { name: "Terima ke Gudang QC" }));
        await waitFor(() => expect(dialog().getAllByText(REFUSAL)).toHaveLength(2));
        expect(screen.getByRole("dialog")).toBeDefined();
    });

    it("AC16: an FG quantity field takes whole numbers; 10.5 is refused before any request", async () => {
        render(<Host incoming={arrival()} />, { wrapper: setupQueryClient().wrapper });
        const quantities = dialog().getAllByLabelText("Jumlah diterima") as HTMLInputElement[];
        expect(quantities[1]?.getAttribute("step")).toBe("1");
        expect(quantities[0]?.getAttribute("step")).toBe("0.01");
        fireEvent.change(quantities[1]!, { target: { value: "10.5" } });
        fireEvent.click(dialog().getByRole("button", { name: "Terima ke Gudang QC" }));
        expect(await screen.findByText("Jumlah harus bilangan bulat dalam PCS")).toBeDefined();
        expect(receiveMock).not.toHaveBeenCalled();
    });
});

