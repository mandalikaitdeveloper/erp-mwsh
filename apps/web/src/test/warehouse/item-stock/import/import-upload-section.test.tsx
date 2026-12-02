/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ImportUploadSection } from "@/features/warehouse/item-stock/import/components/import-upload-section";

afterEach(cleanup);
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = vi.fn();
it("shows the warehouse options, format help, and template action", () => {
  const download = vi.fn();
  render(<ImportUploadSection locations={[{ slug: "a", name: "Gudang A" }]} pending={false}
    onFile={vi.fn()} onTemplate={download} />);
  expect(screen.getByText("Kolom QTY: jumlah tanpa pemisah ribuan. Desimal boleh pakai titik atau koma.")).toBeTruthy();
  expect(screen.getByText("RM maksimal 2 angka di belakang pemisah. FG bilangan bulat. Contoh: 12, 2,5, 2.5")).toBeTruthy();
  expect(screen.getByText('Pemisah kolom: koma atau titik koma. Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5".')).toBeTruthy();
  fireEvent.click(screen.getByText("Unduh Template"));
  expect(download).toHaveBeenCalledOnce();
});
it("lists the supplied locations in a fixed-width field", async () => {
  render(<ImportUploadSection locations={[{ slug: "a", name: "Gudang A" }, { slug: "b", name: "Gudang B" }]}
    pending={false} onFile={vi.fn()} onTemplate={vi.fn()} />);
  const field = screen.getByRole("combobox");
  expect(field.parentElement?.parentElement?.className).toContain("w-56");
  fireEvent.click(field);
  expect(await screen.findByText("Gudang A")).toBeTruthy();
  expect(screen.getByText("Gudang B")).toBeTruthy();
  expect(screen.queryByText("Gudang QC")).toBeNull();
});
