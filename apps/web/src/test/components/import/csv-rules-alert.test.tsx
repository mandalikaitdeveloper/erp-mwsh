/** @vitest-environment jsdom */
import { expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { CsvRulesAlert } from "@/components/import/csv-rules-alert";

it("shows the CSV rules in order without actions", () => {
  render(<CsvRulesAlert />);
  expect(screen.getByText("Aturan file CSV")).toBeTruthy();
  expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "Pemisah kolom: koma (,) atau titik koma (;).",
    "Desimal: koma atau titik, contoh 1,5 = 1.5.",
    "Tanpa pemisah ribuan: tulis 10000.",
    "1,500 atau 10.000 ditolak karena ambigu. Tulis 1500 atau 1,5.",
    "Simpan dari Excel atau Google Sheets sebagai CSV, bukan .xlsx.",
  ]);
  expect(within(screen.getByRole("alert")).queryByRole("button")).toBeNull();
  expect(within(screen.getByRole("alert")).queryByRole("link")).toBeNull();
});
