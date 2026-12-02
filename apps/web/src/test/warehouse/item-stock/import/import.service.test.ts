import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));
import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/import/import.service";

describe("item stock import service", () => {
  it("posts the file and location to preview", async () => {
    const file = new File(["SKU,QTY"], "stock.csv");
    const preview = { import_id: "c5b5e331-dce0-43cf-94cc-2eb376fa4d90", location: { slug: "a", name: "A" }, counts: { valid: 0, skipped: 0, error: 0 }, rows: [] };
    vi.mocked(apiFetch).mockResolvedValueOnce(preview);
    expect(await service.preview("fg", file, { location_slug: "a" })).toEqual(preview);
    const [path, options] = vi.mocked(apiFetch).mock.calls[0]!;
    expect(path).toBe("/warehouse/item-stock/fg/import/preview");
    expect(options?.method).toBe("POST");
    expect(Object.fromEntries(options!.formData!.entries())).toEqual({ file, location_slug: "a" });
  });

  it("uses the exact remaining endpoints and validates responses", async () => {
    vi.mocked(apiFetch).mockReset();
    const id = "c5b5e331-dce0-43cf-94cc-2eb376fa4d90";
    const preview = { import_id: id, location: { slug: "a", name: "A" }, counts: { valid: 0, skipped: 0, error: 0 }, rows: [] };
    const status = { import_id: id, state: "DONE", total: 0, processed: 0, posted: 0, skipped: 0, failed: 0, failed_reason: null, rows: [] };
    vi.mocked(apiFetch).mockResolvedValueOnce(preview).mockResolvedValueOnce({ import_id: id, state: "QUEUED" }).mockResolvedValueOnce(status);
    const blob = new Blob(["SKU,QTY"]);
    vi.mocked(apiFetchBlob).mockResolvedValueOnce(blob);
    expect(await service.getPreview("rm", id)).toEqual(preview);
    expect(await service.execute("rm", id)).toEqual({ import_id: id, state: "QUEUED" });
    expect(await service.getStatus("rm", id)).toEqual(status);
    expect(await service.template("rm")).toBe(blob);
    expect(vi.mocked(apiFetch).mock.calls).toEqual([
      [`/warehouse/item-stock/rm/import/preview/${id}`],
      ["/warehouse/item-stock/rm/import/execute", { method: "POST", json: { import_id: id } }],
      [`/warehouse/item-stock/rm/import/status/${id}`],
    ]);
    expect(vi.mocked(apiFetchBlob).mock.calls).toEqual([["/warehouse/item-stock/rm/import/template"]]);
    vi.mocked(apiFetch).mockResolvedValue({ invalid: true });
    await expect(service.getPreview("rm", id)).rejects.toThrow();
    await expect(service.execute("rm", id)).rejects.toThrow();
    await expect(service.getStatus("rm", id)).rejects.toThrow();
  });
});
