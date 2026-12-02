/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  const props = {
    locations: [GUDANG_A],
    pending: false,
    onFile: vi.fn(),
    onTemplate: vi.fn(),
    ...overrides,
  };
  render(<ImportUploadSection {...props} />);
  return props;
}

it("shows the format help and the template action", () => {
  const { onTemplate } = renderSection();
  const helpLines = [
    "Kolom QTY: jumlah tanpa pemisah ribuan. Desimal boleh pakai titik atau koma.",
    "RM maksimal 2 angka di belakang pemisah. FG bilangan bulat. Contoh: 12, 2,5, 2.5",
    'Pemisah kolom: koma atau titik koma. Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5".',
  ];
  for (const line of helpLines) expect(screen.getByText(line)).toBeTruthy();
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

it("blocks the template button and shows the wait text while the template downloads", () => {
  renderSection({ templatePending: true });
  const button = screen.getByRole("button", { name: "Mengunduh..." }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
});
