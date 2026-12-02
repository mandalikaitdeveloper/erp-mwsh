/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ImportUploadSection } from "@/features/warehouse/item-stock/import/components/import-upload-section";

afterEach(cleanup);
vi.stubGlobal("ResizeObserver", class {
  observe() {}
  unobserve() {}
  disconnect() {}
});
Element.prototype.scrollIntoView = vi.fn();

const GUDANG_A = { slug: "a", name: "Gudang A" };
const GUDANG_B = { slug: "b", name: "Gudang B" };

function renderSection(overrides: Partial<Parameters<typeof ImportUploadSection>[0]> = {}) {
  const onFile = vi.fn<(file: File, location: string) => void>();
  const props = {
    locations: [GUDANG_A],
    pending: false,
    onFile,
    onTemplate: vi.fn(),
    ...overrides,
  };
  const view = render(<ImportUploadSection {...props} />);
  const rerender = (next: Partial<Parameters<typeof ImportUploadSection>[0]>) =>
    view.rerender(<ImportUploadSection {...props} {...next} />);
  return { ...props, onFile, rerender };
}

it("shows the format help and the template action", () => {
  const { onTemplate } = renderSection();
  const helpLines = [
    "RM maksimal 2 angka di belakang pemisah. FG bilangan bulat. Contoh: 12, 2,5, 2.5",
    'Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5".',
  ];
  for (const line of helpLines) expect(screen.getByText(line)).toBeTruthy();
  expect(screen.queryByText(/Kolom QTY:/i)).toBeNull();
  const rulesTitle = screen.getByText("Aturan file CSV");
  const warehouseSelect = screen.getByRole("combobox");
  expect(rulesTitle.compareDocumentPosition(warehouseSelect) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(warehouseSelect.compareDocumentPosition(screen.getByText(helpLines[0])) &
    Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(screen.getByText("Unduh Template"));
  expect(onTemplate).toHaveBeenCalledOnce();
});

it("lists the supplied locations in a fixed-width field", async () => {
  renderSection({ locations: [GUDANG_A, GUDANG_B] });
  const field = screen.getByRole("combobox");
  const width = field.parentElement?.parentElement?.className ?? "";
  expect(width).toContain("w-56");
  expect(width).not.toContain("w-full");
  expect(width).not.toContain("flex-1");
  fireEvent.click(field);
  expect(await screen.findByText("Gudang A")).toBeTruthy();
  expect(screen.getByText("Gudang B")).toBeTruthy();
  expect(screen.queryByText("Gudang QC")).toBeNull();
});

it("says that no Warehouse exists and blocks the file picker", () => {
  renderSection({ locations: [] });
  expect(screen.getByText("Belum ada gudang untuk stok")).toBeTruthy();
  const pick = screen.getByRole("button", { name: "Pilih File" }) as HTMLButtonElement;
  expect(pick.disabled).toBe(true);
});

it("does not say that no Warehouse exists while the list loads", () => {
  renderSection({ locations: [], locationsLoading: true });
  expect(screen.queryByText("Belum ada gudang untuk stok")).toBeNull();
});

it("keeps file selection disabled until a Warehouse is selected", () => {
  renderSection();
  expect((screen.getByRole("button", { name: "Pilih File" }) as HTMLButtonElement).disabled).toBe(true);
});

it("does not say that no Warehouse exists when the Warehouse lookup failed", () => {
  renderSection({ locations: [], locationsError: true });
  expect(screen.queryByText("Belum ada gudang untuk stok")).toBeNull();
  const field = screen.getByRole("combobox") as HTMLButtonElement;
  expect(field.textContent).toContain("Pilih Gudang");
  expect(field.disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Pilih File" }) as HTMLButtonElement).disabled).toBe(true);
});

it("opens the file picker after a Warehouse is picked and passes the file with its Warehouse", async () => {
  const { onFile } = renderSection({ locations: [GUDANG_A, GUDANG_B] });
  const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => undefined);
  try {
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByText("Gudang B"));
    const pick = screen.getByRole("button", { name: "Pilih File" }) as HTMLButtonElement;
    await waitFor(() => expect(pick.disabled).toBe(false));
    fireEvent.click(pick);
    await waitFor(() => expect(click).toHaveBeenCalledOnce());

    const input = screen.getByLabelText("File CSV") as HTMLInputElement;
    const file = new File(["SKU,QTY"], "stock.csv");
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFile.mock.calls).toEqual([[file, "b"]]);
    expect(input.value).toBe("");

    fireEvent.change(input, { target: { files: [file] } });
    expect(onFile.mock.calls).toEqual([[file, "b"], [file, "b"]]);
  } finally {
    click.mockRestore();
  }
});

it("does not call onFile when the picker closes without a file", () => {
  const { onFile } = renderSection();
  fireEvent.change(screen.getByLabelText("File CSV"), { target: { files: [] } });
  expect(onFile).not.toHaveBeenCalled();
});

it("shows the wait text and blocks every control while the file is processed", async () => {
  const { rerender } = renderSection();
  // A Warehouse is picked first, so only `pending` can disable the controls.
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.click(await screen.findByText("Gudang A"));
  const pick = screen.getByRole("button", { name: "Pilih File" }) as HTMLButtonElement;
  await waitFor(() => expect(pick.disabled).toBe(false));
  expect((screen.getByRole("combobox") as HTMLButtonElement).disabled).toBe(false);
  expect((screen.getByRole("button", { name: "Unduh Template" }) as HTMLButtonElement).disabled).toBe(false);
  expect(screen.queryByText("Memproses file...")).toBeNull();

  rerender({ pending: true });

  expect(screen.getByText("Memproses file...")).toBeTruthy();
  expect((screen.getByRole("combobox") as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Unduh Template" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Pilih File" }) as HTMLButtonElement).disabled).toBe(true);
});

it("blocks the template button and shows the wait text while the template downloads", () => {
  renderSection({ templatePending: true });
  const button = screen.getByRole("button", { name: "Mengunduh..." }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
});
