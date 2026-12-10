// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { useState } from "react";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError, ApiOutcomeUnknownError, apiErrorCode } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { notificationAtom } from "@/shared/store";
import { shipment } from "./fixtures";
import { WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

const mutateAsync = vi.fn();
const resendMutate = vi.fn();
const refresh = vi.fn();
let pending = false;

type FakeState = { status: "idle" | "failure" | "uncertain"; held: { key: string; error: ApiClientError } | null; resending: boolean; replay: boolean };
const IDLE: FakeState = { status: "idle", held: null, resending: false, replay: false };
// BRB-F1: the codes the server raises after its replay check, as the real hook lists them (use.tracking.ts).
const POST_REPLAY_CODES = ["STALE_VERSION", "PO_NOT_EDITABLE", "SHIPMENT_ALREADY_ARRIVED", "WAREHOUSE_STOCK_ROLE_INVALID", "QC_DESTINATION_NOT_ALLOWED"];

/**
 * The outcome layer as the sheet reads it. A confirmed rejection of the first send waits in `held` until the sheet
 * acknowledges it; a lost answer leaves the attempt uncertain, and a rejected resend keeps it uncertain.
 */
function useFakeArrivalOutcome() {
    const [state, setState] = useState<FakeState>(IDLE);
    const submit = async (variables: unknown) => {
        try {
            const response = await mutateAsync(variables);
            setState(IDLE);
            return { sent: true, response };
        } catch (error) {
            const confirmed = error instanceof ApiClientError && classifyMutationOutcome(error) === "failure";
            setState(confirmed ? { status: "failure", held: { key: "key-1", error: error as ApiClientError }, resending: false, replay: false } : { status: "uncertain", held: null, resending: false, replay: false });
            throw error;
        }
    };
    const resend = async () => {
        setState((previous) => ({ ...previous, resending: true }));
        try {
            const response = await resendMutate();
            setState(IDLE);
            return { sent: true, response };
        } catch (error) {
            // A resend answered with a listed post-replay code is a confirmed failure held until the sheet shows it.
            const listed = error instanceof ApiClientError && POST_REPLAY_CODES.includes(apiErrorCode(error) ?? "");
            setState(listed
                ? { status: "failure", held: { key: "key-1", error: error as ApiClientError }, resending: false, replay: true }
                : (previous) => ({ ...previous, resending: false }));
            throw error;
        }
    };
    return {
        submit,
        resend,
        acknowledge: () => { setState(IDLE); return true; },
        checkData: async () => true,
        discard: () => { setState(IDLE); return true; },
        status: state.status,
        isSaving: pending,
        resending: state.resending,
        attempt: null,
        canResend: state.status === "uncertain",
        error: state.held?.error ?? null,
        reloadError: null,
        postReplayRejection: state.replay && state.held ? { key: state.held.key, error: state.held.error, attempt: null } : null,
        firstSendFailure: state.held && !state.replay ? { key: state.held.key, error: state.held.error, attempt: null } : null,
    };
}

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useFormTrackingArrival: () => useFakeArrivalOutcome(),
    useRefreshTracking: () => refresh,
}));
const retryOptions = vi.fn();
let optionsError = false;
// The lookup returns the active RM warehouses only (BR12); a FG warehouse never reaches the Gudang tujuan list.
vi.mock("@/features/qc/incoming/use.incoming", () => ({
    useDestinationWarehouseOptions: () => ({
        options: [{ value: "gudang-rm-a", label: "Gudang RM A" }],
        finishGoodsOptions: [{ value: "gudang-fg-a", label: "Gudang FG A" }],
        isLoading: false,
        emptyMessage: null,
        isError: optionsError,
        retry: retryOptions,
    }),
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
const view = (store = signInWith(WRITER_PERMISSIONS), shipmentRow = row) =>
    render(<TrackingArrivalSheet open onOpenChange={onOpenChange} poSlug="po-a" shipment={shipmentRow} />, { store });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Tandai Tiba" }));

const MB = 1024 * 1024;
const fileOf = (name: string, size = 10, type = "application/pdf"): File => {
    const file = new File(["x"], name, { type });
    Object.defineProperty(file, "size", { value: size });
    return file;
};
const docInput = (): HTMLInputElement => document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
const area = () => screen.getByRole("group", { name: /Dokumen kedatangan/ });
const choose = (input: HTMLInputElement, ...files: File[]) => fireEvent.change(input, { target: { files } });
const setKind = (fileName: string, kind: "Surat Jalan" | "Packing List") => {
    fireEvent.keyDown(within(area()).getByRole("combobox", { name: `Jenis ${fileName}` }), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: kind }));
};
const chooseWarehouse = () => fireEvent.change(screen.getByLabelText("Gudang tujuan"), { target: { value: "gudang-rm-a" } });
const ARRIVAL_DOCUMENT_REQUIRED = "Lampirkan minimal 1 file Surat Jalan atau Packing List";
const ARRIVED = { qc_incoming: { slug: "qci-1", code: "QCI-0003", status: "AWAITING_RECEIPT" } };

beforeEach(() => {
    mutateAsync.mockReset();
    resendMutate.mockReset();
    refresh.mockReset();
    onOpenChange.mockReset();
    retryOptions.mockReset();
    optionsError = false;
    pending = false;
});

describe("TrackingArrivalSheet", () => {
    test("AC29: the Gudang tujuan select lists the RM warehouses only, has no QC warehouse, and is required", () => {
        view();
        const select = screen.getByLabelText("Gudang tujuan");
        expect(within(select).getByRole("option", { name: "Gudang RM A" })).toBeTruthy();
        expect(within(select).queryByRole("option", { name: "QC Incoming Pusat" })).toBeNull();
        expect(screen.queryByLabelText("Gudang QC")).toBeNull();
        expect(screen.getByText("Gudang tujuan", { selector: "label" }).textContent).toBe("Gudang tujuan");
    });

    test("AC31: a row without a Kertas Tester pair shows no Tujuan select of its own", () => {
        view();
        expect(screen.queryByLabelText(/^Tujuan /)).toBeNull();
    });

    test("CF1-F1: a failed warehouse options read shows a field error under Gudang tujuan and Coba lagi reads it again", () => {
        optionsError = true;
        view();
        expect(screen.getByText("Pilihan gudang tujuan gagal dimuat.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(retryOptions).toHaveBeenCalledTimes(1);
    });

    test("CF1-F1: no options error shows no Coba lagi", () => {
        view();
        expect(screen.queryByText("Pilihan gudang tujuan gagal dimuat.")).toBeNull();
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });

    test("prefills the SJ from the shipment and shows the arrival room of each item", () => {
        view();
        expect(screen.getByRole("dialog", { name: /Tandai Tiba — SJ-OASE-0001/ })).toBeTruthy();
        expect((screen.getByLabelText(/Nomor SJ/) as HTMLInputElement).value).toBe("SJ-OASE-0001");
        expect((screen.getByLabelText(/Tanggal SJ/) as HTMLInputElement).value).toBe("2026-11-12");
        expect(screen.getByText(/Bahan A · 600 KG · Dapat tiba 1\.000 KG/)).toBeTruthy();
    });

    test("AC6: a known reference SJ-01 and ship date 2026-12-08 prefill both SJ fields, and neither is marked required", () => {
        view(undefined, ResponsePurchaseTrackingShipmentSchema.parse(shipment({ reference: "SJ-01", shipped_on: "2026-12-08T00:00:00.000Z", revision: 3 })));
        expect((screen.getByLabelText(/Nomor SJ/) as HTMLInputElement).value).toBe("SJ-01");
        expect((screen.getByLabelText(/Tanggal SJ/) as HTMLInputElement).value).toBe("2026-12-08");
        expect(screen.getByText("Nomor SJ", { selector: "label" }).textContent).toBe("Nomor SJ");
        expect(screen.getByText("Tanggal SJ", { selector: "label" }).textContent).toBe("Tanggal SJ");
    });

    test("AC29: refuses a missing Gudang tujuan at the field and sends nothing", async () => {
        view();
        choose(docInput(), fileOf("sj.pdf"));
        submit();
        expect(await screen.findByText("Gudang tujuan wajib dipilih")).toBeTruthy();
        expect(mutateAsync).not.toHaveBeenCalled();
    });

    test("AC1: one Packing List file and no Surat Jalan file sends the arrival with packing_list_files only", async () => {
        mutateAsync.mockResolvedValueOnce(ARRIVED);
        view();
        const packing = fileOf("pl.pdf");
        chooseWarehouse();
        choose(docInput(), packing);
        submit();
        await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
        expect(mutateAsync.mock.calls[0]?.[0]).toEqual({
            poSlug: "po-a",
            shipmentSlug: "ship-a",
            body: expect.objectContaining({ expected_revision: 3, destination_warehouse_slug: "gudang-rm-a", sj_number: "SJ-OASE-0001", sj_date: "2026-11-12" }),
            sj_files: [],
            packing_list_files: [{ id: expect.any(String), file: packing }],
        });
        expect(mutateAsync.mock.calls[0]?.[0].body).not.toHaveProperty("packing_list_files");
    });

    test("AC2: a file switched to Surat Jalan goes to sj_files and tells the QC code and closes", async () => {
        const store = signInWith(WRITER_PERMISSIONS);
        mutateAsync.mockResolvedValueOnce(ARRIVED);
        view(store);
        const sj = fileOf("sj.pdf");
        chooseWarehouse();
        choose(docInput(), sj);
        setKind("sj.pdf", "Surat Jalan");
        submit();
        await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
        expect(mutateAsync.mock.calls[0]?.[0]).toEqual({
            poSlug: "po-a",
            shipmentSlug: "ship-a",
            body: expect.objectContaining({ expected_revision: 3, destination_warehouse_slug: "gudang-rm-a", sj_number: "SJ-OASE-0001", sj_date: "2026-11-12" }),
            sj_files: [{ id: expect.any(String), file: sj }],
            packing_list_files: [],
        });
        expect(mutateAsync.mock.calls[0]?.[0].body).not.toHaveProperty("sj_files");
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(store.get(notificationAtom).message).toBe("SJ-OASE-0001 ditandai tiba. Dokumen QC QCI-0003 dibuat.");
    });

    test("AC3: no file refuses the arrival at the document area with the Surat Jalan or Packing List message and sends no request", async () => {
        view();
        chooseWarehouse();
        submit();
        expect(await within(area()).findByText(ARRIVAL_DOCUMENT_REQUIRED)).toBeTruthy();
        expect(mutateAsync).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("AC5: an empty SJ number and an empty SJ date send the arrival without both fields", async () => {
        mutateAsync.mockResolvedValueOnce(ARRIVED);
        view();
        chooseWarehouse();
        choose(docInput(), fileOf("pl.pdf"));
        fireEvent.change(screen.getByLabelText(/Nomor SJ/), { target: { value: "" } });
        fireEvent.change(screen.getByLabelText(/Tanggal SJ/), { target: { value: "" } });
        submit();
        await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
        const body = mutateAsync.mock.calls[0]?.[0].body;
        expect(body).toEqual(expect.objectContaining({ expected_revision: 3, destination_warehouse_slug: "gudang-rm-a" }));
        expect(body).not.toHaveProperty("sj_number");
        expect(body).not.toHaveProperty("sj_date");
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("shows read-only shipment items before the arrival fields and keeps the document area before Catatan (AC7)", () => {
        view();
        const before = (first: Element, second: Element) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
        const items = screen.getByRole("region", { name: "Item Pengiriman" });
        expect(before(screen.getByRole("heading", { name: "Item Pengiriman" }), screen.getByLabelText("Tanggal Tiba"))).toBe(true);
        expect(before(screen.getByLabelText(/Tanggal SJ/), area())).toBe(true);
        expect(before(area(), screen.getByLabelText("Catatan"))).toBe(true);
        expect(items.querySelectorAll("input, textarea, select")).toHaveLength(0);
    });

    test("choosing a file clears the required message of the document area", async () => {
        view();
        chooseWarehouse();
        submit();
        await within(area()).findByText(ARRIVAL_DOCUMENT_REQUIRED);
        choose(docInput(), fileOf("sj.pdf"));
        expect(within(area()).queryByText(ARRIVAL_DOCUMENT_REQUIRED)).toBeNull();
    });

    test("AC15: another file type is refused in the area before any request", () => {
        view();
        choose(docInput(), fileOf("sj.docx", 10, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"));
        expect(within(area()).getByText("Tipe file harus PDF, JPG, PNG, atau WebP")).toBeTruthy();
        expect(within(area()).queryByText("sj.docx")).toBeNull();
        expect(mutateAsync).not.toHaveBeenCalled();
    });

    test("BR9: a file over 50 MB is refused in the area", () => {
        view();
        choose(docInput(), fileOf("big.pdf", 50 * MB + 1));
        expect(within(area()).getByText("Ukuran file maksimal 50 MB")).toBeTruthy();
    });

    test("BR9: the sixth file is refused in the area with the wording of ui.md and the five stay", () => {
        view();
        choose(docInput(), fileOf("1.pdf"), fileOf("2.pdf"), fileOf("3.pdf"), fileOf("4.pdf"), fileOf("5.pdf"));
        choose(docInput(), fileOf("6.pdf"));
        expect(within(area()).getByText("Maksimal 5 file per simpan. Tambah file lain di halaman dokumen QC.")).toBeTruthy();
        expect(screen.queryByText("6.pdf")).toBeNull();
        expect(screen.getByText("5.pdf")).toBeTruthy();
    });

    test("BR9: a file that brings the total over 100 MB is refused in the area with the wording of ui.md", () => {
        view();
        choose(docInput(), fileOf("a.pdf", 50 * MB));
        choose(docInput(), fileOf("b.pdf", 50 * MB));
        choose(docInput(), fileOf("c.pdf", 1));
        expect(within(area()).getByText("Total ukuran file maksimal 100 MB per simpan. Tambah file lain di halaman dokumen QC.")).toBeTruthy();
        expect(screen.queryByText("c.pdf")).toBeNull();
    });

    test("lists a chosen file with its size and removes it with its control; Batal drops the files on the next open", () => {
        const first = view();
        choose(docInput(), fileOf("sj.pdf", 2048));
        expect(within(area()).getByText("sj.pdf")).toBeTruthy();
        expect(within(area()).getByText("2 KB")).toBeTruthy();
        fireEvent.click(within(area()).getByRole("button", { name: "Hapus file sj.pdf" }));
        expect(within(area()).queryByText("sj.pdf")).toBeNull();
        choose(docInput(), fileOf("again.pdf"));
        first.unmount();
        view();
        expect(screen.queryByText("again.pdf")).toBeNull();
    });

    test("maps QC_ARRIVAL_DOCUMENT_REQUIRED from the server to the document area and keeps the dialog and the files", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(400, ARRIVAL_DOCUMENT_REQUIRED, { code: "QC_ARRIVAL_DOCUMENT_REQUIRED" }));
        view();
        chooseWarehouse();
        choose(docInput(), fileOf("pl.pdf"));
        submit();
        expect(await within(area()).findByText(ARRIVAL_DOCUMENT_REQUIRED)).toBeTruthy();
        expect(within(area()).getByText("pl.pdf")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("maps a file detail of a 422 to the document area of that file", async () => {
        mutateAsync.mockRejectedValueOnce(
            new ApiClientError(422, "Data tidak valid", { details: [{ path: ["packing_list_files", 0], message: "Tipe file harus PDF, JPG, PNG, atau WebP" }] }),
        );
        view();
        chooseWarehouse();
        choose(docInput(), fileOf("pl.pdf"));
        submit();
        expect(await within(area()).findByText("Tipe file harus PDF, JPG, PNG, atau WebP")).toBeTruthy();
        expect(within(area()).getByText("pl.pdf")).toBeTruthy();
    });

    test("a server error without a field shows on the dialog and keeps the files (413)", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(413, "Ukuran file maksimal 50 MB", { code: "DOCUMENT_FILE_TOO_LARGE" }));
        view();
        chooseWarehouse();
        choose(docInput(), fileOf("sj.pdf"));
        submit();
        expect((await screen.findByText("Ukuran file maksimal 50 MB")).getAttribute("role")).toBe("alert");
        expect(within(area()).getByText("sj.pdf")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("shows a stale or double arrival (409) as an alert with Muat ulang and keeps the dialog open", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(409, "Pengiriman sudah tiba", { code: "SHIPMENT_ALREADY_ARRIVED" }));
        refresh.mockResolvedValueOnce(undefined);
        view();
        chooseWarehouse();
        choose(docInput(), fileOf("sj.pdf"));
        submit();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Pengiriman sudah tiba");
        expect(onOpenChange).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("maps a 422 detail to its field", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", { details: [{ path: ["destination_warehouse_slug"], message: "Gudang bukan gudang RM" }] }));
        view();
        chooseWarehouse();
        choose(docInput(), fileOf("sj.pdf"));
        submit();
        expect(await screen.findByText("Gudang bukan gudang RM")).toBeTruthy();
    });

    test("#397: a 422 ARRIVAL_ROOM_EXCEEDED message shows as the server sent it and keeps the dialog open", async () => {
        const message = "Jumlah Bahan A melebihi ruang tiba: 600 KG dikirim, ruang tiba 400 KG";
        mutateAsync.mockRejectedValueOnce(new ApiClientError(422, message, { code: "ARRIVAL_ROOM_EXCEEDED" }));
        view();
        fireEvent.change(screen.getByLabelText("Gudang tujuan"), { target: { value: "gudang-rm-a" } });
        // BR1: the dialog sends the request only with a Surat Jalan or Packing List file.
        choose(docInput(), fileOf("sj.pdf"));
        submit();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toBe(message);
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("locks the buttons, the file area and the Jenis controls while the request runs", () => {
        pending = true;
        view();
        expect((screen.getByRole("button", { name: "Menyimpan..." }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(true);
        expect(docInput().disabled).toBe(true);
        expect((screen.getByRole("button", { name: /^Pilih file/ }) as HTMLButtonElement).disabled).toBe(true);
    });

    describe("FS12-2: the outcome states of Tandai Tiba", () => {
        const fieldsetOf = (element: Element) => element.closest("fieldset");
        const LOST_ANSWER = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
        const sendValid = () => {
            chooseWarehouse();
            choose(docInput(), fileOf("sj.pdf"));
            submit();
        };

        test("FS12-2: a confirmed rejection of the first send unlocks the fields and the button", async () => {
            mutateAsync.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR" }));
            view();
            sendValid();
            await screen.findByText("Data tidak valid");
            expect(fieldsetOf(screen.getByLabelText(/Nomor SJ/))?.disabled).toBe(false);
            expect(docInput().closest("fieldset")?.disabled).toBe(false);
            expect((screen.getByRole("button", { name: "Tandai Tiba" }) as HTMLButtonElement).disabled).toBe(false);
            expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        });

        test("FS12-2: a lost answer locks the fields and the document area and offers Kirim Ulang", async () => {
            mutateAsync.mockRejectedValueOnce(LOST_ANSWER());
            view();
            sendValid();
            expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
            expect(fieldsetOf(screen.getByLabelText(/Nomor SJ/))?.disabled).toBe(true);
            expect(docInput().closest("fieldset")?.disabled).toBe(true);
            expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
            expect(screen.queryByRole("button", { name: "Tandai Tiba" })).toBeNull();
        });

        test("FS12-2: Kirim Ulang sends the resend and closes the sheet on its answer", async () => {
            mutateAsync.mockRejectedValueOnce(LOST_ANSWER());
            resendMutate.mockResolvedValueOnce(ARRIVED);
            view();
            sendValid();
            fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
            await waitFor(() => expect(resendMutate).toHaveBeenCalledTimes(1));
            await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
            expect(mutateAsync).toHaveBeenCalledTimes(1);
        });

        test("FS12-2: a rejected resend (429) keeps the attempt uncertain and the sheet open", async () => {
            mutateAsync.mockRejectedValueOnce(LOST_ANSWER());
            resendMutate.mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", { code: "TOO_MANY_REQUESTS" }));
            view();
            sendValid();
            fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
            await waitFor(() => expect(resendMutate).toHaveBeenCalledTimes(1));
            expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
            expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
            expect(fieldsetOf(screen.getByLabelText(/Nomor SJ/))?.disabled).toBe(true);
            expect(onOpenChange).not.toHaveBeenCalled();
        });

        test("FS12-2: closing an uncertain form asks before it discards the attempt", async () => {
            mutateAsync.mockRejectedValueOnce(LOST_ANSWER());
            view();
            sendValid();
            // The normal footer has a Batal too: wait for the uncertain footer before the click.
            await screen.findByText("Status penyimpanan belum pasti");
            fireEvent.click(screen.getByRole("button", { name: "Batal" }));
            expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeTruthy();
            expect(onOpenChange).not.toHaveBeenCalledWith(false);
        });
    });
});

describe("TrackingArrivalSheet Kertas Tester destinations (AC30, AC31)", () => {
    // Item-a is a Kertas Tester with an active pair (paired_fg); item-b has no pair.
    const pairedRow = ResponsePurchaseTrackingShipmentSchema.parse(
        shipment({
            reference: "SJ-OASE-0001",
            revision: 3,
            items: [
                { po_item_slug: "item-a", rm_code: "KT-1", rm_name: "Kertas Tester 1", unit: "KG", quantity: 600, arrival_room_qty: 1000, paired_fg: { slug: "fg-kt-1", name: "FG KT-1" } },
                { po_item_slug: "item-b", rm_code: "RM-B", rm_name: "Bahan B", unit: "KG", quantity: 300, arrival_room_qty: 500, paired_fg: null },
            ],
        }),
    );

    test("AC31: only rows with a paired FG offer FG warehouses", () => {
        view(signInWith(WRITER_PERMISSIONS), pairedRow);
        const select = screen.getByLabelText("Tujuan Kertas Tester 1");
        expect(within(select).getByRole("option", { name: "Gudang FG A" })).toBeTruthy();
        expect(screen.queryByLabelText("Tujuan Bahan B")).toBeNull();
    });

    test("AC30: a Kertas Tester row set to Gudang FG A sends items[] with that destination", async () => {
        mutateAsync.mockResolvedValueOnce(ARRIVED);
        view(signInWith(WRITER_PERMISSIONS), pairedRow);
        chooseWarehouse();
        fireEvent.change(screen.getByLabelText("Tujuan Kertas Tester 1"), { target: { value: "gudang-fg-a" } });
        choose(docInput(), fileOf("sj.pdf"));
        submit();
        await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
        expect(mutateAsync.mock.calls[0]?.[0].body).toEqual(
            expect.objectContaining({ destination_warehouse_slug: "gudang-rm-a", items: [{ po_item_slug: "item-a", destination_warehouse_slug: "gudang-fg-a" }] }),
        );
    });

    test("BRB-F1: a resend rejected with QC_DESTINATION_NOT_ALLOWED shows the error on the item Tujuan and unlocks the form", async () => {
        const message = "Item ini bukan Kertas Tester; tujuannya hanya gudang RM";
        mutateAsync.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        resendMutate.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", {
            code: "QC_DESTINATION_NOT_ALLOWED",
            details: [{ path: ["items", 0, "destination_warehouse_slug"], message }],
        }));
        view(signInWith(WRITER_PERMISSIONS), pairedRow);
        chooseWarehouse();
        fireEvent.change(screen.getByLabelText("Tujuan Kertas Tester 1"), { target: { value: "gudang-fg-a" } });
        choose(docInput(), fileOf("sj.pdf"));
        submit();
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));

        expect(await screen.findByText(message)).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        expect((screen.getByRole("button", { name: "Tandai Tiba" }) as HTMLButtonElement).disabled).toBe(false);
        expect(screen.getByLabelText("Tujuan Kertas Tester 1")).toBeTruthy();
    });
});
