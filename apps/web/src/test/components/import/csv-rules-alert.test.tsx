/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { CsvRulesAlert } from "@/components/import/csv-rules-alert";

afterEach(cleanup);

it("shows the approved CSV rules", () => {
    render(<CsvRulesAlert />);
    for (const text of [
        "Aturan file CSV",
        "Pemisah kolom: koma (,) atau titik koma (;).",
        "Desimal: koma atau titik, contoh 1,5 = 1.5.",
        "Tanpa pemisah ribuan: tulis 10000.",
        "1,500 atau 10.000 ditolak karena ambigu. Tulis 1500 atau 1,5.",
        "Simpan dari Excel atau Google Sheets sebagai CSV, bukan .xlsx.",
    ]) expect(screen.getByText(text, { exact: true })).toBeDefined();
});
