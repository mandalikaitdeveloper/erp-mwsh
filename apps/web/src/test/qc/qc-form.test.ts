import { describe, expect, test, vi } from "vitest";
import type { FieldPath } from "react-hook-form";
import { ApiClientError } from "@/lib/api";
import { applyQCIssues, keepRows, showQCApiError, syncRows, todayInJakarta } from "@/features/qc/qc-form";
import { INTERNAL_SJ_MARK, formatSjChange, formatSjNumberWithMark, sjLabel } from "@/features/qc/qc-format";

type Values = { delivery_note_number: string; rows: Array<{ qty: number | null; reason: string }> };

// count_items.<wire>.<field> → rows.<form row>.<field>, through the wire-to-row index list.
const mapper = (wireRows: readonly number[]) => (path: string): FieldPath<Values> | null => {
  if (path === "delivery_note_number") return "delivery_note_number";
  const match = /^items\.(\d+)\.(qty|reason)$/.exec(path);
  const row = match ? wireRows[Number(match[1])] : undefined;
  if (!match || row === undefined) return null;
  return match[2] === "qty" ? `rows.${row}.qty` : `rows.${row}.reason`;
};

describe("keepRows", () => {
  test("keeps the selected rows and records the form row of each wire item", () => {
    const rows = [{ qty: 5 }, { qty: null }, { qty: 0 }, { qty: 7 }];
    const result = keepRows(rows, (row) => row.qty !== null && row.qty !== 0, (row) => ({ qty: row.qty }));
    expect(result.items).toEqual([{ qty: 5 }, { qty: 7 }]);
    expect(result.wireRows).toEqual([0, 3]);
  });
});

describe("applyQCIssues", () => {
  test("sets a mapped issue on its field and joins the other issues on root", () => {
    const setError = vi.fn();
    applyQCIssues(
      [
        { path: ["items", 1, "reason"], message: "Alasan wajib" },
        { path: ["expected_version"], message: "Versi tidak valid" },
        { path: [], message: "Minimal 1 item" },
      ],
      setError,
      mapper([0, 4]),
    );
    expect(setError).toHaveBeenCalledWith("rows.4.reason", { type: "validate", message: "Alasan wajib" });
    expect(setError).toHaveBeenCalledWith("root", { type: "validate", message: "Versi tidak valid Minimal 1 item" });
    expect(setError).toHaveBeenCalledTimes(2);
  });
});

describe("showQCApiError", () => {
  test("maps 400 details to fields and keeps an unknown path visible on root", () => {
    const setError = vi.fn();
    const error = new ApiClientError(400, "Validasi gagal", {
      details: [
        { path: "delivery_note_number", message: "Nomor SJ wajib diisi" },
        { path: ["items", 0, "qty"], message: "Jumlah melebihi sisa" },
        { path: "expected_po_version", message: "Versi PO wajib" },
      ],
    });
    showQCApiError(error, setError, mapper([2]));
    expect(setError).toHaveBeenCalledWith("delivery_note_number", { type: "server", message: "Nomor SJ wajib diisi" }, undefined);
    expect(setError).toHaveBeenCalledWith("rows.2.qty", { type: "server", message: "Jumlah melebihi sisa" }, undefined);
    expect(setError).toHaveBeenCalledWith("root", { type: "server", message: "Versi PO wajib" });
    expect(setError).toHaveBeenCalledTimes(3);
  });

  test("shows a non-field API error, such as 409, on root", () => {
    const setError = vi.fn();
    showQCApiError(new ApiClientError(409, "Data sudah berubah. Muat ulang."), setError, mapper([]));
    expect(setError).toHaveBeenCalledWith("root", { type: "server", message: "Data sudah berubah. Muat ulang." });
    expect(setError).toHaveBeenCalledTimes(1);
  });

  test("shows a 400 without details on root", () => {
    const setError = vi.fn();
    showQCApiError(new ApiClientError(400, "Saldo HOLD lot tidak mencukupi", { code: "STOCK_INSUFFICIENT" }), setError, mapper([]));
    expect(setError).toHaveBeenCalledWith("root", { type: "server", message: "Saldo HOLD lot tidak mencukupi" });
  });
});

describe("todayInJakarta", () => {
  test("returns the Asia/Jakarta calendar date, not the UTC date", () => {
    // 2026-10-18T18:30Z is 2026-10-19 01:30 in Jakarta (UTC+7).
    expect(todayInJakarta(new Date("2026-10-18T18:30:00.000Z"))).toBe("2026-10-19");
    expect(todayInJakarta(new Date("2026-10-19T16:59:00.000Z"))).toBe("2026-10-19");
  });
});

describe("syncRows", () => {
  type Row = { slug: string; qty: number | null };
  const blank = (slug: string): Row => ({ slug, qty: null });

  test("orders the rows as the current items and keeps typed values by slug", () => {
    const rows: Row[] = [{ slug: "a", qty: 1 }, { slug: "b", qty: 2 }];
    expect(syncRows(rows, ["b", "a"], (row) => row.slug, blank)).toEqual([{ slug: "b", qty: 2 }, { slug: "a", qty: 1 }]);
  });

  test("drops the row of an item that left the list and adds a blank row for a new item", () => {
    // A 409 reload: item b has no room left, item c is new and comes before a.
    const rows: Row[] = [{ slug: "a", qty: 1 }, { slug: "b", qty: 2 }];
    expect(syncRows(rows, ["c", "a"], (row) => row.slug, blank)).toEqual([{ slug: "c", qty: null }, { slug: "a", qty: 1 }]);
  });

  test("returns the same array when nothing changed, so the form is not written again", () => {
    const rows: Row[] = [{ slug: "a", qty: 1 }];
    expect(syncRows(rows, ["a"], (row) => row.slug, blank)).toBe(rows);
  });
});

// The mark of an internal SJ number (final-decision BR67, AC95): the label of a text and of a print.
describe("internal SJ number mark (qc-format)", () => {
  test("AC95 an internal number has the mark in its text; a real number and an empty one have none", () => {
    expect(formatSjNumberWithMark("SJ-2612-IMP-005", true)).toBe("SJ-2612-IMP-005 (Nomor internal)");
    expect(formatSjNumberWithMark("SJ-01", false)).toBe("SJ-01");
    expect(formatSjNumberWithMark("SJ-01", undefined)).toBe("SJ-01");
    expect(formatSjNumberWithMark(null, true)).toBe("-");
    expect(INTERNAL_SJ_MARK).toBe("Nomor internal");
  });

  test("AC95 the SJ label of a choice or a lot names the mark only for an internal number", () => {
    expect(sjLabel("SJ-2612-IMP-005", true)).toBe("SJ SJ-2612-IMP-005 (Nomor internal)");
    expect(sjLabel("SJ-01")).toBe("SJ SJ-01");
    expect(sjLabel(null, true)).toBe("Tanpa nomor SJ");
  });

  // C11: the event of final-decision README.md:535 and ui.md:69 has numeric dates, not the "22 Des 2026" of the other SJ texts.
  test("AC96 the Riwayat row of a replacement names the old and the new number with their dates as DD/MM/YYYY", () => {
    expect(formatSjChange({ from: "SJ-2612-IMP-005", from_date: "2026-12-22", to: "SJ/XII/778", to_date: "2026-12-21" }))
      .toBe("Nomor SJ SJ-2612-IMP-005 (22/12/2026) → SJ/XII/778 (21/12/2026)");
  });
});
