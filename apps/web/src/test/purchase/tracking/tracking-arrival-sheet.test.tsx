// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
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

import { TrackingArrivalSheet } from "@/features/purchase/tracking/components/tracking-arrival-sheet";

const row = ResponsePurchaseTrackingShipmentSchema.parse(
    shipment({
        reference: "SJ-OASE-0001",
        revision: 3,
        items: [{ po_item_slug: "item-a", rm_code: "RM-A", rm_name: "Bahan A", unit: "KG", quantity: 600, arrival_room_qty: 1000 }],
    }),
);
const onOpenChange = vi.fn();
const view = (store = signInWith(WRITER_PERMISSIONS)) =>
    render(<TrackingArrivalSheet open onOpenChange={onOpenChange} poSlug="po-a" shipment={row} />, { store });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Tandai Tiba" }));

const MB = 1024 * 1024;
const fileOf = (name: string, size = 10, type = "application/pdf"): File => {
    const file = new File(["x"], name, { type });
    Object.defineProperty(file, "size", { value: size });
    return file;
};
const fileInputs = (): HTMLInputElement[] => Array.from(document.querySelectorAll<HTMLInputElement>('input[type="file"]'));
const sjInput = () => fileInputs()[0] as HTMLInputElement;
const packingInput = () => fileInputs()[1] as HTMLInputElement;
const choose = (input: HTMLInputElement, ...files: File[]) => fireEvent.change(input, { target: { files } });
const sjArea = () => screen.getByRole("group", { name: /Surat Jalan \(wajib\)/ });
const packingArea = () => screen.getByRole("group", { name: /Packing List \(opsional\)/ });
const chooseWarehouse = () => fireEvent.change(screen.getByLabelText("Gudang QC"), { target: { value: "qc-pusat" } });

beforeEach(() => {
    mutateAsync.mockReset();
    refresh.mockReset();
    onOpenChange.mockReset();
    retryOptions.mockReset();
    optionsError = false;
    pending = false;
});

describe("TrackingArrivalSheet", () => {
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
        choose(sjInput(), fileOf("sj.pdf"));
        submit();
        expect(await screen.findByText("Gudang QC wajib dipilih")).toBeTruthy();
        expect(mutateAsync).not.toHaveBeenCalled();
    });

    test("sends the arrival with the shipment revision and the Surat Jalan file, tells the QC code and closes (AC1, AC18)", async () => {
        const store = signInWith(WRITER_PERMISSIONS);
        mutateAsync.mockResolvedValueOnce({ qc_incoming: { slug: "qci-1", code: "QCI-0003", status: "AWAITING_RECEIPT" } });
        view(store);
        const sj = fileOf("sj.pdf");
        chooseWarehouse();
        choose(sjInput(), sj);
        submit();
        await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
        expect(mutateAsync.mock.calls[0]?.[0]).toEqual({
            poSlug: "po-a",
            shipmentSlug: "ship-a",
            body: expect.objectContaining({ expected_revision: 3, qc_warehouse_slug: "qc-pusat", sj_number: "SJ-OASE-0001", sj_date: "2026-11-12" }),
            sj_files: [{ id: expect.any(String), file: sj }],
            packing_list_files: [],
        });
        expect(mutateAsync.mock.calls[0]?.[0].body).not.toHaveProperty("sj_files");
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(store.get(notificationAtom).message).toBe("SJ-OASE-0001 ditandai tiba. Dokumen QC QCI-0003 dibuat.");
    });

    test("sends the Packing List file in its own list next to the Surat Jalan file (AC5)", async () => {
        mutateAsync.mockResolvedValueOnce({ qc_incoming: { slug: "qci-1", code: "QCI-0003", status: "AWAITING_RECEIPT" } });
        view();
        const sj = fileOf("sj.pdf");
        const packing = fileOf("packing.png", 20, "image/png");
        chooseWarehouse();
        choose(sjInput(), sj);
        choose(packingInput(), packing);
        submit();
        await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
        const sent = mutateAsync.mock.calls[0]?.[0];
        expect(sent.sj_files).toEqual([{ id: expect.any(String), file: sj }]);
        expect(sent.packing_list_files).toEqual([{ id: expect.any(String), file: packing }]);
    });

    test("gives the same file chosen twice two different selection ids", async () => {
        mutateAsync.mockResolvedValueOnce({ qc_incoming: { slug: "qci-1", code: "QCI-0003", status: "AWAITING_RECEIPT" } });
        view();
        chooseWarehouse();
        choose(sjInput(), fileOf("sj.pdf"));
        choose(sjInput(), fileOf("sj.pdf"));
        submit();
        await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
        const ids = mutateAsync.mock.calls[0]?.[0].sj_files.map((entry: { id: string }) => entry.id);
        expect(ids).toHaveLength(2);
        expect(ids[0]).not.toBe(ids[1]);
    });

    test("shows read-only shipment items before the arrival fields and keeps both file areas before Catatan (AC7)", () => {
        view();
        const before = (first: Element, second: Element) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
        const items = screen.getByRole("region", { name: "Item Pengiriman" });
        expect(before(screen.getByRole("heading", { name: "Item Pengiriman" }), screen.getByLabelText("Tanggal Tiba"))).toBe(true);
        expect(before(screen.getByLabelText(/Tanggal SJ/), sjArea())).toBe(true);
        expect(before(sjArea(), packingArea())).toBe(true);
        expect(before(packingArea(), screen.getByLabelText("Catatan"))).toBe(true);
        expect(items.querySelectorAll("input, textarea, select")).toHaveLength(0);
    });

    test("AC2: without a Surat Jalan file it names the Surat Jalan area and sends no request", async () => {
        view();
        chooseWarehouse();
        submit();
        expect(await within(sjArea()).findByText("File Surat Jalan wajib diunggah")).toBeTruthy();
        expect(mutateAsync).not.toHaveBeenCalled();
    });

    test("AC3: with only a Packing List file it still names the Surat Jalan area and sends no request", async () => {
        view();
        chooseWarehouse();
        choose(packingInput(), fileOf("packing.pdf"));
        submit();
        expect(await within(sjArea()).findByText("File Surat Jalan wajib diunggah")).toBeTruthy();
        expect(within(packingArea()).queryByText("File Surat Jalan wajib diunggah")).toBeNull();
        expect(mutateAsync).not.toHaveBeenCalled();
    });

    test("choosing a Surat Jalan file clears the required message of the area", async () => {
        view();
        chooseWarehouse();
        submit();
        await within(sjArea()).findByText("File Surat Jalan wajib diunggah");
        choose(sjInput(), fileOf("sj.pdf"));
        expect(within(sjArea()).queryByText("File Surat Jalan wajib diunggah")).toBeNull();
    });

    test("AC15: another file type is refused in its area before any request", () => {
        view();
        choose(sjInput(), fileOf("sj.docx", 10, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"));
        expect(within(sjArea()).getByText("Tipe file harus PDF, JPG, PNG, atau WebP")).toBeTruthy();
        expect(within(sjArea()).queryByText("sj.docx")).toBeNull();
        expect(mutateAsync).not.toHaveBeenCalled();
    });

    test("BR9: a file over 50 MB is refused in its area", () => {
        view();
        choose(packingInput(), fileOf("big.pdf", 50 * MB + 1));
        expect(within(packingArea()).getByText("Ukuran file maksimal 50 MB")).toBeTruthy();
    });

    test("BR9: the sixth file is refused in the area with the wording of ui.md and the five stay", () => {
        view();
        choose(sjInput(), fileOf("1.pdf"), fileOf("2.pdf"), fileOf("3.pdf"));
        choose(packingInput(), fileOf("4.pdf"), fileOf("5.pdf"));
        choose(sjInput(), fileOf("6.pdf"));
        expect(within(sjArea()).getByText("Maksimal 5 file per simpan. Tambah file lain di halaman dokumen QC.")).toBeTruthy();
        expect(screen.queryByText("6.pdf")).toBeNull();
        expect(screen.getByText("5.pdf")).toBeTruthy();
    });

    test("BR9: a file that brings the total over 100 MB is refused in the area with the wording of ui.md", () => {
        view();
        choose(sjInput(), fileOf("a.pdf", 50 * MB));
        choose(packingInput(), fileOf("b.pdf", 50 * MB));
        choose(sjInput(), fileOf("c.pdf", 1));
        expect(within(sjArea()).getByText("Total ukuran file maksimal 100 MB per simpan. Tambah file lain di halaman dokumen QC.")).toBeTruthy();
        expect(screen.queryByText("c.pdf")).toBeNull();
    });

    test("lists a chosen file with its size and removes it with its control; Batal drops the files on the next open", () => {
        const first = view();
        choose(sjInput(), fileOf("sj.pdf", 2048));
        expect(within(sjArea()).getByText("sj.pdf")).toBeTruthy();
        expect(within(sjArea()).getByText("2 KB")).toBeTruthy();
        fireEvent.click(within(sjArea()).getByRole("button", { name: "Hapus file sj.pdf" }));
        expect(within(sjArea()).queryByText("sj.pdf")).toBeNull();
        choose(sjInput(), fileOf("again.pdf"));
        first.unmount();
        view();
        expect(screen.queryByText("again.pdf")).toBeNull();
    });

    test("maps QC_SJ_DOCUMENT_REQUIRED from the server to the Surat Jalan area and keeps the dialog and the files", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(400, "File Surat Jalan wajib diunggah", { code: "QC_SJ_DOCUMENT_REQUIRED" }));
        view();
        chooseWarehouse();
        choose(sjInput(), fileOf("sj.pdf"));
        submit();
        expect(await within(sjArea()).findByText("File Surat Jalan wajib diunggah")).toBeTruthy();
        expect(within(sjArea()).getByText("sj.pdf")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("maps a file detail of a 422 to the area of that file", async () => {
        mutateAsync.mockRejectedValueOnce(
            new ApiClientError(422, "Data tidak valid", { details: [{ path: ["packing_list_files", 0], message: "Tipe file harus PDF, JPG, PNG, atau WebP" }] }),
        );
        view();
        chooseWarehouse();
        choose(sjInput(), fileOf("sj.pdf"));
        choose(packingInput(), fileOf("packing.pdf"));
        submit();
        expect(await within(packingArea()).findByText("Tipe file harus PDF, JPG, PNG, atau WebP")).toBeTruthy();
        expect(within(sjArea()).queryByText("Tipe file harus PDF, JPG, PNG, atau WebP")).toBeNull();
    });

    test("a server error without a field shows on the dialog and keeps the files (413)", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(413, "Ukuran file maksimal 50 MB", { code: "DOCUMENT_FILE_TOO_LARGE" }));
        view();
        chooseWarehouse();
        choose(sjInput(), fileOf("sj.pdf"));
        submit();
        expect((await screen.findByText("Ukuran file maksimal 50 MB")).getAttribute("role")).toBe("alert");
        expect(within(sjArea()).getByText("sj.pdf")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("shows a stale or double arrival (409) as an alert with Muat ulang and keeps the dialog open", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(409, "Pengiriman sudah tiba"));
        refresh.mockResolvedValueOnce(undefined);
        view();
        chooseWarehouse();
        choose(sjInput(), fileOf("sj.pdf"));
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
        chooseWarehouse();
        choose(sjInput(), fileOf("sj.pdf"));
        submit();
        expect(await screen.findByText("Gudang bukan QC Incoming")).toBeTruthy();
    });

    test("#397: a 422 ARRIVAL_ROOM_EXCEEDED message shows as the server sent it and keeps the dialog open", async () => {
        const message = "Jumlah Bahan A melebihi ruang tiba: 600 KG dikirim, ruang tiba 400 KG";
        mutateAsync.mockRejectedValueOnce(new ApiClientError(422, message, { code: "ARRIVAL_ROOM_EXCEEDED" }));
        view();
        fireEvent.change(screen.getByLabelText("Gudang QC"), { target: { value: "qc-pusat" } });
        // BR1: the dialog sends no request without a Surat Jalan file.
        choose(sjInput(), fileOf("sj.pdf"));
        submit();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toBe(message);
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("locks the buttons and both file areas while the request runs", () => {
        pending = true;
        view();
        expect((screen.getByRole("button", { name: "Menyimpan..." }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(true);
        expect(fileInputs()).toHaveLength(2);
        expect(fileInputs().every((input) => input.disabled)).toBe(true);
        expect(screen.getAllByRole("button", { name: /^Pilih file/ }).every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
    });
});
