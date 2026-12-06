/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OutletSalesUploadSection } from "@/features/warehouse/item-stock/outlet-sales/components/outlet-sales-upload-section";

vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
});
Element.prototype.scrollIntoView = vi.fn();

// Today is 2026-12-07 in Asia/Jakarta (AC165).
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-07T05:00:00Z"));
});
afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

function renderSection(overrides: Partial<Parameters<typeof OutletSalesUploadSection>[0]> = {}) {
    const onFile = vi.fn<(file: File, salesDate: string) => void>();
    const onTemplate = vi.fn();
    render(<OutletSalesUploadSection pending={false} onFile={onFile} onTemplate={onTemplate} {...overrides} />);
    return { onFile, onTemplate };
}

/** Opens the calendar of "Tanggal Penjualan" and picks a day. The calendar shows December 2026 (today). */
async function pickDay(day: string) {
    fireEvent.click(screen.getByRole("button", { name: "Tanggal Penjualan" }));
    await waitFor(() => expect(document.querySelector(`button[data-day="${day}"]`)).not.toBeNull());
    fireEvent.click(document.querySelector(`button[data-day="${day}"]`) as HTMLButtonElement);
}

function chooseFile() {
    const file = new File(["OUTLET,SKU,QTY\nOTL-TP,GOR-30,3"], "penjualan.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText("File CSV"), { target: { files: [file] } });
    return file;
}

it("shows the CSV rules, the format help, and the template action (A38)", () => {
    const { onTemplate } = renderSection();
    expect(screen.getByText("Aturan file CSV")).toBeTruthy();
    expect(screen.getByText("Kolom: OUTLET, SKU, QTY. QTY bilangan bulat; negatif = retur pelanggan; 0 dilewati.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unduh Template" }));
    expect(onTemplate).toHaveBeenCalledOnce();
});

it("has no default sales date: the field shows its placeholder", () => {
    renderSection();
    const trigger = screen.getByRole("button", { name: "Tanggal Penjualan" });
    expect(trigger.textContent).toContain("Pilih tanggal");
});

it("refuses a file picker with no sales date and names the field (AC165)", async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "Pilih File" }));
    expect(await screen.findByText("Tanggal penjualan wajib diisi")).toBeTruthy();
    expect(click).not.toHaveBeenCalled();
    click.mockRestore();
});

it("shows the field error for a sales date after today and keeps the file picker closed (AC165)", async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    const { onFile } = renderSection();
    await pickDay("2026-12-08");
    fireEvent.click(screen.getByRole("button", { name: "Pilih File" }));
    expect(await screen.findByText("Tanggal penjualan tidak boleh setelah hari ini")).toBeTruthy();
    expect(click).not.toHaveBeenCalled();
    expect(onFile).not.toHaveBeenCalled();
    click.mockRestore();
});

it("opens the file picker for a valid sales date and sends the file with that date (AC164)", async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    const { onFile } = renderSection();
    await pickDay("2026-12-05");
    fireEvent.click(screen.getByRole("button", { name: "Pilih File" }));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    const file = chooseFile();
    expect(onFile).toHaveBeenCalledWith(file, "2026-12-05");
    click.mockRestore();
});

it("accepts today as the sales date", async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    renderSection();
    await pickDay("2026-12-07");
    fireEvent.click(screen.getByRole("button", { name: "Pilih File" }));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    click.mockRestore();
});

it("closes every action while the file is processed", () => {
    renderSection({ pending: true });
    expect((screen.getByRole("button", { name: "Pilih File" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Unduh Template" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Memproses file...")).toBeTruthy();
});

it("shows the template pending label", () => {
    renderSection({ templatePending: true });
    expect(screen.getByRole("button", { name: "Mengunduh..." })).toBeTruthy();
});
