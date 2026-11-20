/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

// Radix and cmdk measure their popovers; jsdom has neither API.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
Element.prototype.scrollIntoView = vi.fn();

const navigateMock = vi.fn();
const heldPermissions = new Set<string>();
const createMock = vi.fn();

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigateMock }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (permission: string) => heldPermissions.has(permission) }),
}));
vi.mock("@/features/qc/incoming/use.incoming", () => ({
    useIncomingCreate: () => ({ mutateAsync: createMock }),
    useQCWarehouseOptions: () => ({ options: [{ value: "wh-qc", label: "Gudang QC Utama" }], isLoading: false, emptyMessage: null }),
}));

import { ApiClientError } from "@/lib/api";
import { IncomingCreateDialog } from "@/features/qc/incoming/components/incoming-create-dialog";

const MB = 1024 * 1024;
const qc = { received_qc_qty: 0, count_adjustment_qty: 0, in_qc_qty: 0, supplier_received_qty: 0, legacy_settled_missing_qty: 0 };
// reason: the dialog reads only slug, version, and items of the PO; the full DTO has no bearing on these cases.
const po = {
    slug: "po-1",
    version: 5,
    items: [
        { slug: "poi-1", rm: { name: "Botol 50ml", uom: "PCS" }, open_qty: 100, qc: { ...qc, supplier_open_qty: 100, active_incoming_qty: 60 } },
        { slug: "poi-2", rm: { name: "Tutup Emas", uom: "PCS" }, open_qty: 30, qc: { ...qc, supplier_open_qty: 30, active_incoming_qty: 0 } },
    ],
} as unknown as ResponsePurchaseOrderDTO;

const fileOf = (name: string, size: number, type = "application/pdf"): File => {
    const file = new File(["x"], name, { type });
    Object.defineProperty(file, "size", { value: size });
    return file;
};

const inputs = (): HTMLInputElement[] => Array.from(document.querySelectorAll<HTMLInputElement>('input[type="file"]'));
const sjInput = () => inputs()[0]!;
const packingInput = () => inputs()[1]!;
const choose = (input: HTMLInputElement, ...files: File[]) => fireEvent.change(input, { target: { files } });
const area = (name: RegExp) => screen.getByRole("group", { name });

const onOpenChange = vi.fn();
const onCreated = vi.fn();
const renderDialog = () => render(<IncomingCreateDialog open onOpenChange={onOpenChange} po={po} onCreated={onCreated} />);

async function fillHeader() {
    fireEvent.change(screen.getByLabelText("Nomor SJ"), { target: { value: "SJ-001" } });
    fireEvent.click(screen.getByRole("combobox", { name: /gudang qc/i }));
    fireEvent.click(await screen.findByRole("option", { name: "Gudang QC Utama" }));
}
const save = () => fireEvent.click(screen.getByRole("button", { name: "Catat Kedatangan" }));

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T03:00:00.000Z"));
    heldPermissions.clear();
    heldPermissions.add("qc:incoming:read");
    createMock.mockReset();
    createMock.mockResolvedValue({ slug: "inc-1" });
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
});

describe("IncomingCreateDialog layout", () => {
    it("shows the two file areas, the help line, and the item labels of ui.md", () => {
        renderDialog();

        expect(area(/Surat Jalan \(wajib\)/)).toBeDefined();
        expect(area(/Packing List \(opsional\)/)).toBeDefined();
        expect(screen.getByText("Sisa PO baru berkurang saat QC Terima Fisik.")).toBeDefined();
        expect(screen.getByText(/Sisa supplier 100 PCS/)).toBeDefined();
        expect(screen.getByText(/Kedatangan aktif 60 PCS/)).toBeDefined();
        expect(screen.getByText(/Dapat dicatat 40 PCS/)).toBeDefined();
    });

    it("AC7: Qty SJ starts at the arrival room of each item", () => {
        renderDialog();

        const quantities = screen.getAllByLabelText("Qty SJ") as HTMLInputElement[];
        expect(quantities.map((input) => input.value)).toEqual(["40", "30"]);
    });
});

describe("IncomingCreateDialog save", () => {
    it("AC2: refuses to save without a Surat Jalan file, names the Surat Jalan area, and sends nothing", async () => {
        renderDialog();
        await fillHeader();
        choose(packingInput(), fileOf("packing.pdf", 10));

        save();

        expect(await within(area(/Surat Jalan \(wajib\)/)).findByText("File Surat Jalan wajib diunggah")).toBeDefined();
        expect(createMock).not.toHaveBeenCalled();
    });

    it("sends the payload, the Surat Jalan files, and the Packing List files in one call, with a selection id per file", async () => {
        renderDialog();
        await fillHeader();
        const sj = fileOf("sj.pdf", 10);
        const packing = fileOf("packing.png", 20, "image/png");
        choose(sjInput(), sj);
        choose(packingInput(), packing);

        save();

        await waitFor(() => expect(createMock).toHaveBeenCalledTimes(1));
        expect(createMock.mock.calls[0]).toEqual([
            {
                payload: {
                    po_slug: "po-1",
                    expected_po_version: 5,
                    sj_number: "SJ-001",
                    sj_date: "2026-11-20",
                    qc_warehouse_slug: "wh-qc",
                    notes: undefined,
                    items: [
                        { po_item_slug: "poi-1", sj_qty: 40 },
                        { po_item_slug: "poi-2", sj_qty: 30 },
                    ],
                },
                sj_files: [{ id: expect.any(String), file: sj }],
                packing_list_files: [{ id: expect.any(String), file: packing }],
            },
        ]);
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(onCreated).toHaveBeenCalledWith({ slug: "inc-1" });
        expect(navigateMock).toHaveBeenCalledWith({ to: "/qc/incoming/$slug", params: { slug: "inc-1" } });
    });

    it("gives the same file chosen twice two different selection ids (N5)", async () => {
        renderDialog();
        await fillHeader();
        choose(sjInput(), fileOf("sj.pdf", 10));
        choose(sjInput(), fileOf("sj.pdf", 10));

        save();

        await waitFor(() => expect(createMock).toHaveBeenCalledTimes(1));
        const ids = createMock.mock.calls[0]?.[0].sj_files.map((entry: { id: string }) => entry.id);
        expect(ids).toHaveLength(2);
        expect(ids[0]).not.toBe(ids[1]);
    });

    it("AC8: an edited Qty SJ goes to the request; AC9: a cleared Qty SJ leaves its item out", async () => {
        renderDialog();
        await fillHeader();
        choose(sjInput(), fileOf("sj.pdf", 10));
        const [first, second] = screen.getAllByLabelText("Qty SJ") as HTMLInputElement[];
        fireEvent.change(first!, { target: { value: "25" } });
        fireEvent.change(second!, { target: { value: "" } });

        save();

        await waitFor(() => expect(createMock).toHaveBeenCalledTimes(1));
        expect(createMock.mock.calls[0]?.[0].payload.items).toEqual([{ po_item_slug: "poi-1", sj_qty: 25 }]);
    });

    it("keeps the chosen files and the typed values when the save fails, and shows the server issue in the Surat Jalan area", async () => {
        createMock.mockRejectedValueOnce(new ApiClientError(400, "File Surat Jalan wajib diunggah", { code: "QC_SJ_DOCUMENT_REQUIRED" }));
        renderDialog();
        await fillHeader();
        choose(sjInput(), fileOf("sj.pdf", 10));

        save();

        expect(await within(area(/Surat Jalan \(wajib\)/)).findByText("File Surat Jalan wajib diunggah")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        expect(within(area(/Surat Jalan \(wajib\)/)).getByText("sj.pdf")).toBeDefined();
        expect((screen.getByLabelText("Nomor SJ") as HTMLInputElement).value).toBe("SJ-001");
    });

    it("shows a server error without a field on the dialog (413)", async () => {
        createMock.mockRejectedValueOnce(new ApiClientError(413, "Ukuran file maksimal 50 MB", { code: "DOCUMENT_FILE_TOO_LARGE" }));
        renderDialog();
        await fillHeader();
        choose(sjInput(), fileOf("sj.pdf", 10));

        save();

        expect((await screen.findByRole("alert")).textContent).toContain("Ukuran file maksimal 50 MB");
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    it("disables both areas and shows Menyimpan... while the save runs", async () => {
        let finish: (value: { slug: string }) => void = () => undefined;
        createMock.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
        renderDialog();
        await fillHeader();
        choose(sjInput(), fileOf("sj.pdf", 10));

        save();

        const busy = await screen.findByRole("button", { name: "Menyimpan..." });
        expect(busy.hasAttribute("disabled")).toBe(true);
        expect(inputs().every((input) => input.disabled)).toBe(true);
        expect(screen.getAllByRole("button", { name: /^Pilih file/ }).every((button) => button.hasAttribute("disabled"))).toBe(true);
        finish({ slug: "inc-1" });
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });
});

describe("IncomingCreateDialog files", () => {
    it("lists a chosen file with its size and removes it with its remove control", () => {
        renderDialog();
        choose(sjInput(), fileOf("sj.pdf", 2048));

        const sjArea = area(/Surat Jalan \(wajib\)/);
        expect(within(sjArea).getByText("sj.pdf")).toBeDefined();
        expect(within(sjArea).getByText("2 KB")).toBeDefined();

        fireEvent.click(within(sjArea).getByRole("button", { name: "Hapus file sj.pdf" }));
        expect(within(sjArea).queryByText("sj.pdf")).toBeNull();
    });

    it("refuses another file type in its area, before any request", () => {
        renderDialog();

        choose(packingInput(), fileOf("page.html", 10, "text/html"));

        const packingArea = area(/Packing List \(opsional\)/);
        expect(within(packingArea).getByText("Tipe file harus PDF, JPG, PNG, atau WebP")).toBeDefined();
        expect(within(packingArea).queryByText("page.html")).toBeNull();
        expect(createMock).not.toHaveBeenCalled();
    });

    it("refuses a file over 50 MB in its area", () => {
        renderDialog();

        choose(sjInput(), fileOf("big.pdf", 50 * MB + 1));

        expect(within(area(/Surat Jalan \(wajib\)/)).getByText("Ukuran file maksimal 50 MB")).toBeDefined();
    });

    it("refuses the sixth file across both areas and keeps the five chosen files", () => {
        renderDialog();
        choose(sjInput(), fileOf("1.pdf", 10), fileOf("2.pdf", 10), fileOf("3.pdf", 10));
        choose(packingInput(), fileOf("4.pdf", 10), fileOf("5.pdf", 10));

        choose(sjInput(), fileOf("6.pdf", 10));

        const sjArea = area(/Surat Jalan \(wajib\)/);
        expect(within(sjArea).getByText("Maksimal 5 file per simpan. Tambah file lain di halaman kedatangan.")).toBeDefined();
        expect(within(sjArea).queryByText("6.pdf")).toBeNull();
        expect(screen.queryByText("6.pdf")).toBeNull();
        expect(screen.getByText("5.pdf")).toBeDefined();
    });

    it("refuses a file that brings the total over 100 MB", () => {
        renderDialog();
        choose(sjInput(), fileOf("a.pdf", 50 * MB));
        choose(packingInput(), fileOf("b.pdf", 50 * MB));

        choose(sjInput(), fileOf("c.pdf", 1));

        expect(
            within(area(/Surat Jalan \(wajib\)/)).getByText("Total ukuran file maksimal 100 MB per simpan. Tambah file lain di halaman kedatangan."),
        ).toBeDefined();
        expect(screen.queryByText("c.pdf")).toBeNull();
    });

    it("clears the message of an area when the next file is accepted", () => {
        renderDialog();
        choose(sjInput(), fileOf("page.html", 10, "text/html"));
        expect(screen.getByText("Tipe file harus PDF, JPG, PNG, atau WebP")).toBeDefined();

        choose(sjInput(), fileOf("sj.pdf", 10));

        expect(screen.queryByText("Tipe file harus PDF, JPG, PNG, atau WebP")).toBeNull();
    });

    it("drops the chosen files when the dialog closes and opens again", () => {
        const view = render(<IncomingCreateDialog open onOpenChange={onOpenChange} po={po} />);
        choose(sjInput(), fileOf("sj.pdf", 10));
        expect(screen.getByText("sj.pdf")).toBeDefined();

        view.rerender(<IncomingCreateDialog open={false} onOpenChange={onOpenChange} po={po} />);
        view.rerender(<IncomingCreateDialog open onOpenChange={onOpenChange} po={po} />);

        expect(screen.queryByText("sj.pdf")).toBeNull();
    });
});
