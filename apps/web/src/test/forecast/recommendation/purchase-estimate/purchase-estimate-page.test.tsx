/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ResponseRecommendationPurchaseEstimateDTO, ResponseRecommendationPurchaseEstimateRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ApiClientError } from "@/lib/api";
import { estimateResponse } from "./purchase-estimate.fixtures";

// Radix Tooltip measures its arrow.
class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const hook = vi.hoisted(() => ({ usePurchaseEstimate: vi.fn() }));
vi.mock("@/features/forecast/recommendation/purchase-estimate/use.purchase-estimate", () => hook);

const outputs = vi.hoisted(() => ({ downloadPurchaseEstimateCsv: vi.fn(), printPurchaseEstimate: vi.fn() }));
vi.mock("@/features/forecast/recommendation/purchase-estimate/purchase-estimate.csv", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/recommendation/purchase-estimate/purchase-estimate.csv")>()),
    downloadPurchaseEstimateCsv: outputs.downloadPurchaseEstimateCsv,
}));
vi.mock("@/features/forecast/recommendation/purchase-estimate/purchase-estimate-print", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/recommendation/purchase-estimate/purchase-estimate-print")>()),
    printPurchaseEstimate: outputs.printPurchaseEstimate,
}));

// jsdom has no scrollIntoView; the Radix option list calls it on open.
Element.prototype.scrollIntoView = vi.fn();

import { PurchaseEstimatePage } from "@/features/forecast/recommendation/purchase-estimate/components/purchase-estimate-page";

const SEARCH = { kind: "RM_GROUP", key: "FFO", month: 1, year: 2027 } as const;
const onSearchChange = vi.fn();
const refetch = vi.fn();

const FFO = { unit: SEARCH, label: "FFO", kind_group: "RM_GROUP" } as const;
const FP_IMPORT = { unit: { ...SEARCH, key: "FP_IMPORT" }, label: "FP Import", kind_group: "RM_GROUP" } as const;
const PRODEV = { unit: { kind: "PRODEV", key: "12", month: 1, year: 2027 }, label: "Projection Januari", kind_group: "PRODEV" } as const;
const DISCONTINUE = { unit: { kind: "DISCONTINUE", key: "DISCONTINUE", month: 1, year: 2027 }, label: "Discontinue", kind_group: "DISCONTINUE" } as const;

const row = (patch: Partial<ResponseRecommendationPurchaseEstimateRowDTO>): ResponseRecommendationPurchaseEstimateRowDTO => ({
    work_order_id: 1,
    item_id: "0190f6f0-0000-7000-8000-000000000001",
    sku: "RM-A",
    name: "Botol Kaca",
    quantity: 10000,
    unit_name: "PCS",
    allocated_qty: 2000,
    remaining_qty: 8000,
    supplier_name: "PT Kaca",
    unit_price: 1500,
    currency: "IDR",
    min_buy: 500,
    estimate: 15000000,
    rate: null,
    idr_value: 15000000,
    ...patch,
});

const SNAPSHOT_RATE = { value: 16250, source: "SNAPSHOT", fetched_at: new Date("2027-01-05T00:00:00.000Z"), stale: false } as const;

const estimate = (patch: Partial<ResponseRecommendationPurchaseEstimateDTO>): ResponseRecommendationPurchaseEstimateDTO => ({
    ...estimateResponse,
    unit: SEARCH,
    label: "FFO Januari 2027",
    unit_options: [FFO, FP_IMPORT, PRODEV, DISCONTINUE],
    ...patch,
});

const ready = (data: ResponseRecommendationPurchaseEstimateDTO) =>
    hook.usePurchaseEstimate.mockReturnValue({ data, isLoading: false, isError: false, error: null, isFetching: false, refetch });

const renderPage = () => render(<PurchaseEstimatePage search={SEARCH} onSearchChange={onSearchChange} />);

const approvedTwoRows = estimate({
    rows: [
        row({}),
        row({
            work_order_id: 2, sku: "RM-B", name: "Parfum Oil", quantity: 200, unit_name: "KG", allocated_qty: 0, remaining_qty: 200, supplier_name: "Givaudan",
            unit_price: 12.5, currency: "USD", min_buy: 10, estimate: 2500, rate: SNAPSHOT_RATE, idr_value: 40625000,
        }),
    ],
    totals: {
        by_currency: [{ currency: "IDR", amount: 15000000 }, { currency: "USD", amount: 2500 }],
        // A value that differs from the sum of the rows proves the page computes no total (FD09).
        idr_total: 55625001,
        missing_rate_currencies: [],
        rate_sources: [{ ...SNAPSHOT_RATE, currency: "USD" }],
        row_count: 2, priced_count: 2, unpriced_count: 0,
    },
});

beforeEach(() => {
    vi.clearAllMocks();
    outputs.printPurchaseEstimate.mockResolvedValue(undefined);
    ready(estimate({}));
});

describe("PurchaseEstimatePage rows and totals", () => {
    it("shows two rows and the server amounts as formatted text (AC4, AC5, FD09)", () => {
        ready(approvedTwoRows);
        renderPage();

        const table = screen.getByRole("table");
        expect(within(table).getAllByRole("row")).toHaveLength(3);
        expect(within(table).getByText("RM-A")).toBeTruthy();
        expect(within(table).getByText("RM-B")).toBeTruthy();
        // Row A: the estimate and the IDR value are both Rp15.000.000. Row B: USD estimate, IDR value from the server.
        expect(within(table).getAllByText("Rp15.000.000")).toHaveLength(2);
        expect(within(table).getByText("$2.500,00 USD")).toBeTruthy();
        expect(within(table).getByText(/^Rp40\.625\.000/)).toBeTruthy();
        expect(screen.getByText("Grand Total Estimasi")).toBeTruthy();
        expect(screen.getByText("2 WO dihitung, 0 WO tanpa harga tidak dihitung")).toBeTruthy();
        expect(screen.getByText("Setara IDR ≈ Rp55.625.001")).toBeTruthy();
        expect(screen.getByText("Total USD").parentElement?.textContent).toContain("$2.500,00 USD");
    });

    it("names the snapshot rate and marks a stale live rate (AC8)", () => {
        ready(estimate({
            ...approvedTwoRows,
            totals: {
                ...approvedTwoRows.totals,
                rate_sources: [
                    { ...SNAPSHOT_RATE, currency: "USD" },
                    { value: 2300, source: "LIVE", fetched_at: new Date("2027-01-03T00:00:00.000Z"), stale: true, currency: "EUR" },
                ],
            },
        }));
        renderPage();

        expect(screen.getByText(/USD 1 = Rp16\.250 · kurs terkunci/)).toBeTruthy();
        expect(screen.getByText(/EUR 1 = Rp2\.300 · kurs live .* \(stale\)/)).toBeTruthy();
    });

    it("shows 'Belum ada harga' and the subtotal title for a row without a price (AC6)", () => {
        ready(estimate({
            rows: [row({}), row({ work_order_id: 3, sku: "RM-D", name: "Tutup", supplier_name: null, unit_price: null, currency: null, min_buy: null, estimate: null, idr_value: null })],
            totals: { by_currency: [{ currency: "IDR", amount: 15000000 }], idr_total: 15000000, missing_rate_currencies: [], rate_sources: [], row_count: 2, priced_count: 1, unpriced_count: 1 },
        }));
        renderPage();

        const dRow = screen.getByText("RM-D").closest("tr") as HTMLElement;
        expect(within(dRow).getByText("Belum ada harga")).toBeTruthy();
        expect(within(dRow).getAllByText("-").length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText("Subtotal Estimasi")).toBeTruthy();
        expect(screen.getByText("1 WO dihitung, 1 WO tanpa harga tidak dihitung")).toBeTruthy();
    });

    it("warns about a missing rate under the row and in the total block (AC7)", () => {
        ready(estimate({
            rows: [row({ sku: "RM-E", unit_price: 100, currency: "CNY", quantity: 10, estimate: 1000, rate: null, idr_value: null })],
            totals: { by_currency: [{ currency: "CNY", amount: 1000 }], idr_total: null, missing_rate_currencies: ["CNY"], rate_sources: [], row_count: 1, priced_count: 1, unpriced_count: 0 },
        }));
        renderPage();

        const eRow = screen.getByText("RM-E").closest("tr") as HTMLElement;
        expect(within(eRow).getByText("Kurs CNY belum tersedia")).toBeTruthy();
        expect(screen.getAllByText("Kurs CNY belum tersedia")).toHaveLength(2);
        expect(screen.queryByText(/Setara IDR ≈/)).toBeNull();
    });

    it("aligns the number cells to the right (DS-G02)", () => {
        ready(approvedTwoRows);
        renderPage();

        const cell = screen.getByText(/^Rp40\.625\.000/).closest("td") as HTMLElement;
        expect(cell.className).toContain("text-right");
        expect((screen.getByText("RM-B").closest("td") as HTMLElement).className).not.toContain("text-right");
    });
});

describe("PurchaseEstimatePage unit state", () => {
    it("shows no rows, the stage, and the reason for an unapproved unit, and disables CSV and Print with the reason (AC12)", async () => {
        ready(estimate({ unit: { ...SEARCH, key: "FP_IMPORT" }, label: "FP Import Januari 2027", stage: "WAITING_APPROVAL", rows_state: "NOT_APPROVED", rows: [] }));
        renderPage();

        expect(screen.getByText("Menunggu Approval")).toBeTruthy();
        expect(screen.getAllByText("Unit belum disetujui Manager SC").length).toBeGreaterThanOrEqual(2);
        expect(screen.queryByRole("row", { name: /RM-/ })).toBeNull();
        expect((screen.getByRole("button", { name: /^CSV/ }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: /^Print PDF/ }) as HTMLButtonElement).disabled).toBe(true);

        fireEvent.focus(screen.getByRole("button", { name: /^CSV/ }).parentElement as HTMLElement);
        const tooltip = await screen.findAllByRole("tooltip");
        expect(tooltip[0]?.textContent).toBe("Unit belum disetujui Manager SC");
    });

    it("shows no rows and the reason for an unfinished legacy unit, and disables CSV and Print with the reason (ui.md States)", async () => {
        ready(estimate({ flow: "LEGACY", stage: null, legacy_finished: false, rows_state: "LEGACY_OPEN", rows: [] }));
        renderPage();

        expect(screen.getByText("Alur lama")).toBeTruthy();
        expect(screen.getAllByText("Unit alur lama belum selesai").length).toBeGreaterThanOrEqual(2);
        expect(screen.queryByRole("row", { name: /RM-/ })).toBeNull();
        expect((screen.getByRole("button", { name: /^CSV/ }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: /^Print PDF/ }) as HTMLButtonElement).disabled).toBe(true);

        fireEvent.focus(screen.getByRole("button", { name: /^CSV/ }).parentElement as HTMLElement);
        const tooltip = await screen.findAllByRole("tooltip");
        expect(tooltip[0]?.textContent).toBe("Unit alur lama belum selesai");
    });

    it("says that an approved unit has no rows (BR3)", () => {
        ready(estimate({ stage: "APPROVED", rows_state: "AVAILABLE", rows: [] }));
        renderPage();

        expect(screen.getByText("Tidak ada WO yang disetujui pada unit ini")).toBeTruthy();
    });

    it("labels a legacy unit 'Alur lama' and shows the empty signature boxes (AC10, BR12)", () => {
        ready(estimate({ flow: "LEGACY", stage: null, legacy_finished: true, rows: [row({})] }));
        renderPage();

        expect(screen.getByText("Alur lama")).toBeTruthy();
        expect(screen.getByText("( PPIC )")).toBeTruthy();
        expect(screen.getByText("( Manager SC )")).toBeTruthy();
    });

    it("shows the maker signature of a new-flow unit in the card", () => {
        ready(estimate({
            stage: "APPROVED",
            maker: {
                sign_off_id: "0190f6f0-0000-7000-8000-0000000000aa", signer_name: "Dewi PPIC", signer_email: "dewi@example.test",
                signature_url: null, signed_at: new Date("2027-01-04T03:00:00.000Z"),
            },
        }));
        renderPage();

        expect(screen.getByText("Dewi PPIC")).toBeTruthy();
    });
});

describe("PurchaseEstimatePage filters", () => {
    it("lists the unit options in the groups 'Rekomendasi RM', 'Prodev', and 'Discontinue' (U4)", () => {
        renderPage();

        fireEvent.click(screen.getByRole("combobox", { name: "Unit" }));
        const listbox = screen.getByRole("listbox");

        for (const label of ["Rekomendasi RM", "Prodev", "Discontinue"]) {
            expect(within(listbox).getAllByText(label).length).toBeGreaterThan(0);
        }
        expect(within(listbox).getAllByRole("option").map((option) => option.textContent)).toEqual(["FFO", "FP Import", "Projection Januari", "Discontinue"]);
    });

    it("calls the search callback once for a Unit change", () => {
        renderPage();

        fireEvent.click(screen.getByRole("combobox", { name: "Unit" }));
        fireEvent.click(screen.getByRole("option", { name: "Projection Januari" }));

        expect(onSearchChange).toHaveBeenCalledTimes(1);
        expect(onSearchChange).toHaveBeenCalledWith({ kind: "PRODEV", key: "12", month: 1, year: 2027 });
    });

    it("calls the search callback once for a Bulan change", () => {
        renderPage();

        fireEvent.click(screen.getByRole("button", { name: /Januari 2027/ }));
        fireEvent.click(screen.getByRole("button", { name: "Mar" }));

        expect(onSearchChange).toHaveBeenCalledTimes(1);
        expect(onSearchChange).toHaveBeenCalledWith({ ...SEARCH, month: 3, year: 2027 });
    });
});

describe("PurchaseEstimatePage states", () => {
    it("shows a skeleton while loading (DS-M04)", () => {
        hook.usePurchaseEstimate.mockReturnValue({ data: undefined, isLoading: true, isError: false, error: null, isFetching: true, refetch });
        renderPage();

        expect(screen.getByRole("status", { name: "Memuat Estimasi Pembelian" })).toBeTruthy();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("shows the load failure with 'Coba Lagi' that refetches", () => {
        hook.usePurchaseEstimate.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new Error("boom"), isFetching: false, refetch });
        renderPage();

        expect(within(screen.getByRole("alert")).getByText("Estimasi Pembelian tidak dapat dimuat.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    it("shows the text of recommendation.errors.ts for a 503 RECOMMENDATION_NOT_RELEASED", () => {
        const error = new ApiClientError(503, "Service Unavailable", { code: "RECOMMENDATION_NOT_RELEASED" });
        hook.usePurchaseEstimate.mockReturnValue({ data: undefined, isLoading: false, isError: true, error, isFetching: false, refetch });
        renderPage();

        expect(within(screen.getByRole("alert")).getByText("Fitur belum aktif.")).toBeTruthy();
    });

    it("shows 'Projection tidak ditemukan' for a 404", () => {
        const error = new ApiClientError(404, "Not Found", { code: "NOT_FOUND" });
        hook.usePurchaseEstimate.mockReturnValue({ data: undefined, isLoading: false, isError: true, error, isFetching: false, refetch });
        renderPage();

        expect(within(screen.getByRole("alert")).getByText("Projection tidak ditemukan. Pilih unit lain.")).toBeTruthy();
        // The user can still choose another unit.
        fireEvent.click(screen.getByRole("combobox", { name: "Unit" }));
        expect(screen.getAllByRole("option").length).toBeGreaterThan(0);
    });
});

describe("PurchaseEstimatePage toolbar", () => {
    it("refetches with 'Muat Ulang Estimasi'", () => {
        ready(approvedTwoRows);
        renderPage();

        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Estimasi" }));

        expect(refetch).toHaveBeenCalledTimes(1);
    });

    it("keeps the SKU column from hiding", () => {
        ready(approvedTwoRows);
        renderPage();

        fireEvent.click(screen.getByRole("button", { name: "Kolom" }));
        const panel = screen.getByLabelText("Pengaturan kolom");

        expect((within(panel).getByRole("checkbox", { name: "SKU" }) as HTMLButtonElement).disabled).toBe(true);
        expect((within(panel).getByRole("checkbox", { name: "Nama Item" }) as HTMLButtonElement).disabled).toBe(false);
    });

    it("downloads the CSV and prints the one read (BR8)", () => {
        ready(approvedTwoRows);
        renderPage();

        fireEvent.click(screen.getByRole("button", { name: /^CSV/ }));
        expect(outputs.downloadPurchaseEstimateCsv).toHaveBeenCalledTimes(1);
        expect(outputs.downloadPurchaseEstimateCsv.mock.calls[0]?.[0]).toBe(approvedTwoRows);

        fireEvent.click(screen.getByRole("button", { name: /^Print PDF/ }));
        expect(outputs.printPurchaseEstimate).toHaveBeenCalledTimes(1);
        expect(outputs.printPurchaseEstimate.mock.calls[0]?.[0]).toBe(approvedTwoRows);
    });
});
