// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { getDefaultStore } from "jotai";
import { PURCHASE_APPROVAL_POLICY_CONFLICT_CODE } from "@erp/shared/purchase/po/settings.schema";
import { errorAtom } from "@/shared/store";
import { actAsTokenAtom } from "@/features/auth/auth.store";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { attachSignedPdf, stubObjectUrls } from "./signed-document-file";
import { buildPurchaseOrder, rmItemOption, rmLineSeed } from "../fixtures";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

const navigateMock = vi.fn();
const createDraftMock = vi.fn();
const replaceDraftMock = vi.fn();
const submitMock = vi.fn();
const detailMock = vi.fn();
const listSuppliersMock = vi.fn();
const itemOptionsMock = vi.fn();
const getRatesMock = vi.fn();
const policyMock = vi.fn();
let publishAllowed = true;

vi.mock("@/features/purchase/po/po.service", () => ({
    createDraft: (...args: unknown[]) => createDraftMock(...args),
    replaceDraft: (...args: unknown[]) => replaceDraftMock(...args),
    submitPurchaseOrder: (...args: unknown[]) => submitMock(...args),
    getApprovalPolicy: (...args: unknown[]) => policyMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    listSupplierOptions: vi.fn(),
    itemOptions: (...args: unknown[]) => itemOptionsMock(...args),
}));
vi.mock("@/features/suppliers/supplier.service", () => ({ list: (...args: unknown[]) => listSuppliersMock(...args) }));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({ list: vi.fn() }));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => ({ getRates: (...args: unknown[]) => getRatesMock(...args) }));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
    useNavigate: () => navigateMock,
    useBlocker: () => ({ status: "idle", proceed: undefined, reset: undefined }),
}));
const printHostMock = vi.fn(async (_load: () => Promise<string>) => undefined);
vi.mock("@/lib/utils/print-host", () => ({
    printHtmlInHost: (load: () => Promise<string>) => printHostMock(load),
    printFailureMessage: (error: unknown) => (error instanceof Error ? error.message : "Gagal menyiapkan cetak. Coba lagi."),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => publishAllowed || !key.endsWith(":publish"), hasAll: () => true }) }));
vi.mock("@/features/purchase/po/po-capability-guard", () => ({ PurchaseOrderCapabilityGuard: ({ children }: { children: ReactNode }) => <>{children}</> }));

import { PurchaseOrderFormPage } from "@/features/purchase/po/components/po-form-page";

function wrapper({ children }: { children: ReactNode }) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 0 } } });
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

const apiError = (status: number, body: Record<string, unknown>) => new ApiClientError(status, String(body.message ?? "error"), body);

/** A saved draft: one manual line of RM-A, 10 KG at 100. */
const manualDraft = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 100)] }),
    slug: "po-draft-1",
    version: 3,
    ...over,
});

/** A saved draft with one Work Order line (allocation 10,000) and one manual line. */
const woDraft = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => {
    const base = buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10000, 100), rmLineSeed("rm-b", 5, 100)] });
    const [woLine, manualLine] = base.items ?? [];
    return {
        ...base,
        slug: "po-draft-wo",
        version: 3,
        source: "FORECAST_WORK_ORDER",
        items: [
            { ...woLine!, allocations: [{ work_order_id: 412, month: 12, year: 2026, approved_qty: 10000, allocated_qty: 10000, cancelled_qty: 0, active_qty: 10000 }] },
            manualLine!,
        ],
        line_details: {
            "poi-rm-a": { priority: "PRIORITY", priority_origin: "WORK_ORDER", allocated_qty: 10000, above_allocation: false },
            "poi-rm-b": { priority: "NON_PRIORITY", priority_origin: "MANUAL", allocated_qty: null, above_allocation: false },
        },
        ...over,
    };
};

beforeEach(() => {
    for (const mock of [navigateMock, createDraftMock, replaceDraftMock, submitMock, detailMock, listSuppliersMock, itemOptionsMock, getRatesMock, printHostMock, policyMock]) mock.mockReset();
    publishAllowed = true;
    policyMock.mockResolvedValue({ po_approval_enabled: true, revision: "persisted:3" });
    listSuppliersMock.mockResolvedValue({
        items: [{ slug: "sup-a", code: "SUP-A", name: "Supplier A", source: "LOCAL", currency: "IDR" }],
        total: 1, page: 1, take: 100,
    });
    itemOptionsMock.mockResolvedValue({
        items: [rmItemOption("rm-a", { master_price: 1250, master_currency: "IDR" }), rmItemOption("rm-b")],
        total: 2, page: 1, take: 50, query: {},
    });
    getRatesMock.mockResolvedValue({ id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: { USD: 16000 }, fetched_at: new Date("2026-08-15T00:00:00.000Z"), stale: false });
});
afterEach(cleanup);

async function chooseSupplier() {
    const supplier = screen.getByRole("combobox", { name: /^supplier$/i });
    await waitFor(() => expect(supplier).toHaveProperty("disabled", false));
    fireEvent.click(supplier);
    fireEvent.click(await screen.findByRole("option", { name: /Supplier A/i }));
    await waitFor(() => expect(supplier.textContent).toMatch(/SUP-A/));
}

async function chooseItem(row: number, option: "RM A" | "RM B" = "RM A") {
    const name = new RegExp(`^item baris ${row}$`, "i");
    await waitFor(() => expect(screen.getByRole("combobox", { name })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("combobox", { name }));
    fireEvent.click(await screen.findByRole("option", { name: new RegExp(option, "i") }));
    await waitFor(() => expect(screen.getByRole("combobox", { name }).textContent).toMatch(new RegExp(option.replace(" ", "-"), "i")));
}

describe("PurchaseOrderFormPage create mode", () => {
    test("AC8: five sections and the actions show on one page with no step control", () => {
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });

        for (const title of ["Informasi Supplier", "Item PO", "Harga dan Pajak", "Pembayaran dan Pengiriman", "Ringkasan"]) {
            expect(screen.getByRole("heading", { name: title })).toBeDefined();
        }
        const nav = screen.getByRole("navigation", { name: "Bagian PO" });
        expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual([
            "Informasi Supplier", "Item PO", "Biaya dan Termin", "Ringkasan",
        ]);
        expect(screen.queryByRole("tab")).toBeNull();
        expect(screen.queryByRole("combobox", { name: /^item baris 1$/i })).toBeNull();
        expect(within(nav).getByRole("link", { name: "Item PO" }).getAttribute("href")).toBe("#po-form-items");
        expect(screen.getByText("Boleh kosong saat menyimpan draf. Wajib diisi sebelum pengajuan.")).toBeDefined();
        for (const action of ["Batal", "Pratinjau PO", "Buat Draf", "Ajukan Persetujuan"]) {
            expect(screen.getByRole("button", { name: action })).toBeDefined();
        }
        expect(screen.queryByRole("navigation", { name: /langkah/i })).toBeNull();
        expect(screen.queryByRole("button", { name: "Lanjut" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Kembali" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Simpan Draf" })).toBeNull();
    });

    test("AC9: Buat Draf with 0 lines moves to the edit route with replace and the button reads Simpan Draf", async () => {
        createDraftMock.mockResolvedValue(manualDraft({ items: [], version: 1 }));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        await chooseSupplier();
        expect(screen.queryByRole("combobox", { name: /^item baris 1$/i })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        expect(createDraftMock.mock.calls[0]![0]).toMatchObject({ supplier_slug: "sup-a", items: [] });
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(expect.objectContaining({ to: "/purchase/po/$slug/edit", params: { slug: "po-draft-1" }, replace: true })));
        expect(await screen.findByRole("button", { name: "Simpan Draf" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Buat Draf" })).toBeNull();
    });

    test("AC10: a 400 on supplier_slug keeps the notes Urgent", async () => {
        createDraftMock.mockRejectedValue(apiError(400, { message: "Validasi gagal", details: [{ path: ["supplier_slug"], message: "Supplier wajib diisi" }] }));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Tambah Catatan" }));
        fireEvent.change(screen.getByLabelText(/^catatan$/i), { target: { value: "Urgent" } });

        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        expect(await screen.findByText("Supplier wajib diisi")).toBeDefined();
        expect((screen.getByLabelText(/^catatan$/i) as HTMLTextAreaElement).value).toBe("Urgent");
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("AC25: a line with no quantity and no price saves, and the button then reads Simpan Draf", async () => {
        createDraftMock.mockResolvedValue(manualDraft({ version: 1 }));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        await chooseSupplier();
        // RM B has no master price, so the price stays empty.
        fireEvent.click(screen.getByRole("button", { name: "Tambah Item" }));
        await chooseItem(1, "RM B");

        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        expect(createDraftMock.mock.calls[0]![0].items[0]).toMatchObject({ ordered_qty: null, unit_price: null });
        expect(await screen.findByRole("button", { name: "Simpan Draf" })).toBeDefined();
    });

    test("AC26: a 400 on items.1.item_id keeps both rows", async () => {
        createDraftMock.mockRejectedValue(apiError(400, { message: "Validasi gagal", details: [{ path: ["items", 1, "item_id"], message: "Item wajib dipilih" }] }));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        await chooseSupplier();
        fireEvent.click(screen.getByRole("button", { name: "Tambah Item" }));
        await chooseItem(1);
        fireEvent.click(screen.getByRole("button", { name: /tambah item/i }));
        expect(screen.getByRole("combobox", { name: /^item baris 2$/i })).toBeDefined();

        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        expect(await screen.findByText("Item wajib dipilih")).toBeDefined();
        expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent).toMatch(/RM-A/);
        expect(screen.getByRole("combobox", { name: /^item baris 2$/i })).toBeDefined();
    });

    test("a new manual line has a Priority select that defaults to Non-Priority", async () => {
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Tambah Item" }));
        const priority = screen.getByRole("combobox", { name: /^priority baris 1$/i });
        expect(priority.textContent).toMatch(/Non-Priority/);
    });
});

describe("PurchaseOrderFormPage edit mode", () => {
    test("shows the Priority select on a manual line and plain text on a Work Order line", async () => {
        detailMock.mockResolvedValue(woDraft());
        render(<PurchaseOrderFormPage slug="po-draft-wo" />, { wrapper });

        expect(await screen.findByRole("button", { name: "Simpan Draf" })).toBeDefined();
        expect(screen.getByRole("combobox", { name: /^priority baris 2$/i })).toBeDefined();
        expect(screen.queryByRole("combobox", { name: /^priority baris 1$/i })).toBeNull();
        expect(screen.getByText("Priority baris 1: Priority")).toBeDefined();
    });

    test("a 409 PO_LINE_PRIORITY_LOCKED shows at the Priority cell of its line", async () => {
        detailMock.mockResolvedValue(woDraft());
        replaceDraftMock.mockRejectedValue(apiError(409, {
            code: "PO_LINE_PRIORITY_LOCKED",
            message: "Priority baris tidak dapat diubah",
            details: [{ path: ["items", 0, "priority"], message: "locked" }],
        }));
        render(<PurchaseOrderFormPage slug="po-draft-wo" />, { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Simpan Draf" }));

        const cell = await screen.findByText("Priority baris Work Order tidak dapat diubah");
        expect(within(cell.closest("article")!).getByText("Priority baris 1: Priority")).toBeDefined();
    });

    test("AC28: the warning Qty melebihi kebutuhan WO shows above the allocation and goes below it", async () => {
        detailMock.mockResolvedValue(woDraft());
        render(<PurchaseOrderFormPage slug="po-draft-wo" />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });
        const [firstQty] = screen.getAllByLabelText(/^qty pesan$/i);

        expect(screen.queryByText("Qty melebihi kebutuhan WO")).toBeNull();
        fireEvent.change(firstQty!, { target: { value: "12000" } });
        expect(await screen.findByText("Qty melebihi kebutuhan WO")).toBeDefined();
        fireEvent.change(firstQty!, { target: { value: "9000" } });
        await waitFor(() => expect(screen.queryByText("Qty melebihi kebutuhan WO")).toBeNull());
    });

    test("Simpan Draf replaces the draft with its version and a change reason", async () => {
        detailMock.mockResolvedValue(manualDraft());
        replaceDraftMock.mockResolvedValue(manualDraft({ version: 4 }));
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        fireEvent.change(await screen.findByLabelText(/alasan perubahan/i), { target: { value: "Harga baru" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));

        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));
        expect(replaceDraftMock.mock.calls[0]![0]).toBe("po-draft-1");
        expect(replaceDraftMock.mock.calls[0]![1]).toMatchObject({ expected_version: 3, change_reason: "Harga baru" });
    });

    test("Ajukan Persetujuan saves first, then submits with the saved version", async () => {
        detailMock.mockResolvedValue(manualDraft());
        replaceDraftMock.mockResolvedValue(manualDraft({ version: 4 }));
        submitMock.mockResolvedValue(manualDraft({ version: 5, status: "PENDING_APPROVAL" }));
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });

        await waitFor(() => expect(screen.getByRole("button", { name: "Ajukan Persetujuan" })).toHaveProperty("disabled", false));
        fireEvent.click(screen.getByRole("button", { name: "Ajukan Persetujuan" }));

        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(replaceDraftMock).toHaveBeenCalledTimes(1);
        expect(submitMock.mock.calls[0]![0]).toBe("po-draft-1");
        expect(submitMock.mock.calls[0]![1]).toMatchObject({ expected_version: 4 });
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(expect.objectContaining({ to: "/purchase/po/$slug", params: { slug: "po-draft-1" } })));
    });

    test("a 422 PO_INCOMPLETE shows the blocker strip and keeps the edit page", async () => {
        const blockers = [{ cause: "ETA_MISSING" as const, owners: ["PURCHASE_STAFF" as const], action: "FILL_ETA" as const, item_slugs: [] }];
        detailMock.mockResolvedValue(manualDraft());
        replaceDraftMock.mockResolvedValue(manualDraft({ version: 4 }));
        submitMock.mockRejectedValue(apiError(422, { code: "PO_INCOMPLETE", message: "PO belum lengkap", details: { missing: ["expected_delivery_date"] } }));
        detailMock.mockResolvedValueOnce(manualDraft()).mockResolvedValue(manualDraft({ version: 4, blockers }));
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });

        await waitFor(() => expect(screen.getByRole("button", { name: "Ajukan Persetujuan" })).toHaveProperty("disabled", false));
        fireEvent.click(screen.getByRole("button", { name: "Ajukan Persetujuan" }));

        expect(await screen.findByText("ETA belum diisi")).toBeDefined();
        expect(screen.getByRole("button", { name: "Simpan Draf" })).toBeDefined();
        expect(navigateMock).not.toHaveBeenCalledWith(expect.objectContaining({ to: "/purchase/po/$slug" }));
    });

});

// PU1 CODE r1 fix (pu1-feobj-c1-s1-F1, FS12, DS-M07): the submit of the form page runs on the outcome layer. A lost answer is
// an uncertain state with a read-only form and "Kirim Ulang", which resends the same key and the same body.
describe("PurchaseOrderFormPage lost answer of Ajukan Persetujuan (FS12, DS-M07)", () => {
    const lostAnswer = () => new ApiOutcomeUnknownError("network", new Error("offline"));
    const openAndSubmit = async () => {
        detailMock.mockResolvedValue(manualDraft());
        replaceDraftMock.mockResolvedValue(manualDraft({ version: 4 }));
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });
        await waitFor(() => expect(screen.getByRole("button", { name: "Ajukan Persetujuan" })).toHaveProperty("disabled", false));
        fireEvent.click(screen.getByRole("button", { name: "Ajukan Persetujuan" }));
    };

    test("a lost answer puts the form in the uncertain state: fields read-only, Kirim Ulang visible, no internal text, no navigation", async () => {
        submitMock.mockRejectedValue(lostAnswer());
        await openAndSubmit();

        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(screen.getByText(/Pilih Kirim Ulang untuk memastikan/)).toBeDefined();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Periksa Data" })).toBeDefined();
        expect(screen.getByLabelText(/^catatan$/i).closest("fieldset")?.disabled).toBe(true);
        expect(screen.queryByText(/Mutation outcome is unknown/)).toBeNull();
        expect(getDefaultStore().get(errorAtom).message).not.toMatch(/Mutation outcome is unknown/);
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("Kirim Ulang sends the same idempotency key and the same body", async () => {
        submitMock.mockRejectedValueOnce(lostAnswer()).mockResolvedValue(manualDraft({ version: 5, status: "PENDING_APPROVAL" }));
        await openAndSubmit();
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        const [first, second] = submitMock.mock.calls;
        expect(second![0]).toBe(first![0]);
        expect(second![1]).toEqual(first![1]);
        expect((first![1] as { idempotency_key: string }).idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
        expect(first![1]).toMatchObject({ expected_version: 4 });
        // The resend is not a second save: the draft was saved once.
        expect(replaceDraftMock).toHaveBeenCalledTimes(1);
    });

    test("a confirmed success of the resend leaves the uncertain state and follows the success path", async () => {
        submitMock.mockRejectedValueOnce(lostAnswer()).mockResolvedValue(manualDraft({ version: 5, status: "PENDING_APPROVAL" }));
        await openAndSubmit();
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(expect.objectContaining({ to: "/purchase/po/$slug", params: { slug: "po-draft-1" } })));
        expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
    });

    // The backend refuses a submit without the revision once a policy is saved (assertPolicyRevision): the form sends the observed one.
    test("the submit body holds the observed policy revision (ui.md → Contracts: Submit form and detail)", async () => {
        submitMock.mockResolvedValue(manualDraft({ version: 5, status: "PENDING_APPROVAL" }));
        await openAndSubmit();

        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(submitMock.mock.calls[0]![1]).toMatchObject({ expected_version: 4, expected_policy_revision: "persisted:3" });
    });

    test("a stale-policy refusal shows its message, refetches the policy, and is no version conflict", async () => {
        submitMock.mockRejectedValue(apiError(409, { code: PURCHASE_APPROVAL_POLICY_CONFLICT_CODE, message: "Kebijakan persetujuan PO telah berubah. Muat ulang halaman." }));
        await openAndSubmit();

        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe("Kebijakan persetujuan PO telah berubah. Muat ulang halaman."));
        await waitFor(() => expect(policyMock.mock.calls.length).toBeGreaterThanOrEqual(2));
        expect(screen.queryByText(/Draft sudah diubah orang lain/)).toBeNull();
        expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
    });

    test("Kirim Ulang resends the same policy revision even when the policy changed meanwhile", async () => {
        submitMock.mockRejectedValueOnce(lostAnswer()).mockResolvedValue(manualDraft({ version: 5, status: "PENDING_APPROVAL" }));
        await openAndSubmit();
        const resend = await screen.findByRole("button", { name: "Kirim Ulang" });
        policyMock.mockResolvedValue({ po_approval_enabled: true, revision: "persisted:4" });
        fireEvent.click(resend);

        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(submitMock.mock.calls[1]![1]).toEqual(submitMock.mock.calls[0]![1]);
        expect(submitMock.mock.calls[1]![1]).toMatchObject({ expected_policy_revision: "persisted:3" });
    });

    test("without a loaded policy the submit does not save or send, and says so", async () => {
        policyMock.mockResolvedValueOnce({ po_approval_enabled: true, revision: "persisted:3" }).mockRejectedValue(new Error("offline"));
        await openAndSubmit();

        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toMatch(/Pengaturan persetujuan PO belum dimuat/));
        expect(replaceDraftMock).not.toHaveBeenCalled();
        expect(submitMock).not.toHaveBeenCalled();
    });

    test("a resend refused with a post-replay code ends as a confirmed failure with its blockers", async () => {
        const blockers = [{ cause: "ETA_MISSING" as const, owners: ["PURCHASE_STAFF" as const], action: "FILL_ETA" as const, item_slugs: [] }];
        submitMock
            .mockRejectedValueOnce(lostAnswer())
            .mockRejectedValue(apiError(422, { code: "PO_INCOMPLETE", message: "PO belum lengkap", details: { missing: ["expected_delivery_date"] } }));
        await openAndSubmit();
        detailMock.mockResolvedValue(manualDraft({ version: 4, blockers }));
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));

        expect(await screen.findByText("ETA belum diisi")).toBeDefined();
        await waitFor(() => expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull());
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        expect(screen.getByLabelText(/^catatan$/i).closest("fieldset")?.disabled).toBe(false);
        expect(navigateMock).not.toHaveBeenCalled();
    });
});

describe("PurchaseOrderFormPage Pratinjau PO (BR15, AC18)", () => {
    const printedHtml = async (): Promise<string> => printHostMock.mock.lastCall?.[0]() ?? "";

    test("AC18: an unsaved form prints Draf, Belum disimpan, and the subtotal, and sends no request", async () => {
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        await chooseSupplier();
        fireEvent.click(screen.getByRole("button", { name: "Tambah Item" }));
        await chooseItem(1, "RM B");
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "5" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1000" } });

        fireEvent.click(screen.getByRole("button", { name: "Pratinjau PO" }));

        await waitFor(() => expect(printHostMock).toHaveBeenCalledTimes(1));
        const html = await printedHtml();
        expect(html).toContain("<small>Draf</small>");
        expect(html).toContain("Belum disimpan");
        expect(html).toMatch(/<th scope="row">Subtotal<\/th><td class="num">Rp5\.000<\/td>/);
        expect(html).toContain("<dt>PO Number</dt><dd></dd>");
        expect(html).toContain("SUP-A");
        expect(createDraftMock).not.toHaveBeenCalled();
        expect(replaceDraftMock).not.toHaveBeenCalled();
    });

    test("a saved form without changes prints without Belum disimpan, and a change brings the label back", async () => {
        detailMock.mockResolvedValue(manualDraft());
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });

        fireEvent.click(screen.getByRole("button", { name: "Pratinjau PO" }));
        await waitFor(() => expect(printHostMock).toHaveBeenCalledTimes(1));
        expect(await printedHtml()).not.toContain("Belum disimpan");

        fireEvent.change(screen.getByLabelText(/^catatan$/i), { target: { value: "Catatan baru" } });
        fireEvent.click(screen.getByRole("button", { name: "Pratinjau PO" }));
        await waitFor(() => expect(printHostMock).toHaveBeenCalledTimes(2));
        const html = await printedHtml();
        expect(html).toContain("Belum disimpan");
        expect(html).toContain("Catatan baru");
        expect(replaceDraftMock).not.toHaveBeenCalled();
    });

    test("a blocked print shows the error and keeps every typed value", async () => {
        printHostMock.mockRejectedValueOnce(new Error("Pop-up diblokir browser."));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        fireEvent.change(screen.getByLabelText(/^catatan$/i), { target: { value: "Tetap ada" } });

        fireEvent.click(screen.getByRole("button", { name: "Pratinjau PO" }));

        await waitFor(() => expect(printHostMock).toHaveBeenCalledTimes(1));
        expect((screen.getByLabelText(/^catatan$/i) as HTMLTextAreaElement).value).toBe("Tetap ada");
    });
});

describe("PurchaseOrderFormPage blocker actions focus the field (live QA 2026-12-28)", () => {
    const etaBlocker: NonNullable<ResponsePurchaseOrderDTO["blockers"]>[number] = { cause: "ETA_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_ETA", item_slugs: [] };

    test("opened with focus=FILL_ETA, the ETA field takes focus once and the param is cleared", async () => {
        detailMock.mockResolvedValue(manualDraft({ blockers: [etaBlocker] }));
        const onFocusHandled = vi.fn();
        render(<PurchaseOrderFormPage slug="po-draft-1" focus={{ action: "FILL_ETA" }} onFocusHandled={onFocusHandled} />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Perkiraan Pengiriman" })));
        expect(onFocusHandled).toHaveBeenCalledTimes(1);
    });

    test("a strip button focuses the quantity input of the cited line", async () => {
        detailMock.mockResolvedValue(manualDraft({
            blockers: [{ cause: "LINES_INCOMPLETE", owners: ["PURCHASE_STAFF"], action: "COMPLETE_LINES", item_slugs: ["poi-rm-a"] }],
        }));
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        const qty = await screen.findByLabelText("Qty Pesan");
        fireEvent.change(qty, { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: "Lengkapi qty dan harga baris" }));
        expect(document.activeElement).toBe(qty);
    });

    test("without focus the page focuses nothing and never calls onFocusHandled", async () => {
        detailMock.mockResolvedValue(manualDraft({ blockers: [etaBlocker] }));
        const onFocusHandled = vi.fn();
        render(<PurchaseOrderFormPage slug="po-draft-1" onFocusHandled={onFocusHandled} />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });
        expect(document.activeElement).toBe(document.body);
        expect(onFocusHandled).not.toHaveBeenCalled();
    });
});

describe("PurchaseOrderFormPage act-as (ui.md: Ajukan Persetujuan hidden under act-as, BR12)", () => {
    afterEach(() => getDefaultStore().set(actAsTokenAtom, null));

    test("with the act-as token set, Ajukan Persetujuan is absent and Simpan Draf stays", async () => {
        getDefaultStore().set(actAsTokenAtom, "act-as-token");
        detailMock.mockResolvedValue(manualDraft());
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        expect(await screen.findByRole("button", { name: "Simpan Draf" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Ajukan Persetujuan" })).toBeNull();
    });

    test("without act-as, a user with the order key sees Ajukan Persetujuan", async () => {
        detailMock.mockResolvedValue(manualDraft());
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        expect(await screen.findByRole("button", { name: "Ajukan Persetujuan" })).toBeDefined();
    });
});

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((accept, refuse) => { resolve = accept; reject = refuse; });
    return { promise, resolve, reject };
}

describe("Draft action boundaries", () => {
    test("a delayed save locks the note and exit controls until the request settles", async () => {
        const save = deferred<ResponsePurchaseOrderDTO>();
        detailMock.mockResolvedValue(manualDraft({ notes: "A" }));
        replaceDraftMock.mockReturnValue(save.promise);
        render(<PurchaseOrderFormPage slug="po-draft-1" returnSection="top" />, { wrapper });
        const notes = await screen.findByLabelText("Catatan");
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));
        expect(notes.matches(":disabled")).toBe(true);
        expect(screen.getByRole("button", { name: "Kembali ke detail PO" }).matches(":disabled")).toBe(true);
        save.reject(apiError(422, { message: "Coba lagi" }));
        await waitFor(() => expect(notes.matches(":disabled")).toBe(false));
        expect(notes).toHaveProperty("value", "A");
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("one request owns the policy read, draft creation and submission even with a repeated submit", async () => {
        const policy = deferred<{ po_approval_enabled: boolean; revision: string }>();
        createDraftMock.mockResolvedValue(manualDraft({ version: 1 }));
        submitMock.mockResolvedValue(manualDraft({ version: 2, status: "PENDING_APPROVAL" }));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        await chooseSupplier();
        policyMock.mockReturnValue(policy.promise);
        const submit = screen.getByRole("button", { name: "Ajukan Persetujuan" });
        const save = screen.getByRole("button", { name: "Buat Draf" });
        const reads = policyMock.mock.calls.length;
        fireEvent.click(submit);
        fireEvent.click(submit);
        await waitFor(() => expect(policyMock.mock.calls.length).toBeGreaterThan(reads));
        expect(save.matches(":disabled")).toBe(true);
        expect(submit.matches(":disabled")).toBe(true);
        fireEvent.submit(save.closest("form")!);
        policy.resolve({ po_approval_enabled: true, revision: "persisted:3" });
        await waitFor(() => expect(navigateMock).toHaveBeenCalled());
        expect(createDraftMock).toHaveBeenCalledTimes(1);
        expect(submitMock).toHaveBeenCalledTimes(1);
    });

    test("publication saves first and opens the detail dialog with a required document", async () => {
        policyMock.mockResolvedValue({ po_approval_enabled: false, revision: "persisted:4" });
        detailMock.mockResolvedValue(manualDraft());
        replaceDraftMock.mockResolvedValue(manualDraft({ version: 4 }));
        render(<PurchaseOrderFormPage slug="po-draft-1" returnSection="top" />, { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Terbitkan PO" }));
        const dialog = await screen.findByRole("dialog", { name: "Terbitkan PO" });
        expect(within(dialog).getByRole("region", { name: "Dokumen PO TTD CSCO" })).toBeDefined();
        expect(within(dialog).getByRole("button", { name: "Terbitkan PO" })).toHaveProperty("disabled", true);
        expect(replaceDraftMock).toHaveBeenCalledTimes(1);
        expect(submitMock).not.toHaveBeenCalled();
        expect(navigateMock).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
        expect(navigateMock).toHaveBeenCalledWith(expect.objectContaining({ to: "/purchase/po/$slug", params: { slug: "po-draft-1" } }));
        expect(submitMock).not.toHaveBeenCalled();
    });

    test("publishing a new draft sends the saved version and file only after confirmation", async () => {
        stubObjectUrls();
        policyMock.mockResolvedValue({ po_approval_enabled: false, revision: "inherited:disabled" });
        createDraftMock.mockResolvedValue(manualDraft({ version: 1, completeness_missing: [] }));
        submitMock.mockResolvedValue(manualDraft({ status: "ORDERED", version: 2 }));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        await chooseSupplier();
        fireEvent.click(await screen.findByRole("button", { name: "Terbitkan PO" }));
        const dialog = await screen.findByRole("dialog", { name: "Terbitkan PO" });
        expect(submitMock).not.toHaveBeenCalled();
        attachSignedPdf();
        fireEvent.click(within(dialog).getByRole("button", { name: "Terbitkan PO" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(submitMock.mock.calls[0]![1]).toMatchObject({
            document: expect.any(File), expected_version: 1, expected_policy_revision: "inherited:disabled",
        });
        expect(createDraftMock).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(expect.objectContaining({
            to: "/purchase/po/$slug", params: { slug: "po-draft-1" }, replace: true,
        })));
    });

    test("order permission alone cannot publish and still permits a draft save", async () => {
        publishAllowed = false;
        policyMock.mockResolvedValue({ po_approval_enabled: false, revision: "persisted:4" });
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        expect(await screen.findByText(/Anda tidak punya akses menerbitkan PO/)).toBeDefined();
        expect(screen.queryByRole("button", { name: /Ajukan Persetujuan|Terbitkan PO/ })).toBeNull();
        expect(screen.getByRole("button", { name: "Buat Draf" })).toHaveProperty("disabled", false);
    });

    test("an unavailable policy keeps saving available and retries without writing", async () => {
        policyMock.mockRejectedValueOnce(new Error("offline"));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        expect(await screen.findByText(/Pengaturan persetujuan PO belum dimuat/)).toBeDefined();
        const submit = screen.getByRole("button", { name: "Ajukan Persetujuan" });
        expect(submit).toHaveProperty("disabled", true);
        expect(screen.getByRole("button", { name: "Buat Draf" })).toHaveProperty("disabled", false);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        await waitFor(() => expect(submit).toHaveProperty("disabled", false));
        expect(createDraftMock).not.toHaveBeenCalled();
        expect(submitMock).not.toHaveBeenCalled();
    });

    test("a switch to publication during the policy read stops before any write", async () => {
        detailMock.mockResolvedValue(manualDraft());
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        const button = await screen.findByRole("button", { name: "Ajukan Persetujuan" });
        await waitFor(() => expect(button).toHaveProperty("disabled", false));
        policyMock.mockResolvedValue({ po_approval_enabled: false, revision: "persisted:4" });
        fireEvent.click(button);
        expect(await screen.findByRole("button", { name: "Terbitkan PO" })).toBeDefined();
        expect(replaceDraftMock).not.toHaveBeenCalled();
        expect(submitMock).not.toHaveBeenCalled();
    });
});
