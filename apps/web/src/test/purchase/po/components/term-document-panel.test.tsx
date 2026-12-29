// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { buildLedgerPurchaseOrder } from "../fixtures";

// The guard reads the router blocker; the panel test needs no router.
vi.mock("@tanstack/react-router", () => ({
    useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));
const upload = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    uploadTermDocument: (...args: unknown[]) => upload(...args),
}));

import { TermDocumentPanel } from "@/features/purchase/po/components/term-documents/term-document-panel";

class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
beforeAll(() => { vi.stubGlobal("ResizeObserver", ResizeObserverStub); });

const order = buildLedgerPurchaseOrder({ terms: [{ amount: 1000 }, { amount: 1000 }] });
const term = order.payment_terms![0]!;
const created = { slug: "potd-1", term_slug: term.slug, document_type: "OTHER", title: "x", original_name: "x.pdf", mime_type: "application/pdf", size_bytes: 5, uploaded_by: "u", created_at: "2027-03-05T03:00:00.000Z" };
const keyOf = (call: number): string => (upload.mock.calls[call]?.[2] as { idempotency_key: string }).idempotency_key;

let client: QueryClient;
let store: ReturnType<typeof createStore>;
type Extra = { defaultType?: "SUPPLIER_INVOICE" | "PAYMENT_PROOF" | "OTHER"; onUploaded?: () => void };
const mount = (extra: Extra = {}, onOpenChange = vi.fn()) => {
    const view = render(<Provider store={store}><QueryClientProvider client={client}>
        <TermDocumentPanel open onOpenChange={onOpenChange} poSlug={order.slug} term={term} index={0} {...extra} />
    </QueryClientProvider></Provider>);
    return { onOpenChange, ...view };
};
const pickFile = () => {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [new File(["%PDF-"], "inv.pdf", { type: "application/pdf" })] } });
};
const pickDate = async (dayName: string) => {
    fireEvent.click(screen.getByRole("button", { name: /Tanggal Invoice/i }));
    fireEvent.click(await screen.findByRole("button", { name: dayName }));
};
const fillInvoice = async () => {
    fireEvent.change(screen.getByLabelText("Nomor Invoice"), { target: { value: "INV-2027-001" } });
    await pickDate("Rabu, 3 Maret 2027");
    pickFile();
};

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-05T03:00:00.000Z"));
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    store = createStore();
    upload.mockReset();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("TermDocumentPanel fields (BR11)", () => {
    test("shows the invoice fields only for Invoice Supplier", () => {
        mount({ defaultType: "SUPPLIER_INVOICE" });
        expect(screen.getByLabelText("Nomor Invoice")).toBeTruthy();
        expect(screen.getByRole("button", { name: /Tanggal Invoice/i })).toBeTruthy();
        cleanup();
        mount({ defaultType: "PAYMENT_PROOF" });
        expect(screen.queryByLabelText("Nomor Invoice")).toBeNull();
        expect(screen.queryByRole("button", { name: /Tanggal Invoice/i })).toBeNull();
    });

    test("a save without number, date, or file stops at the fields and sends nothing", async () => {
        mount({ defaultType: "SUPPLIER_INVOICE" });
        fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "INV" } });
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
        expect(await screen.findByText("Nomor invoice wajib diisi")).toBeTruthy();
        expect(screen.getByText("Tanggal invoice wajib diisi")).toBeTruthy();
        expect(upload).not.toHaveBeenCalled();
    });
});

describe("TermDocumentPanel upload (AC27, AC28)", () => {
    test("AC27: sends the invoice fields and one key, then reports the upload and closes", async () => {
        upload.mockResolvedValue(created);
        const onUploaded = vi.fn();
        const view = mount({ defaultType: "SUPPLIER_INVOICE", onUploaded });
        fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "INV" } });
        await fillInvoice();
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
        await waitFor(() => expect(view.onOpenChange).toHaveBeenCalledWith(false));
        expect(upload).toHaveBeenCalledTimes(1);
        expect(upload.mock.calls[0]?.[0]).toBe(order.slug);
        expect(upload.mock.calls[0]?.[1]).toBe(term.slug);
        expect(upload.mock.calls[0]?.[2]).toMatchObject({ document_type: "SUPPLIER_INVOICE", title: "INV", invoice_number: "INV-2027-001", invoice_date: "2027-03-03" });
        expect(keyOf(0)).toMatch(/^[0-9a-f-]{36}$/);
        expect(onUploaded).toHaveBeenCalledTimes(1);
    });

    test("AC28: a 422 shows at invoice_number, invoice_date, and file", async () => {
        upload.mockRejectedValue(new ApiClientError(422, "Validasi gagal", { details: [
            { path: ["invoice_number"], message: "Nomor invoice wajib diisi" },
            { path: ["invoice_date"], message: "Tanggal invoice tidak boleh setelah hari ini" },
            { path: ["file"], message: "File tidak dapat dibaca" },
        ] }));
        mount({ defaultType: "SUPPLIER_INVOICE" });
        fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "INV" } });
        await fillInvoice();
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
        expect(await screen.findByText("Tanggal invoice tidak boleh setelah hari ini")).toBeTruthy();
        expect(screen.getByText("Nomor invoice wajib diisi")).toBeTruthy();
        expect(screen.getByText("File tidak dapat dibaca")).toBeTruthy();
    });
});

describe("TermDocumentPanel idempotency key (FS10) and lost answer (DS-M07)", () => {
    test("Kirim Ulang sends the same key and payload; a new open gets a new key", async () => {
        upload
            .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")))
            .mockResolvedValueOnce(created)
            .mockResolvedValueOnce(created);
        const first = mount({ defaultType: "OTHER" });
        fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "Lain" } });
        pickFile();
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(first.onOpenChange).toHaveBeenCalledWith(false));
        expect(upload).toHaveBeenCalledTimes(2);
        expect(keyOf(1)).toBe(keyOf(0));
        expect(upload.mock.calls[1]?.[2]).toEqual(upload.mock.calls[0]?.[2]);

        first.unmount();
        mount({ defaultType: "OTHER" });
        fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "Lain" } });
        pickFile();
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
        await waitFor(() => expect(upload).toHaveBeenCalledTimes(3));
        expect(keyOf(2)).not.toBe(keyOf(0));
    });

    test("F2: after a confirmed failure a changed payload gets a new key; an unchanged retry keeps the key", async () => {
        upload.mockRejectedValue(new ApiClientError(422, "Validasi gagal", { details: [{ path: ["title"], message: "Judul ditolak" }] }));
        mount({ defaultType: "OTHER" });
        fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "Lain" } });
        pickFile();
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
        await screen.findByText("Judul ditolak");
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
        await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).toBe(keyOf(0));
        fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "Lain dua" } });
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
        await waitFor(() => expect(upload).toHaveBeenCalledTimes(3));
        expect(keyOf(2)).not.toBe(keyOf(1));
    });

    test("409 IDEMPOTENCY_CONFLICT shows the toast message", async () => {
        upload.mockRejectedValue(new ApiClientError(409, "conflict", { success: false, code: "IDEMPOTENCY_CONFLICT", message: "conflict" }));
        mount({ defaultType: "OTHER" });
        fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "Lain" } });
        pickFile();
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
        await waitFor(() => expect(store.get(errorAtom).message).toBe("Unggahan berbeda sudah dikirim dengan kunci yang sama. Tutup panel lalu unggah lagi."));
    });
});

describe("TermDocumentPanel close guard (DS-O05)", () => {
    test("Batal closes at once when nothing changed", () => {
        const view = mount({ defaultType: "OTHER" });
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(view.onOpenChange).toHaveBeenCalledWith(false);
    });

    test("Batal asks Buang perubahan? after a change, and Buang closes", async () => {
        const view = mount({ defaultType: "OTHER" });
        fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "Lain" } });
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(await screen.findByText("Buang perubahan?")).toBeTruthy();
        expect(view.onOpenChange).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Buang" }));
        expect(view.onOpenChange).toHaveBeenCalledWith(false);
    });
});
