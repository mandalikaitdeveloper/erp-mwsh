import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(),
  apiFetchBlob: vi.fn(),
}));
import { ApiClientError, apiFetch, apiFetchBlob } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/import/import.service";

afterEach(() => {
  vi.mocked(apiFetch).mockReset();
  vi.mocked(apiFetchBlob).mockReset();
});

const ID = "c5b5e331-dce0-43cf-94cc-2eb376fa4d90";
const PREVIEW = {
  import_id: ID,
  location: { slug: "a", name: "A" },
  counts: { valid: 0, skipped: 0, error: 0 },
  rows: [],
};
const STATUS = {
  import_id: ID,
  state: "DONE",
  total: 0,
  processed: 0,
  posted: 0,
  skipped: 0,
  failed: 0,
  failed_reason: null,
  rows: [],
};

describe("preview", () => {
  it("posts the file and location in one call", async () => {
    const file = new File(["SKU,QTY"], "stock.csv");
    vi.mocked(apiFetch).mockResolvedValueOnce(PREVIEW);

    expect(await service.preview("fg", file, { location_slug: "a" })).toEqual(PREVIEW);

    expect(vi.mocked(apiFetch).mock.calls).toHaveLength(1);
    const [path, options] = vi.mocked(apiFetch).mock.calls[0]!;
    expect(path).toBe("/warehouse/item-stock/fg/import/preview");
    expect(options?.method).toBe("POST");
    expect(Object.fromEntries(options!.formData!.entries())).toEqual({ file, location_slug: "a" });
  });

  it("refuses a blank Warehouse before any request", async () => {
    await expect(service.preview("fg", new File(["x"], "x.csv"), { location_slug: " " })).rejects.toThrow();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("refuses a response that does not match the contract", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ invalid: true });
    await expect(service.preview("fg", new File(["x"], "x.csv"), { location_slug: "a" })).rejects.toThrow();
  });
});

describe("the other endpoints", () => {
  it("uses the exact paths and validates the responses", async () => {
    vi.mocked(apiFetch)
      .mockResolvedValueOnce(PREVIEW)
      .mockResolvedValueOnce({ import_id: ID, state: "QUEUED" })
      .mockResolvedValueOnce(STATUS);
    const blob = new Blob(["SKU,QTY"]);
    vi.mocked(apiFetchBlob).mockResolvedValueOnce(blob);

    expect(await service.getPreview("rm", ID)).toEqual(PREVIEW);
    expect(await service.execute("rm", ID)).toEqual({ import_id: ID, state: "QUEUED" });
    expect(await service.getStatus("rm", ID)).toEqual(STATUS);
    expect(await service.template("rm")).toBe(blob);

    expect(vi.mocked(apiFetch).mock.calls).toEqual([
      [`/warehouse/item-stock/rm/import/preview/${ID}`],
      ["/warehouse/item-stock/rm/import/execute", { method: "POST", json: { import_id: ID } }],
      [`/warehouse/item-stock/rm/import/status/${ID}`],
    ]);
    expect(vi.mocked(apiFetchBlob).mock.calls).toEqual([["/warehouse/item-stock/rm/import/template"]]);
  });

  it("refuses a response that does not match the contract", async () => {
    vi.mocked(apiFetch).mockResolvedValue({ invalid: true });
    await expect(service.getPreview("rm", ID)).rejects.toThrow();
    await expect(service.execute("rm", ID)).rejects.toThrow();
    await expect(service.getStatus("rm", ID)).rejects.toThrow();
  });

  it("refuses an import id that is not a UUID before the execute request", async () => {
    await expect(service.execute("rm", "not-a-uuid")).rejects.toThrow();
    expect(apiFetch).not.toHaveBeenCalled();
  });
});

describe("errors", () => {
  it("lets an ApiClientError pass unchanged", async () => {
    const error = new ApiClientError(404, "Pratinjau tidak ditemukan", { code: "IMPORT_NOT_FOUND" });
    vi.mocked(apiFetch).mockRejectedValue(error);

    await expect(service.getPreview("fg", ID)).rejects.toBe(error);
    await expect(service.execute("fg", ID)).rejects.toBe(error);
    await expect(service.getStatus("fg", ID)).rejects.toBe(error);
    await expect(service.preview("fg", new File(["x"], "x.csv"), { location_slug: "a" })).rejects.toBe(error);
    vi.mocked(apiFetchBlob).mockRejectedValue(error);
    await expect(service.template("fg")).rejects.toBe(error);
  });
});
