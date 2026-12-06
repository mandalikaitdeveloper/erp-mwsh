/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { OutletSalesImportPage } from "@/features/warehouse/item-stock/outlet-sales/components/outlet-sales-import-page";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { detailBody, enqueueBody, IMPORT_ID, previewBody, statusBody } from "./outlet-sales-fixtures";

const preview = vi.hoisted(() => vi.fn());
const execute = vi.hoisted(() => vi.fn());
const templateMutate = vi.hoisted(() => vi.fn());
const executeState = vi.hoisted(() => ({ pending: false }));
const setImportId = vi.hoisted(() => vi.fn());
const searchId = vi.hoisted(() => ({ value: "" }));
const previewQuery = vi.hoisted(() => vi.fn());
const statusQuery = vi.hoisted(() => vi.fn());
const detailQuery = vi.hoisted(() => vi.fn());

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    Link: (await import("@/test/warehouse/item-stock/card/link-mock")).MockLink,
}));
vi.mock("@/features/warehouse/item-stock/outlet-sales/use.outlet-sales", () => ({
    // The import id of the URL is read and written through the typed search hook.
    useOutletSalesImportSearch: () => ({ importId: searchId.value, setImportId }),
    useActionOutletSalesImport: () => ({
        preview: { mutateAsync: preview, isPending: false },
        template: { mutate: templateMutate, isPending: false },
        execute: { mutateAsync: execute, isPending: executeState.pending },
    }),
    useOutletSalesImportPreview: previewQuery,
    useOutletSalesImportStatus: statusQuery,
    useOutletSalesImport: detailQuery,
}));
vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
});
Element.prototype.scrollIntoView = vi.fn();

const idle = { isLoading: false, isError: false, data: undefined };

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-07T05:00:00Z"));
    searchId.value = "";
    executeState.pending = false;
    previewQuery.mockReturnValue(idle);
    statusQuery.mockReturnValue({ ...idle, done: false, failed: false, refetch: vi.fn() });
    detailQuery.mockReturnValue(idle);
});
afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
});

const renderPage = () => {
    const store = createStore();
    render(<Provider store={store}><OutletSalesImportPage /></Provider>);
    return store;
};

/** Shows step 2 for the import id of the URL, with a valid preview. */
function showPreviewStep() {
    searchId.value = IMPORT_ID;
    previewQuery.mockReturnValue({ ...idle, data: previewBody });
}

async function pickDay(day: string) {
    fireEvent.click(screen.getByRole("button", { name: "Tanggal Penjualan" }));
    await waitFor(() => expect(document.querySelector(`button[data-day="${day}"]`)).not.toBeNull());
    fireEvent.click(document.querySelector(`button[data-day="${day}"]`) as HTMLButtonElement);
}

/** Starts the job from step 2 and returns once the execute request is sent. */
async function startImport() {
    showPreviewStep();
    execute.mockResolvedValueOnce(enqueueBody);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IMPORT_ID));
}

it("shows all four wizard steps and the upload section first", () => {
    renderPage();
    for (const step of ["1. Unggah", "2. Pratinjau", "3. Jalankan", "4. Hasil"]) expect(screen.getByText(step)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Impor Penjualan Outlet" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pilih File" })).toBeTruthy();
    const back = screen.getByRole("link", { name: "Kembali ke Daftar" }).getAttribute("href") ?? "";
    expect(back.startsWith("/outlet/item-stock?")).toBe(true);
    expect(new URLSearchParams(back.split("?")[1]).get("tab")).toBe("sales-import");
});

it("uploads the file with the sales date, then writes the import id into the URL (AC164)", async () => {
    preview.mockResolvedValueOnce(previewBody);
    renderPage();
    await pickDay("2026-12-05");
    fireEvent.click(screen.getByRole("button", { name: "Pilih File" }));
    const file = new File(["OUTLET,SKU,QTY"], "penjualan.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText("File CSV"), { target: { files: [file] } });
    await waitFor(() => expect(preview).toHaveBeenCalledWith({ file, request: { sales_date: "2026-12-05" } }));
    await waitFor(() => expect(setImportId).toHaveBeenLastCalledWith(IMPORT_ID));
});

it("shows the server text of a refused file in an Alert and leaves no import id (AC165)", async () => {
    preview.mockRejectedValueOnce(new ApiClientError(400, "Kolom QTY tidak ada", { code: "IMPORT_HEADER_MISSING" }));
    renderPage();
    await pickDay("2026-12-05");
    fireEvent.click(screen.getByRole("button", { name: "Pilih File" }));
    fireEvent.change(screen.getByLabelText("File CSV"), { target: { files: [new File(["OUTLET,SKU"], "x.csv")] } });
    // The CSV rules are an info Alert too, so the refusal is found by its text.
    const refusal = (await screen.findByText("Kolom QTY tidak ada")).closest('[role="alert"]');
    expect(refusal?.className).toContain("text-destructive");
    expect(setImportId).toHaveBeenCalledTimes(1);
    expect(setImportId).toHaveBeenCalledWith(undefined);
});

it("sends a rate limit of the upload to the toast channel, not the Alert", async () => {
    preview.mockRejectedValueOnce(new ApiClientError(429, "Too many"));
    const store = renderPage();
    await pickDay("2026-12-05");
    fireEvent.click(screen.getByRole("button", { name: "Pilih File" }));
    fireEvent.change(screen.getByLabelText("File CSV"), { target: { files: [new File(["x"], "x.csv")] } });
    const text = "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi.";
    await waitFor(() => expect(store.get(errorAtom)).toMatchObject({ message: text }));
    expect(screen.queryByText(text)).toBeNull();
});

it("reloads the preview of the import id in the URL (AC174)", () => {
    showPreviewStep();
    renderPage();
    expect(screen.getByText("1 baris valid, 0 dilewati (QTY 0), 0 error")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pilih File" })).toBeNull();
    expect(screen.getByRole("button", { name: "Jalankan Import" })).toBeTruthy();
});

it("shows a skeleton while the preview reloads and an Alert when it is gone", () => {
    searchId.value = IMPORT_ID;
    previewQuery.mockReturnValue({ ...idle, isLoading: true });
    const view = render(<OutletSalesImportPage />);
    expect(screen.getByLabelText("Memuat pratinjau").querySelector('[data-slot="skeleton"]')).toBeTruthy();
    previewQuery.mockReturnValue({ ...idle, isError: true, error: new ApiClientError(404, "gone"), refetch: vi.fn() });
    view.rerender(<OutletSalesImportPage />);
    expect(screen.getByRole("alert").textContent).toContain("Pratinjau tidak ditemukan. Unggah file lagi.");
});

it("returns to step 1 with \"Unggah file lain\" by clearing the import id", () => {
    showPreviewStep();
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Unggah file lain" }));
    expect(setImportId).toHaveBeenCalledWith(undefined);
});

it("maps a refused execute (A43) to its Alert", async () => {
    showPreviewStep();
    execute.mockRejectedValueOnce(new ApiClientError(400, "x", { code: "SALES_IMPORT_EMPTY" }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Tidak ada baris untuk diposting: semua jumlah 0.");
});

it("shows the progress of the job in step 3 while it runs", async () => {
    statusQuery.mockReturnValue({ ...idle, data: statusBody("RUNNING"), done: false, failed: false, refetch: vi.fn() });
    await startImport();
    const progress = (await screen.findByRole("heading", { name: "3. Jalankan" })).closest("section") as HTMLElement;
    await within(progress).findByText("Berjalan");
    expect(within(progress).getByText("Berjalan")).toBeTruthy();
    expect(within(progress).getByRole("progressbar", { name: "Progres impor" })).toBeTruthy();
});

it("shows the result text and the link to the import page when the job is done (AC164)", async () => {
    statusQuery.mockReturnValue({ ...idle, data: statusBody("DONE"), done: true, failed: false, refetch: vi.fn() });
    detailQuery.mockReturnValue({ ...idle, data: detailBody });
    await startImport();
    expect(await screen.findByText("Impor IPO-202612-00001 diposting: 1 baris, 1 outlet.")).toBeTruthy();
    expect((await screen.findByRole("link", { name: "Lihat Impor" })).getAttribute("href")).toBe("/outlet/item-stock/sales-import/ipo-202612-00001");
    expect(detailQuery).toHaveBeenCalledWith("ipo-202612-00001");
});

it("keeps the link to the import page when its detail does not load", async () => {
    statusQuery.mockReturnValue({ ...idle, data: statusBody("DONE"), done: true, failed: false, refetch: vi.fn() });
    detailQuery.mockReturnValue({ ...idle, isError: true });
    await startImport();
    expect(await screen.findByText("Impor diposting.")).toBeTruthy();
    expect(await screen.findByRole("link", { name: "Lihat Impor" })).toBeTruthy();
});

it("shows the failure Alert with the failed rows and no link to an import (AC169)", async () => {
    const failed = {
        ...statusBody("FAILED"),
        failed_rows: [{ row_number: 2, outlet_code: "OTL-TP", sku: "GOR-30", message: "Melebihi stok Good outlet (Stok: 2)" }],
    };
    statusQuery.mockReturnValue({ ...idle, data: failed, done: false, failed: true, refetch: vi.fn() });
    await startImport();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Impor gagal, tidak ada stok yang berubah. Stok Good outlet tidak cukup untuk baris di bawah.");
    expect(alert.textContent).not.toContain("STOCK_INSUFFICIENT");
    const rowEl = screen.getByText("Melebihi stok Good outlet (Stok: 2)").closest("tr") as HTMLElement;
    expect(within(rowEl).getByText("OTL-TP")).toBeTruthy();
    expect(within(rowEl).getByText("GOR-30")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Lihat Impor" })).toBeNull();
    expect(screen.getByRole("link", { name: "Kembali ke Daftar" })).toBeTruthy();
});

it("says that the status is uncertain when the poll fails (DS-M07)", async () => {
    statusQuery.mockReturnValue({ ...idle, isError: true, error: new Error("net"), done: false, failed: false, refetch: vi.fn() });
    await startImport();
    expect((await screen.findByRole("alert")).textContent).toContain("Impor mungkin masih berjalan");
});
