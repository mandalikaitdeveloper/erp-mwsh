/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useForm } from "react-hook-form";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Form } from "@/components/ui/form/main";
import { wireIncoming, wireIncomingItem, wireIncomingLot } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";
import * as service from "@/features/qc/incoming/incoming.service";
import { useIncomingReceive, useIncomingReceiveSlot } from "@/features/qc/incoming/use.incoming";
import { IncomingReceiveDialog } from "@/features/qc/incoming/components/incoming-receive-dialog";
import { DecisionLotFieldset } from "@/features/qc/incoming/components/incoming-decision-lot";
import type { DecisionRow, DecisionValues } from "@/features/qc/incoming/incoming-forms";

vi.mock("@/components/ui/form/date-picker", () => import("@/test/purchase/tracking/date-picker.stub"));
vi.mock("@/components/ui/form/select", () => import("@/test/purchase/tracking/select.stub"));

const { countMock } = vi.hoisted(() => ({ countMock: vi.fn() }));
vi.mock("@/features/qc/incoming/use.incoming", async (original) => ({
    ...await original<typeof import("@/features/qc/incoming/use.incoming")>(),
    useIncomingCount: () => ({ mutateAsync: countMock, isPending: false }),
    useIncomingMutationSession: () => "dialog-session",
}));

import { IncomingCountDialog } from "@/features/qc/incoming/components/incoming-count-dialog";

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
        wireIncomingItem({ slug: "item-fg", po_item_slug: "po-fg", sj_qty: 100, allocated_qty: 100, lots: [], item_unit_qty: 100 }, FG),
    ], {
        status: "AWAITING_RECEIPT", sj_number: "SJ-01", sj_date: "2026-12-08", received_on: null,
        attachments: [{
            slug: "sj-0123", owner_type: "INCOMING", document_type: "SURAT_JALAN", title: "SJ", original_name: "sj.pdf", mime_type: "application/pdf",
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

describe("Count dialog units (AC14, AC16)", () => {
    const lotOf = (fields: Parameters<typeof wireIncomingLot>[1]) => wireIncomingLot({ counted_at: null, hold_qty: 0 }, fields);
    it("AC14: shows the received quantity in ROLL with PCS, and the final quantity of a difference in both", () => {
        const incoming = incomingOf([wireIncomingItem({ lots: [lotOf(ROLL)] }, ROLL)]);
        render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming} />, { wrapper: setupQueryClient().wrapper });
        const dialog = within(screen.getByRole("dialog"));
        expect(dialog.getByRole("group", { name: /Shrink 10/ })).toBeDefined();
        expect(dialog.getByText("SHR-10")).toBeDefined();
        expect(dialog.getByText((_, node) => node?.tagName === "P" && node.textContent?.replace(/\s+/g, " ").trim() === "SJ 3 ROLL · Diterima 3 ROLL = 1.500 PCS")).toBeDefined();
        fireEvent.click(dialog.getByRole("radio", { name: "Ada Selisih" }));
        fireEvent.change(dialog.getByRole("spinbutton", { name: /Hasil hitung fisik/ }), { target: { value: "2.9" } });
        expect(dialog.getByText((_, node) => node?.tagName === "SPAN" && node.textContent?.trim() === "Jumlah akhir 2,9 ROLL")).toBeDefined();
        expect(dialog.getByText("= 1.450 PCS")).toBeDefined();
    });

    it("AC16: an FG count of 10.5 is refused and sends nothing", async () => {
        const incoming = incomingOf([wireIncomingItem({ lots: [lotOf(FG)] }, FG)]);
        render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming} />, { wrapper: setupQueryClient().wrapper });
        const dialog = within(screen.getByRole("dialog"));
        fireEvent.click(dialog.getByRole("radio", { name: "Ada Selisih" }));
        const actual = dialog.getByRole("spinbutton", { name: /Hasil hitung fisik/ });
        expect(actual.getAttribute("step")).toBe("1");
        fireEvent.change(actual, { target: { value: "10.5" } });
        fireEvent.change(dialog.getByRole("textbox", { name: "Alasan selisih" }), { target: { value: "Rusak" } });
        fireEvent.click(dialog.getByRole("button", { name: "Simpan Hitung" }));
        expect(await dialog.findByText("Jumlah harus bilangan bulat dalam PCS")).toBeDefined();
        expect(countMock).not.toHaveBeenCalled();
    });
});

describe("Decision lot fields units (AC15, AC16)", () => {
    function Harness({ fields }: { fields: Parameters<typeof wireIncomingItem>[1] }) {
        const incoming = incomingOf([wireIncomingItem({}, fields)]);
        const item = incoming.items![0]!;
        const lot = item.lots[0]!;
        const row: DecisionRow = {
            lot_slug: lot.slug, expected_lot_version: 2, include: true, good_touched: false,
            good_qty: 3, reject_qty: null, reason: "", notes: "",
        };
        const form = useForm<DecisionValues>({ defaultValues: { rows: [row], standard: "", standard_reason: "" } });
        return <Form methods={form} onSubmit={() => undefined}>
            <DecisionLotFieldset form={form} item={item} lot={lot} index={0} row={row} plan={undefined} loading={false} changed={false} disabled={false} standard={null} />
        </Form>;
    }

    it("AC15: shows SKU, name, the HOLD in ROLL with PCS, and the remaining HOLD", () => {
        render(<Harness fields={ROLL} />);
        const group = within(screen.getByRole("group", { name: /Shrink 10/ }));
        expect(group.getByText("SHR-10")).toBeDefined();
        expect(group.getByText("= 1.500 PCS")).toBeDefined();
        const hold = group.getByText(/Sisa HOLD sesudah keputusan/).textContent?.replace(/\s+/g, " ");
        expect(hold).toContain("HOLD 3 ROLL · Sisa HOLD sesudah keputusan 0 ROLL");
    });

    it("AC16: the GOOD and REJECT fields of an FG item step by 1; an RM item steps by 0.01", () => {
        const { unmount } = render(<Harness fields={FG} />);
        expect(screen.getByRole("spinbutton", { name: "GOOD" }).getAttribute("step")).toBe("1");
        expect(screen.getByRole("spinbutton", { name: "REJECT" }).getAttribute("step")).toBe("1");
        unmount();
        render(<Harness fields={ROLL} />);
        expect(screen.getByRole("spinbutton", { name: "GOOD" }).getAttribute("step")).toBe("0.01");
    });
});
