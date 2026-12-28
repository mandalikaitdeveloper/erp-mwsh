// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { useForm, type UseFormReturn } from "react-hook-form";
import type { ReactNode } from "react";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";
import { Form } from "@/components/ui/form/main";
import { ResponsePurchaseTrackingItemSchema, ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { shipmentFormDefaults, type ShipmentFormValues } from "@/features/purchase/tracking/tracking-form.schema";
import { shipment, trackingItem } from "./fixtures";
import { WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

const removeDocument = vi.fn<(input: { attachmentSlug: string; note: string }) => Promise<unknown>>();
let deleteReady = true;
let deletePending = false;

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useActionTrackingDocumentDelete: () => ({ ready: deleteReady, isPending: deletePending, remove: removeDocument }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params, ...rest }: { children: ReactNode; to?: string; params?: Record<string, string> } & Record<string, unknown>) => (
        <a href="#" data-to={to} data-params={JSON.stringify(params)} aria-label={rest["aria-label"] as string | undefined}>{children}</a>
    ),
}));
vi.mock("@/components/ui/form/date-picker", () => import("./date-picker.stub"));
vi.mock("@/components/ui/form/select", () => import("./select.stub"));

import { TrackingShipmentDocuments } from "@/features/purchase/tracking/components/tracking-shipment-documents";

const KEYS = [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive];
const WAREHOUSES = {
    options: [{ value: "gudang-rm-a", label: "Gudang RM A" }],
    finishGoodsOptions: [{ value: "gudang-fg-a", label: "Gudang FG A" }],
    isLoading: false,
    emptyMessage: null,
    isError: false,
    retry: vi.fn(),
};
const storedDocument = (overrides: Record<string, unknown> = {}) => ({
    slug: "att-1",
    file_name: "pl-0123.pdf",
    // PU4 BR10: the stored file that satisfies the minimum is a Packing List.
    document_type: "PACKING_LIST",
    size: 2048,
    url: "https://files.test/pl-0123.pdf",
    ...overrides,
});
const parse = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));
const INCOMING = { slug: "qci-1", code: "QCI-0001", status: "AWAITING_RECEIPT" };
const item = ResponsePurchaseTrackingItemSchema.parse(trackingItem());

type Saved = ReturnType<typeof parse> | null;
let latest: UseFormReturn<ShipmentFormValues>;

function Harness({ saved, locked = false, disabled = false }: { saved: Saved; locked?: boolean; disabled?: boolean }) {
    // The form body passes the mark of the snapshot that seeded the form (final-decision BR67).
    const form = useForm<ShipmentFormValues>({ defaultValues: shipmentFormDefaults(saved, [item]) });
    latest = form;
    return (
        <Form methods={form} onSubmit={(event) => event.preventDefault()}>
            <TrackingShipmentDocuments form={form} category="IMPORT" saved={saved} warehouses={WAREHOUSES} locked={locked} disabled={disabled} />
        </Form>
    );
}
const view = (saved: Saved = null, permissions: string[] = KEYS, options: { locked?: boolean; disabled?: boolean } = {}) =>
    render(<Harness saved={saved} {...options} />, { store: signInWith(permissions) });

const fileOf = (name: string, type = "application/pdf"): File => new File(["x"], name, { type });
const fileInput = (): HTMLInputElement => globalThis.document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
const choose = (...files: File[]) => fireEvent.change(fileInput(), { target: { files } });

beforeEach(() => {
    removeDocument.mockReset();
    removeDocument.mockResolvedValue({});
    deleteReady = true;
    deletePending = false;
});

describe("documents group access (AC5)", () => {
    test.each([
        ["the QC create key", [...WRITER_PERMISSIONS, PERMISSIONS.purchase.importReceive]],
        ["the category receive key", [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate]],
        ["both keys", WRITER_PERMISSIONS],
    ])("without %s the group shows the message and no upload control", (_name, permissions) => {
        view(null, permissions);
        expect(screen.getByText("Anda tidak memiliki akses untuk mengirim dokumen ke QC.")).toBeTruthy();
        expect(globalThis.document.querySelector('input[type="file"]')).toBeNull();
        expect(screen.queryByRole("button", { name: /Pilih file/ })).toBeNull();
        expect(screen.queryByLabelText("Nomor SJ")).toBeNull();
        expect(screen.queryByLabelText("Gudang tujuan")).toBeNull();
    });

    test("with the tracking write key, the QC create key, and the category receive key the group offers every control", () => {
        view();
        expect(screen.getByRole("button", { name: /Pilih file/ })).toBeTruthy();
        // S4-2a: the destination is the main RM Warehouse as read-only text. A FG warehouse is an item destination, never the shipment destination.
        expect(screen.queryByRole("combobox", { name: /Gudang tujuan/ })).toBeNull();
        expect(screen.getByTestId("shipment-destination").textContent).toBe("Gudang RM A");
    });
});

describe("Packing List as the only document of the form", () => {
    test("the area is titled Packing List with the minimum of 1 file (PU4 BR10)", () => {
        view();
        const group = screen.getByRole("group", { name: /Packing List/ });
        const title = document.getElementById(group.getAttribute("aria-labelledby") ?? "") as HTMLElement;
        expect(title.firstChild?.textContent).toBe("Packing List");
        // The required mark is the same destructive asterisk as the form wrappers.
        expect(title.querySelector("span.text-destructive")?.textContent).toBe("*");
        expect(title.textContent).toContain("(min. 1 file)");
    });
});

describe("new files (BR1)", () => {
    test("shows the hint before the first document", () => {
        view();
        expect(screen.getByText("Simpan dengan minimal 1 dokumen (Packing List) untuk mengirim pengiriman ini ke QC.")).toBeTruthy();
    });

    test("a chosen file is listed with its size and is a Packing List", async () => {
        view();
        choose(fileOf("packing-list.pdf"));
        expect(await screen.findByText("packing-list.pdf")).toBeTruthy();
        expect(latest.getValues("documents").map((entry) => [entry.selection.file.name, entry.kind])).toEqual([["packing-list.pdf", "PACKING_LIST"]]);
    });

    test("removes a chosen file with its control", async () => {
        view();
        choose(fileOf("a.pdf"), fileOf("b.pdf"));
        await screen.findByText("b.pdf");
        fireEvent.click(screen.getByRole("button", { name: "Hapus file a.pdf" }));
        await waitFor(() => expect(latest.getValues("documents").map((entry) => entry.selection.file.name)).toEqual(["b.pdf"]));
    });

    test("refuses another file type in the area before any request", async () => {
        view();
        choose(fileOf("notes.txt", "text/plain"));
        expect(await screen.findByText("Tipe file harus PDF, JPG, PNG, atau WebP")).toBeTruthy();
        expect(latest.getValues("documents")).toEqual([]);
    });

    test("shows a form error on the area and keeps the chosen files", async () => {
        view();
        choose(fileOf("a.pdf"));
        await screen.findByText("a.pdf");
        latest.setError("documents", { type: "server", message: "Total ukuran file maksimal 100 MB per simpan." });
        expect(await screen.findByText("Total ukuran file maksimal 100 MB per simpan.")).toBeTruthy();
        expect(screen.getByText("a.pdf")).toBeTruthy();
    });

    test("locks the area while the save runs", () => {
        view(null, KEYS, { disabled: true });
        expect(screen.getByRole<HTMLButtonElement>("button", { name: /Pilih file/ }).disabled).toBe(true);
    });
});

describe("saved Surat Jalan data and the incoming hint (AC19)", () => {
    test("AC15: a saved shipment with Surat Jalan data shows no Surat Jalan field", () => {
        view(parse({ delivery_note_number: "SJ-01", delivery_note_date: "2026-12-12T00:00:00.000Z", qc_incoming: INCOMING, documents: [storedDocument()] }));
        expect(screen.queryByLabelText("Nomor SJ")).toBeNull();
        expect(screen.queryByLabelText("Tanggal SJ")).toBeNull();
    });

    test("after the incoming exists the hint names it with its status and links to it", () => {
        view(parse({ qc_incoming: INCOMING, documents: [storedDocument()] }), [...KEYS, PERMISSIONS.qc.incomingRead]);
        expect(screen.queryByText("Simpan dengan minimal 1 dokumen (Packing List) untuk mengirim pengiriman ini ke QC.")).toBeNull();
        const link = screen.getByRole("link", { name: "Buka dokumen QC QCI-0001" });
        expect(link.getAttribute("data-to")).toBe("/qc/incoming/$slug");
        expect(link.getAttribute("data-params")).toBe(JSON.stringify({ slug: "qci-1" }));
        expect(screen.getByText(/Dalam Perjalanan/)).toBeTruthy();
    });

    test("without the QC incoming read key the hint shows the code and no link", () => {
        view(parse({ qc_incoming: INCOMING, documents: [storedDocument()] }));
        expect(screen.queryByRole("link", { name: /Buka dokumen QC/ })).toBeNull();
        expect(screen.getByText(/Dokumen QC QCI-0001/)).toBeTruthy();
    });
});

describe("stored documents and their delete (BR7, AC11)", () => {
    const two = [storedDocument(), storedDocument({ slug: "att-2", file_name: "packing-list.pdf", document_type: "PACKING_LIST", url: "https://files.test/pl.pdf" })];

    test("lists every stored document with its type and a preview link", () => {
        view(parse({ qc_incoming: INCOMING, documents: two }));
        const stored = screen.getByRole("list", { name: "Dokumen tersimpan" });
        expect(within(stored).getByText("pl-0123.pdf · Packing List")).toBeTruthy();
        expect(within(stored).getByText("packing-list.pdf · Packing List")).toBeTruthy();
        expect(within(stored).getByRole("link", { name: "Lihat pl-0123.pdf" }).getAttribute("href")).toBe("https://files.test/pl-0123.pdf");
    });

    test("an unsafe preview address gets no link", () => {
        view(parse({ qc_incoming: INCOMING, documents: [storedDocument({ url: "javascript:alert(1)" }), storedDocument({ slug: "att-2", file_name: "b.pdf" })] }));
        expect(screen.queryByRole("link", { name: "Lihat pl-0123.pdf" })).toBeNull();
        expect(screen.getByRole("link", { name: "Lihat b.pdf" })).toBeTruthy();
    });

    test("AC11: the last SJ or Packing List file has no delete control and the area says why", () => {
        view(parse({ qc_incoming: INCOMING, documents: [storedDocument()] }));
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
        expect(screen.getByText("Minimal satu file Surat Jalan atau Packing List harus tetap ada")).toBeTruthy();
    });

    test("with two files each one offers a delete control", () => {
        view(parse({ qc_incoming: INCOMING, documents: two }));
        expect(screen.getByRole("button", { name: "Hapus dokumen pl-0123.pdf" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Hapus dokumen packing-list.pdf" })).toBeTruthy();
    });

    test("hides the delete control without the QC create key, after Terima Fisik, and while the incoming version is unknown", () => {
        const saved = parse({ qc_incoming: INCOMING, documents: two });
        const first = view(saved, WRITER_PERMISSIONS);
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
        first.unmount();
        const second = view(saved, KEYS, { locked: true });
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
        expect(screen.getByText("pl-0123.pdf · Packing List")).toBeTruthy();
        second.unmount();
        deleteReady = false;
        view(saved);
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
    });

    test("B-F1: the delete control is gone while the sheet saves or waits for an uncertain save", () => {
        const saved = parse({ qc_incoming: INCOMING, documents: two });
        const idle = view(saved);
        expect(screen.getByRole("button", { name: "Hapus dokumen pl-0123.pdf" })).toBeTruthy();
        idle.unmount();
        view(saved, KEYS, { disabled: true });
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
        expect(screen.getByText("pl-0123.pdf · Packing List")).toBeTruthy();
    });

    test("F2: the delete needs the QC create key and the category read key, not the category receive key", () => {
        const saved = parse({ qc_incoming: INCOMING, documents: two });
        const withoutReceive = view(saved, [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate]);
        expect(screen.getByRole("button", { name: "Hapus dokumen pl-0123.pdf" })).toBeTruthy();
        withoutReceive.unmount();
        view(saved, [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.trackingWrite, PERMISSIONS.purchase.localRead, PERMISSIONS.qc.incomingCreate]);
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
    });

    test("a delete needs a Catatan, then sends it with the document and closes", async () => {
        view(parse({ qc_incoming: INCOMING, documents: two }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus dokumen pl-0123.pdf" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Hapus dokumen pl-0123.pdf?")).toBeTruthy();
        const confirm = within(dialog).getByRole<HTMLButtonElement>("button", { name: "Hapus" });
        expect(confirm.disabled).toBe(true);
        fireEvent.change(within(dialog).getByLabelText("Catatan"), { target: { value: "File salah" } });
        expect(confirm.disabled).toBe(false);
        fireEvent.click(confirm);
        await waitFor(() => expect(removeDocument).toHaveBeenCalledWith({ attachmentSlug: "att-1", note: "File salah" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    test("AC11: a refused delete shows the message that one file must stay, and the dialog stays open", async () => {
        removeDocument.mockRejectedValueOnce(new ApiClientError(409, "Dokumen terakhir", { success: false, code: "QC_ARRIVAL_DOCUMENT_REQUIRED" }));
        view(parse({ qc_incoming: INCOMING, documents: two }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus dokumen pl-0123.pdf" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Catatan"), { target: { value: "File salah" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));
        expect(await within(dialog).findByText("Minimal satu file Surat Jalan atau Packing List harus tetap ada")).toBeTruthy();
        expect(screen.getByRole("dialog")).toBeTruthy();
    });

    test("another refusal shows the server message in the dialog", async () => {
        removeDocument.mockRejectedValueOnce(new ApiClientError(409, "Versi dokumen berubah. Muat ulang.", { success: false, code: "STALE_VERSION" }));
        view(parse({ qc_incoming: INCOMING, documents: two }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus dokumen packing-list.pdf" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Catatan"), { target: { value: "x" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));
        expect(await within(dialog).findByText("Versi dokumen berubah. Muat ulang.")).toBeTruthy();
    });

    test("shows the busy label of ConfirmDialog while the delete runs", async () => {
        deletePending = true;
        view(parse({ qc_incoming: INCOMING, documents: two }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus dokumen pl-0123.pdf" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByRole("button", { name: "Memproses..." })).toBeTruthy();
    });
});

describe("locked state after Terima Fisik (BR6)", () => {
    test("the documents and the destination are read-only", () => {
        view(parse({ qc_incoming: INCOMING, documents: [storedDocument()], delivery_note_number: "SJ-01" }), KEYS, { locked: true });
        expect(screen.getByRole<HTMLButtonElement>("button", { name: /Pilih file/ }).disabled).toBe(true);
        expect(screen.getByText("pl-0123.pdf · Packing List")).toBeTruthy();
    });
});

// The Surat Jalan number and its internal mark (final-decision BR67, AC95) leave the form with the field (PU4 BR10, D4).
describe("an internal Surat Jalan number after Terima Fisik (AC95)", () => {
    test("AC95: the locked group shows neither the number nor the mark Nomor internal", () => {
        view(parse({ qc_incoming: { ...INCOMING, status: "QUANTITY_CHECK" }, documents: [storedDocument()], delivery_note_number: "SJ-2612-IMP-005", delivery_note_number_internal: true }), KEYS, { locked: true });
        expect(screen.queryByLabelText("Nomor SJ")).toBeNull();
        expect(screen.queryByText("Nomor internal")).toBeNull();
        expect(screen.queryByDisplayValue("SJ-2612-IMP-005")).toBeNull();
    });
});

describe("PU4 T22: Packing List only, legacy Surat Jalan read only (AC15, AC18)", () => {
    test("AC15: the group has no Jenis select and no Nomor SJ or Tanggal SJ field, and every new file is a Packing List", async () => {
        view();
        choose(fileOf("pl.pdf"));
        await screen.findByText("pl.pdf");
        expect(screen.queryByRole("combobox", { name: "Jenis pl.pdf" })).toBeNull();
        expect(screen.queryByLabelText("Nomor SJ")).toBeNull();
        expect(screen.queryByLabelText("Tanggal SJ")).toBeNull();
        expect(screen.queryByText(/Surat Jalan opsional/)).toBeNull();
        await waitFor(() => expect(latest.getValues("documents").map((entry) => entry.kind)).toEqual(["PACKING_LIST"]));
    });

    test("AC18: a stored Surat Jalan file is a legacy line with Lihat and no delete, and it does not count as the Packing List", () => {
        view(parse({ documents: [storedDocument({ file_name: "sj-0099.pdf", document_type: "DELIVERY_NOTE" })] }));
        const stored = within(screen.getByRole("list", { name: "Dokumen tersimpan" }));
        expect(stored.getByText("sj-0099.pdf · Surat Jalan (data lama)")).toBeTruthy();
        expect(stored.getByRole("link", { name: "Lihat sj-0099.pdf" })).toBeTruthy();
        expect(stored.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
    });

    test("a stored Packing List stays deletable only while another Packing List remains", () => {
        view(parse({ documents: [storedDocument({ slug: "att-2", file_name: "pl-1.pdf" }), storedDocument({ slug: "att-3", file_name: "pl-2.pdf" })] }));
        expect(screen.getByRole("button", { name: "Hapus dokumen pl-1.pdf" })).toBeTruthy();
    });

    test("the last Packing List has no delete control even when a legacy Surat Jalan is stored", () => {
        view(parse({ documents: [storedDocument({ file_name: "sj-0099.pdf", document_type: "DELIVERY_NOTE" }), storedDocument({ slug: "att-2", file_name: "pl-1.pdf" })] }));
        expect(screen.queryByRole("button", { name: "Hapus dokumen pl-1.pdf" })).toBeNull();
    });
});
