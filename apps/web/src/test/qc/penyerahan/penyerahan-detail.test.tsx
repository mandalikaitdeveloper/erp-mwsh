/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ResponseQCPenyerahanSchema } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { wirePenyerahan } from "./penyerahan.fixtures";

const mocks = vi.hoisted(() => ({
    detail: vi.fn(),
    submit: vi.fn(),
    reverse: vi.fn(),
    granted: new Set<string>(),
    printInHost: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params }: { children: ReactNode; to?: string; params?: unknown }) => (
        <a data-to={to} data-params={JSON.stringify(params)}>{children}</a>
    ),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => mocks.granted.has(key),
        hasAny: (keys: string[]) => keys.some((key) => mocks.granted.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => mocks.granted.has(key)),
        isSuperAdmin: false,
        perms: [],
    }),
}));
vi.mock("@/features/qc/penyerahan/use.penyerahan", () => ({
    usePenyerahanDetail: mocks.detail,
    useActionSubmitPenyerahan: () => ({ mutateAsync: mocks.submit }),
    useActionReversePenyerahan: () => ({ mutateAsync: mocks.reverse }),
}));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: mocks.printInHost }));

import { PenyerahanDetailPage } from "@/features/qc/penyerahan/components/penyerahan-detail";

const SUBMIT = "qc:penyerahan:submit";
const REVERSE = "qc:penyerahan:reverse";
const READ = "qc:penyerahan:read";

const itemB = { id: "8c1f2e3d-4a5b-4c6d-9e7f-0a1b2c3d4e5f", sku: "KTP-GOR", name: "Kertas Gor", type: "FG" };
const draftLineA = {
    slug: "pyr-line-a",
    lot: { slug: "lot-a", lot_code: "LOT-202612-0001", supplier_batch: "B-77" },
    item: wirePenyerahan.lines[0]!.item,
    unit: { id: 12, name: "ROLL" },
    item_unit_ratio: { n: "500", d: "1" },
    item_unit: { id: 3, name: "PCS" },
    remaining_good_qty: 2.8,
    qty: null,
    item_unit_qty: null,
};
const draftLineB = {
    slug: "pyr-line-b",
    lot: { slug: "lot-b", lot_code: "LOT-202612-0002", supplier_batch: null },
    item: itemB,
    unit: { id: 3, name: "PCS" },
    item_unit_ratio: { n: "1", d: "1" },
    item_unit: { id: 3, name: "PCS" },
    remaining_good_qty: 100,
    qty: null,
    item_unit_qty: null,
};
const draftWire = {
    ...wirePenyerahan,
    penyerahan_number: null,
    status: "DRAFT",
    version: 3,
    submitted_by: null,
    submitted_at: null,
    lines: [draftLineA, draftLineB],
};
const oneLine = { ...draftWire, lines: [draftLineA] };
const reversedWire = {
    ...wirePenyerahan,
    status: "REVERSED",
    reversed_by: "qc2@test.local",
    reversed_at: "2026-12-15T05:00:00.000Z",
    reverse_reason: "Salah lot",
};

const show = (wire: unknown, granted: string[] = [READ, SUBMIT, REVERSE]) => {
    mocks.granted = new Set(granted);
    mocks.detail.mockReturnValue({ data: ResponseQCPenyerahanSchema.parse(wire), isLoading: false, isError: false, refetch: vi.fn() });
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    render(<PenyerahanDetailPage slug="pyr-a" />, { wrapper });
    return store;
};

const qtyInput = (index: number) => screen.getByLabelText(`Qty baris ${index + 1}`) as HTMLInputElement;
const type = (input: HTMLInputElement, value: string) => fireEvent.change(input, { target: { value } });
const errorOf = (store: ReturnType<typeof createStore>) => store.get(errorAtom);
const apiError = (status: number, code: string, message: string, details?: unknown) =>
    new ApiClientError(status, message, { success: false, code, message, ...(details ? { details } : {}) });

beforeEach(() => {
    mocks.submit.mockResolvedValue(undefined);
    mocks.reverse.mockResolvedValue(undefined);
});
afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("PenyerahanDetailPage DRAFT lines (AC49, AC50)", () => {
    it("shows SKU, name with the type chip, lot, and the remaining GOOD in the line unit", () => {
        show(draftWire);
        const row = screen.getByText("SHR-10").closest("tr") as HTMLElement;
        expect(within(row).getByText("Shrink 10")).toBeTruthy();
        expect(within(row).getByText("RM")).toBeTruthy();
        expect(within(row).getByText("LOT-202612-0001")).toBeTruthy();
        expect(within(row).getByText("2,8 ROLL")).toBeTruthy();
        const rowB = screen.getByText("KTP-GOR").closest("tr") as HTMLElement;
        expect(within(rowB).getByText("100 PCS")).toBeTruthy();
    });

    it("defaults the qty to the remaining GOOD and shows the item-unit equivalent", () => {
        show(draftWire);
        expect(qtyInput(0).value).toBe("2.8");
        expect(screen.getByText("= 1.400 PCS")).toBeTruthy();
        type(qtyInput(0), "2");
        expect(screen.getByText("= 1.000 PCS")).toBeTruthy();
    });

    it("sends the lowered qty with the version and no idempotency key (the hook owns it)", async () => {
        show(draftWire);
        type(qtyInput(0), "2");
        fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
        await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(1));
        expect(mocks.submit).toHaveBeenCalledWith({
            expected_version: 3,
            lines: [{ line_slug: "pyr-line-a", qty: 2 }, { line_slug: "pyr-line-b", qty: 100 }],
        });
    });

    it("refuses a qty above the remaining GOOD before any request", async () => {
        show(draftWire);
        type(qtyInput(0), "2.9");
        fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
        expect(await screen.findByText("Qty maksimal sama dengan sisa GOOD (2,8)")).toBeTruthy();
        expect(mocks.submit).not.toHaveBeenCalled();
    });

    it("refuses a qty of 0 and a qty with more than 2 decimals before any request", async () => {
        show(draftWire);
        type(qtyInput(0), "0");
        fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
        expect(await screen.findByText("Qty harus lebih dari 0")).toBeTruthy();
        type(qtyInput(0), "1.234");
        fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
        expect(await screen.findByText("Maksimal 2 angka desimal")).toBeTruthy();
        expect(mocks.submit).not.toHaveBeenCalled();
    });
});

describe("PenyerahanDetailPage 'Hapus baris' (AC65)", () => {
    it("removes a line from this submit only", async () => {
        show(draftWire);
        fireEvent.click(screen.getAllByRole("button", { name: /Hapus baris/ })[0]!);
        expect(screen.queryByText("SHR-10")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
        await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(1));
        expect(mocks.submit).toHaveBeenCalledWith({ expected_version: 3, lines: [{ line_slug: "pyr-line-b", qty: 100 }] });
    });

    it("keeps at least one line", () => {
        show(oneLine);
        const remove = screen.getByRole("button", { name: /Hapus baris/ }) as HTMLButtonElement;
        expect(remove.disabled).toBe(true);
        fireEvent.click(remove);
        expect(screen.getByText("SHR-10")).toBeTruthy();
    });
});

describe("PenyerahanDetailPage server errors", () => {
    it("puts 422 QC_PENYERAHAN_QTY_INVALID on the line qty field (AC50)", async () => {
        mocks.submit.mockRejectedValue(apiError(422, "QC_PENYERAHAN_QTY_INVALID", "Qty melebihi sisa GOOD", [{ path: "lines.1.qty", message: "Qty melebihi sisa GOOD" }]));
        show(draftWire);
        fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
        await screen.findByText("Qty melebihi sisa GOOD");
        const field = qtyInput(1).closest("div.w-full") as HTMLElement;
        expect(within(field).getByText("Qty melebihi sisa GOOD")).toBeTruthy();
        expect(within(qtyInput(0).closest("div.w-full") as HTMLElement).queryByText("Qty melebihi sisa GOOD")).toBeNull();
    });

    it("puts 422 QC_ITEM_UNIT_QTY_INVALID of a one-line DRAFT on its qty field (AC51)", async () => {
        mocks.submit.mockRejectedValue(apiError(422, "QC_ITEM_UNIT_QTY_INVALID", "Qty dalam satuan item harus bilangan bulat"));
        show(oneLine);
        fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
        const message = await screen.findByText("Qty dalam satuan item harus bilangan bulat");
        expect(qtyInput(0).closest("div.w-full")?.contains(message)).toBe(true);
    });

    it("shows 409 STALE_VERSION as a toast (AC65)", async () => {
        mocks.submit.mockRejectedValue(apiError(409, "STALE_VERSION", "Versi berubah"));
        const store = show(draftWire);
        fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
        await waitFor(() => expect(errorOf(store).message).toBe("Data berubah, muat ulang"));
    });

    it.each([
        [409, "WAREHOUSE_MAIN_NOT_SET", "Gudang utama belum diatur"],
        [400, "STOCK_INSUFFICIENT", "Stok GOOD di Gudang QC kurang. Jalankan stock opname dulu."],
        [409, "STOCK_WAREHOUSE_FROZEN", "Gudang sedang dibekukan opname"],
    ])("shows %i %s as a toast with the server message (AC52, AC59)", async (status, code, message) => {
        mocks.submit.mockRejectedValue(apiError(status, code, message));
        const store = show(draftWire);
        fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
        await waitFor(() => expect(errorOf(store).message).toBe(message));
    });
});

describe("PenyerahanDetailPage 'Ajukan' (AC54)", () => {
    it("is disabled while the request runs, so a second click sends nothing", async () => {
        let finish: () => void = () => undefined;
        mocks.submit.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
        show(draftWire);
        const button = screen.getByRole("button", { name: /Ajukan|Mengajukan/ }) as HTMLButtonElement;
        fireEvent.click(button);
        await waitFor(() => expect(button.disabled).toBe(true));
        fireEvent.click(button);
        expect(mocks.submit).toHaveBeenCalledTimes(1);
        finish();
        await waitFor(() => expect(button.disabled).toBe(false));
    });

    it("posts at once, without a confirm dialog", async () => {
        show(draftWire);
        fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
        expect(screen.queryByRole("dialog")).toBeNull();
        await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(1));
    });
});

describe("PenyerahanDetailPage permissions (AC53)", () => {
    it("hides 'Ajukan', the qty fields, and 'Hapus baris' without the submit key", () => {
        show(draftWire, [READ]);
        expect(screen.queryByRole("button", { name: "Ajukan" })).toBeNull();
        expect(screen.queryByRole("button", { name: /Hapus baris/ })).toBeNull();
        expect(screen.queryByLabelText("Qty baris 1")).toBeNull();
        expect(screen.getByText("2,8 ROLL")).toBeTruthy();
    });

    it("hides 'Balik' without the reverse key and keeps 'Cetak'", () => {
        show(wirePenyerahan, [READ, SUBMIT]);
        expect(screen.queryByRole("button", { name: "Balik" })).toBeNull();
        expect(screen.getByRole("button", { name: "Cetak" })).toBeTruthy();
    });

    it("hides 'Ajukan' on a POSTED document even with the submit key", () => {
        show(wirePenyerahan);
        expect(screen.queryByRole("button", { name: "Ajukan" })).toBeNull();
    });
});

describe("PenyerahanDetailPage 'Balik' (AC55)", () => {
    const open = () => {
        show(wirePenyerahan);
        fireEvent.click(screen.getByRole("button", { name: "Balik" }));
        return screen.getByRole("dialog");
    };

    it("opens a ConfirmDialog; the confirm waits for a reason", () => {
        const dialog = open();
        const confirm = within(dialog).getByRole("button", { name: "Balik" }) as HTMLButtonElement;
        expect(confirm.disabled).toBe(true);
        fireEvent.change(within(dialog).getByLabelText("Alasan"), { target: { value: "Salah lot" } });
        expect(confirm.disabled).toBe(false);
    });

    it("keeps the confirm disabled for a blank reason and for a reason over 500", () => {
        const dialog = open();
        const confirm = within(dialog).getByRole("button", { name: "Balik" }) as HTMLButtonElement;
        fireEvent.change(within(dialog).getByLabelText("Alasan"), { target: { value: "   " } });
        expect(confirm.disabled).toBe(true);
        fireEvent.change(within(dialog).getByLabelText("Alasan"), { target: { value: "x".repeat(501) } });
        expect(confirm.disabled).toBe(true);
        fireEvent.change(within(dialog).getByLabelText("Alasan"), { target: { value: "x".repeat(500) } });
        expect(confirm.disabled).toBe(false);
    });

    it("sends the trimmed reason with the version and closes on success", async () => {
        const dialog = open();
        fireEvent.change(within(dialog).getByLabelText("Alasan"), { target: { value: "  Salah lot  " } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Balik" }));
        await waitFor(() => expect(mocks.reverse).toHaveBeenCalledWith({ expected_version: 2, reason: "Salah lot" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    it("shows 400 STOCK_INSUFFICIENT as a toast and keeps the dialog open", async () => {
        mocks.reverse.mockRejectedValue(apiError(400, "STOCK_INSUFFICIENT", "Stok GOOD Tersedia di gudang utama kurang"));
        mocks.granted = new Set([READ, SUBMIT, REVERSE]);
        const store = show(wirePenyerahan);
        fireEvent.click(screen.getByRole("button", { name: "Balik" }));
        const dialog = screen.getByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Alasan"), { target: { value: "Salah lot" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Balik" }));
        await waitFor(() => expect(errorOf(store).message).toBe("Stok GOOD Tersedia di gudang utama kurang"));
        expect(screen.getByRole("dialog")).toBeTruthy();
    });

    it("shows 409 STALE_VERSION of the reverse as the reload toast", async () => {
        mocks.reverse.mockRejectedValue(apiError(409, "STALE_VERSION", "Versi berubah"));
        const store = show(wirePenyerahan);
        fireEvent.click(screen.getByRole("button", { name: "Balik" }));
        const dialog = screen.getByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Alasan"), { target: { value: "Salah lot" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Balik" }));
        await waitFor(() => expect(errorOf(store).message).toBe("Data berubah, muat ulang"));
    });
});

describe("PenyerahanDetailPage header and posted lines (AC57, AC67)", () => {
    it("shows the posted main holder, the QC Warehouse, and the document numbers", () => {
        show(wirePenyerahan);
        expect(screen.getByText("QCP-202612-0001")).toBeTruthy();
        expect(screen.getByText("Gudang RM")).toBeTruthy();
        expect(screen.getByText("Gudang QC")).toBeTruthy();
        expect(screen.getByText("QCI-202612-0001")).toBeTruthy();
        expect(screen.getByText("PO-202612-0001")).toBeTruthy();
        expect(screen.getByText("qc@test.local")).toBeTruthy();
    });

    it("shows 'Draf' without a number and 'Gudang utama belum diatur' without a holder", () => {
        show({ ...draftWire, destination_warehouse: null });
        expect(screen.getAllByText("Draf").length).toBeGreaterThan(0);
        expect(screen.getByText("Gudang utama belum diatur")).toBeTruthy();
    });

    it("shows the posted quantity with the item-unit equivalent, and no qty input", () => {
        show(wirePenyerahan);
        const row = screen.getByText("SHR-10").closest("tr") as HTMLElement;
        expect(within(row).getByText("3 ROLL")).toBeTruthy();
        expect(within(row).getByText("= 1.500 PCS")).toBeTruthy();
        expect(screen.queryByLabelText("Qty baris 1")).toBeNull();
    });

    it("shows the reversal on a REVERSED document and offers only 'Cetak'", () => {
        show(reversedWire);
        expect(screen.getByText(/Salah lot/)).toBeTruthy();
        expect(screen.getByText(/qc2@test.local/)).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Balik" })).toBeNull();
        expect(screen.getByRole("button", { name: "Cetak" })).toBeTruthy();
    });

    it("offers no 'Cetak' on a DRAFT", () => {
        show(draftWire);
        expect(screen.queryByRole("button", { name: "Cetak" })).toBeNull();
    });
});
