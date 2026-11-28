/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const editMutate = vi.fn();
const destinationHook = vi.fn();
const incomingDetail = vi.hoisted(() => vi.fn());
const permission = vi.hoisted(() => ({ warehouseRead: true }));

vi.mock("@/features/qc/handover/use.handover", () => ({
    useHandoverCreate: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useHandoverEdit: () => ({ mutateAsync: editMutate, isPending: false }),
    useHandoverLotVersions: () => async () => new Map<string, number>(),
    useHandoverDestinationOptions: (input: unknown) => destinationHook(input),
}));
vi.mock("@/features/qc/incoming/use.incoming", () => ({
    useIncomingDetail: incomingDetail,
    useIncomingList: () => ({ data: { items: [] }, isLoading: false }),
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => key === "warehouse:read" && permission.warehouseRead }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/components/ui/form/date-picker", () => import("../../purchase/tracking/date-picker.stub"));
vi.mock("@/components/ui/form/select", async () => ({ ...(await import("../../purchase/tracking/select.stub")), SelectFilter: () => null }));

import { ApiClientError } from "@/lib/api";
import { ResponseQCHandoverSchema } from "@erp/shared/qc/handover/handover.schema";
import { HandoverEditor } from "@/features/qc/handover/components/handover-editor";
import { wireHandover, wireIncoming } from "../qc.fixtures";

const OPTIONS = [
    { value: "wh-rm", label: "Gudang RM", description: "RM" },
    { value: "wh-prod", label: "Produksi", description: "RM" },
];
const handover = (lot: Record<string, unknown> = {}, item: Record<string, unknown> = {}) => {
    const base = wireHandover.items[0]!;
    return ResponseQCHandoverSchema.parse({ ...wireHandover, items: [{ ...base, ...item, lot: { ...base.lot, ...lot } }] });
};
const view = (value = handover()) => render(<HandoverEditor open onOpenChange={vi.fn()} handover={value} />);
const lastHookInput = () => destinationHook.mock.calls.at(-1)?.[0] as { allowFg: boolean; carried: { slug: string } | null; canReadWarehouse: boolean };

beforeEach(() => {
    incomingDetail.mockReset().mockReturnValue({ data: undefined, isLoading: false });
    editMutate.mockReset();
    destinationHook.mockReset();
    destinationHook.mockReturnValue({ options: OPTIONS, isLoading: false, emptyMessage: null });
    permission.warehouseRead = true;
});

describe("HandoverEditor destination (AC12, AC13, Q9)", () => {
    it("preselects the source Incoming and offers its free GOOD lots", async () => {
        const source = { ...wireIncoming, items: [{ rm: { name: "Bahan A", uom: "KG" }, lots: [
            { slug: "lot-free", lot_code: "LOT-BEBAS", free_good_qty: 6 },
            { slug: "lot-allocated", lot_code: "LOT-ALOKASI", free_good_qty: 0 },
        ] }] };
        incomingDetail.mockImplementation((slug) => ({ data: slug === source.slug ? source : undefined, isLoading: false }));
        render(<HandoverEditor open onOpenChange={vi.fn()} sourceIncoming={source} />);
        expect(await screen.findByText(/LOT-BEBAS/)).toBeDefined();
        expect(screen.queryByText(/LOT-ALOKASI/)).toBeNull();
    });

    it("shows the saved destination of the document in Gudang Tujuan", () => {
        view();
        expect((screen.getByLabelText(/Gudang Tujuan/) as HTMLSelectElement).value).toBe("wh-rm");
    });

    it("sends the destination QC picked, not the lot destination (AC12)", async () => {
        editMutate.mockResolvedValueOnce({ slug: "hdo-1" });
        view();
        fireEvent.change(screen.getByLabelText(/Gudang Tujuan/), { target: { value: "wh-prod" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Revisi" }));
        await waitFor(() => expect(editMutate).toHaveBeenCalledTimes(1));
        expect(editMutate.mock.calls[0]?.[0]).toMatchObject({ source_warehouse_slug: "wh-qc", destination_warehouse_slug: "wh-prod", expected_version: 4 });
    });

    it("refuses an empty destination at the field and sends nothing", async () => {
        view();
        fireEvent.change(screen.getByLabelText(/Gudang Tujuan/), { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Revisi" }));
        await waitFor(() => expect(editMutate).not.toHaveBeenCalled());
        expect((screen.getByLabelText(/Gudang Tujuan/) as HTMLSelectElement).value).toBe("");
    });

    it("refuses a destination that is not among the options (FG for a non-tester lot, AB4)", async () => {
        destinationHook.mockReturnValue({ options: [OPTIONS[0]], isLoading: false, emptyMessage: null });
        view(ResponseQCHandoverSchema.parse({ ...wireHandover, destination_warehouse: { slug: "wh-fg", name: "Gudang FG" } }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Revisi" }));
        expect(await screen.findByText("Gudang tujuan tidak sesuai dengan lot yang dipilih.")).toBeTruthy();
        expect(editMutate).not.toHaveBeenCalled();
    });

    it("allows FG warehouses only when every lot is a paired Kertas Tester (AC13)", () => {
        view();
        expect(lastHookInput().allowFg).toBe(false);
        destinationHook.mockClear();
        view(handover({}, { fg: { code: "KTL-GOR", name: "Kertas Tester Landscape Gorgeous" } }));
        expect(lastHookInput().allowFg).toBe(true);
    });

    it("keeps the saved destination selectable and reads a lot without a destination as null", () => {
        view(handover({ destination_warehouse: null }));
        expect(lastHookInput().carried).toMatchObject({ slug: "wh-rm" });
        expect(screen.getByText(/Alkohol/)).toBeTruthy();
    });

    it("asks for the options only with the warehouse read key", () => {
        permission.warehouseRead = false;
        view();
        expect(lastHookInput().canReadWarehouse).toBe(false);
    });

    it("maps a 422 HANDOVER_DESTINATION_* answer to the Gudang Tujuan field (F-HOV-1)", async () => {
        editMutate.mockRejectedValueOnce(new ApiClientError(422, "Gudang FG hanya untuk Kertas Tester", { code: "HANDOVER_DESTINATION_NOT_ALLOWED" }));
        view();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Revisi" }));
        expect(await screen.findByText("Gudang FG hanya untuk Kertas Tester")).toBeTruthy();
        // The message sits next to the field, not in the form-level error.
        expect(screen.getByLabelText(/Gudang Tujuan/).parentElement?.textContent).toContain("Gudang FG hanya untuk Kertas Tester");
    });

    it("maps a 422 detail on destination_warehouse_slug to the same field", async () => {
        editMutate.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", { details: [{ path: ["destination_warehouse_slug"], message: "Gudang tujuan tidak valid" }] }));
        view();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Revisi" }));
        expect(await screen.findByText("Gudang tujuan tidak valid")).toBeTruthy();
        expect(screen.getByLabelText(/Gudang Tujuan/).parentElement?.textContent).toContain("Gudang tujuan tidak valid");
    });
});
