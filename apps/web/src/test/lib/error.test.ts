import { describe, expect, it, vi } from "vitest";
import type { FieldValues, UseFormSetError } from "react-hook-form";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";

/** Form shape mirroring the PO editor: top-level fields + nested item rows. */
interface PoFormValues {
  reason: string;
  items: Array<{
    qty: number;
    override_reason: string | null;
  }>;
}

/** Real UseFormSetError-typed recorder; records every (field, error) call. */
function recordSetError<T extends FieldValues>() {
  const calls: Array<{ name: string; error: { type?: string; message?: string } }> = [];
  const setError: UseFormSetError<T> = (name, error) => {
    calls.push({ name, error });
  };
  return { setError, calls };
}

function validationError(
  details: Array<{ path: string | Array<string | number>; message: string }>,
): ApiClientError {
  return new ApiClientError(400, "Validasi gagal", { details });
}

describe("handleApiFormError", () => {
  it("maps a nested issue path to the full dotted form path", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const error = validationError([
      { path: ["items", 0, "override_reason"], message: "Alasan override wajib diisi" },
    ]);

    const result = handleApiFormError(error, setError);

    expect(result).toBe(true);
    expect(calls).toEqual([
      {
        name: "items.0.override_reason",
        error: { type: "server", message: "Alasan override wajib diisi" },
      },
    ]);
  });

  it("still maps flat top-level fields (backward compatible)", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const error = validationError([{ path: ["reason"], message: "Alasan wajib diisi" }]);

    const result = handleApiFormError(error, setError);

    expect(result).toBe(true);
    expect(calls).toEqual([
      { name: "reason", error: { type: "server", message: "Alasan wajib diisi" } },
    ]);
  });

  it("accepts a pre-joined string path unchanged", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const error = validationError([
      { path: "items.0.override_reason", message: "Alasan override wajib diisi" },
    ]);

    const result = handleApiFormError(error, setError);

    expect(result).toBe(true);
    expect(calls).toEqual([
      {
        name: "items.0.override_reason",
        error: { type: "server", message: "Alasan override wajib diisi" },
      },
    ]);
  });

  it("maps valid issues when details also contains malformed entries", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const error = new ApiClientError(400, "Validasi gagal", {
      details: [null, { path: ["items", 0, "qty"], message: "Qty minimal 1" }],
    });

    const result = handleApiFormError(error, setError);

    expect(result).toBe(true);
    expect(calls).toEqual([
      { name: "items.0.qty", error: { type: "server", message: "Qty minimal 1" } },
    ]);
  });

  it("surfaces an empty-path issue via onUnmappedIssue instead of setError", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const onUnmappedIssue = vi.fn();
    const error = validationError([{ path: [], message: "Minimal satu item diperlukan" }]);

    const result = handleApiFormError(error, setError, { onUnmappedIssue });

    expect(result).toBe(true);
    expect(onUnmappedIssue).toHaveBeenCalledTimes(1);
    expect(onUnmappedIssue).toHaveBeenCalledWith("Minimal satu item diperlukan");
    expect(calls).toHaveLength(0);
  });

  it("surfaces paths with empty segments via onUnmappedIssue instead of setError", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const onUnmappedIssue = vi.fn();
    const error = validationError([
      { path: ["items", 0, ""], message: "Nama field tidak valid" },
    ]);

    const result = handleApiFormError(error, setError, { onUnmappedIssue });

    expect(result).toBe(true);
    expect(onUnmappedIssue).toHaveBeenCalledWith("Nama field tidak valid");
    expect(calls).toHaveLength(0);
  });

  it("surfaces an empty string path via onUnmappedIssue instead of setError", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const onUnmappedIssue = vi.fn();
    const error = validationError([{ path: "", message: "Nama field tidak valid" }]);

    const result = handleApiFormError(error, setError, { onUnmappedIssue });

    expect(result).toBe(true);
    expect(onUnmappedIssue).toHaveBeenCalledWith("Nama field tidak valid");
    expect(calls).toHaveLength(0);
  });

  it("surfaces dotted paths with empty segments via onUnmappedIssue instead of setError", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const onUnmappedIssue = vi.fn();
    const error = validationError([{ path: "items..qty", message: "Nama field tidak valid" }]);

    const result = handleApiFormError(error, setError, { onUnmappedIssue });

    expect(result).toBe(true);
    expect(onUnmappedIssue).toHaveBeenCalledWith("Nama field tidak valid");
    expect(calls).toHaveLength(0);
  });

  it("handles a mix of mapped and unmapped issues", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const onUnmappedIssue = vi.fn();
    const error = validationError([
      { path: [], message: "Minimal satu item diperlukan" },
      { path: ["items", 0, "qty"], message: "Qty minimal 1" },
    ]);

    const result = handleApiFormError(error, setError, { onUnmappedIssue });

    expect(result).toBe(true);
    expect(calls).toEqual([
      { name: "items.0.qty", error: { type: "server", message: "Qty minimal 1" } },
    ]);
    expect(onUnmappedIssue).toHaveBeenCalledTimes(1);
  });

  it("returns false when no issue could be handled and no callback is given", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const error = validationError([{ path: [], message: "Gagal validasi" }]);

    const result = handleApiFormError(error, setError);

    expect(result).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("returns false for non-400 errors without touching the form", () => {
    const { setError, calls } = recordSetError<PoFormValues>();

    expect(handleApiFormError(new ApiClientError(409, "Data sudah ada"), setError)).toBe(false);
    expect(handleApiFormError(new Error("bukan ApiClientError"), setError)).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("returns false for a 400 without details", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const error = new ApiClientError(400, "Bad request", { message: "Bad request" });

    const result = handleApiFormError(error, setError);

    expect(result).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("maps 422 validation details to a nested checkbox field", () => {
    const { setError, calls } = recordSetError<PoFormValues>();
    const error = new ApiClientError(422, "Supplier belum terdaftar", {
      details: [{
        path: ["items", 0, "sync_master_price"],
        message: "Supplier belum terdaftar untuk RM ini",
      }],
    });

    expect(handleApiFormError(error, setError)).toBe(true);
    expect(calls).toEqual([{
      name: "items.0.sync_master_price",
      error: { type: "server", message: "Supplier belum terdaftar untuk RM ini" },
    }]);
  });
});

describe("itemErrorMessage (N7 item master codes)", () => {
    it("maps every ITEM_ERROR_CODE to the Indonesian text of ui.md", async () => {
        const { itemErrorMessage } = await import("@/lib/utils/error");
        const { ApiClientError } = await import("@/lib/api");
        const fail = (status: number, code: string, details?: unknown) =>
            new ApiClientError(status, "server text", { code, ...(details === undefined ? {} : { details }) });

        expect(itemErrorMessage(fail(409, "ITEM_LAST_ROLE"))).toBe("Peran terakhir tidak bisa dihapus. Pindahkan barang ke Sampah.");
        expect(itemErrorMessage(fail(403, "ITEM_ROLE_FORBIDDEN"))).toBe("Anda tidak punya akses untuk mengubah barang ini di kedua menu.");
        expect(itemErrorMessage(fail(409, "ITEM_ROLE_IN_USE", { reason: "OPEN_PO" }), { role: "RM" }))
            .toBe("Peran RM masih dipakai di PO, Work Order, resep, atau QC. Peran tidak bisa dihapus.");
        expect(itemErrorMessage(fail(409, "ITEM_ROLE_IN_USE", { reason: "HOLD_BALANCE" }), { role: "FG" }))
            .toBe("Peran FG masih dipakai di PO, Work Order, resep, atau QC. Peran tidak bisa dihapus.");
        expect(itemErrorMessage(fail(409, "ITEM_ROLE_ACTIVE"), { role: "RM" })).toBe("Peran RM sudah aktif.");
        expect(itemErrorMessage(fail(404, "ITEM_NOT_FOUND"))).toBe("Barang tidak ditemukan atau sudah ada di Sampah.");
        expect(itemErrorMessage(fail(409, "ITEM_SKU_TAKEN"))).toBe("SKU sudah dipakai barang lain.");
        expect(itemErrorMessage(fail(422, "ITEM_SKU_LOCKED"))).toBe("SKU tidak bisa diubah karena barang pernah menjadi FG.");
        expect(itemErrorMessage(fail(409, "ITEM_FRACTIONAL_OBLIGATION"))).toBe("Peran FG tidak bisa ditambahkan: ada kewajiban dengan jumlah pecahan.");
        expect(itemErrorMessage(fail(422, "ITEM_DISCONTINUED"))).toBe("Barang berstatus Discontinue tidak bisa dipesan.");
        expect(itemErrorMessage(fail(422, "STOCK_QTY_NOT_WHOLE"))).toBe("Jumlah barang dengan peran FG harus bilangan bulat.");
        expect(itemErrorMessage(fail(422, "STOCK_HOLD_NOT_ALLOWED"))).toBe("Stok HOLD hanya boleh di gudang QC Incoming untuk barang tanpa peran RM.");
    });

    it("uses a neutral role name when the caller gives none", async () => {
        const { itemErrorMessage } = await import("@/lib/utils/error");
        const { ApiClientError } = await import("@/lib/api");

        expect(itemErrorMessage(new ApiClientError(409, "x", { code: "ITEM_ROLE_ACTIVE" }))).toBe("Peran ini sudah aktif.");
    });

    it("returns undefined for a reused code, an unknown code, a plain error, and a missing code", async () => {
        const { itemErrorMessage } = await import("@/lib/utils/error");
        const { ApiClientError } = await import("@/lib/api");

        expect(itemErrorMessage(new ApiClientError(409, "x", { code: "PRODEV_OPEN_MEMBER" }))).toBeUndefined();
        expect(itemErrorMessage(new ApiClientError(403, "x", { code: "FORBIDDEN" }))).toBeUndefined();
        expect(itemErrorMessage(new ApiClientError(400, "x", { code: "STOCK_INSUFFICIENT" }))).toBeUndefined();
        expect(itemErrorMessage(new ApiClientError(500, "x", null))).toBeUndefined();
        expect(itemErrorMessage(new Error("ITEM_LAST_ROLE"))).toBeUndefined();
    });
});
