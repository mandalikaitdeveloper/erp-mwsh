import { afterEach, describe, expect, it, vi } from "vitest";
import { ResponseFGRecipeImportPreviewSchema } from "@erp/shared/forecast/recipe/import/import.schema";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as importService from "@/features/forecast/recipe/import/import.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);
const importId = "00000000-0000-4000-8000-000000000001";
const preview = ResponseFGRecipeImportPreviewSchema.parse({
  import_id: importId,
  payload_hash: "a".repeat(64),
  total_fg: 0,
  total_rows: 0,
  valid_fg: 0,
  invalid_fg: 0,
  orphan_rows: 0,
  rows: [],
  groups: [],
  orphan_errors: [],
});

afterEach(() => { apiFetchMock.mockReset(); apiFetchBlobMock.mockReset(); });

describe("recipe import transport", () => {
  it("uploads preview through FormData and parses the shared response", async () => {
    apiFetchMock.mockResolvedValueOnce(preview as never);
    const file = new File(["csv"], "recipes.csv", { type: "text/csv" });
    await importService.preview(file);
    const [path, options] = apiFetchMock.mock.calls[0] ?? [];
    expect(path).toBe("/forecast/recipe/import/preview");
    expect(options?.method).toBe("POST");
    expect(options?.formData).toBeInstanceOf(FormData);
    expect((options?.formData as FormData).get("file")).toBe(file);
  });

  it("uses UUID lifecycle paths and explicit mode in execute", async () => {
    apiFetchMock.mockResolvedValueOnce(preview as never);
    await importService.getPreview(importId);
    expect(apiFetchMock).toHaveBeenLastCalledWith(`/forecast/recipe/import/preview/${importId}`);
    apiFetchMock.mockResolvedValueOnce({ import_id: importId, state: "queued" } as never);
    await importService.execute({ import_id: importId, mode: "append" });
    expect(apiFetchMock).toHaveBeenLastCalledWith("/forecast/recipe/import/execute", {
      method: "POST", json: { import_id: importId, mode: "append" },
    });
    apiFetchMock.mockResolvedValueOnce({ import_id: importId, state: "queued", progress: 0, attempts_made: 0, failed_reason: null, result: {
      import_id: importId, total_fg: 0, total_rows: 0, created: 0, replaced: 0, appended: 0, skipped_fg: 0,
      rows_applied: 0, rows_skipped: 0, groups: [], orphan_errors: [],
    } } as never);
    await importService.getStatus(importId);
    expect(apiFetchMock).toHaveBeenLastCalledWith(`/forecast/recipe/import/status/${importId}`);
  });

  it("bubbles transport errors and only calls recipe import endpoints", async () => {
    const error = new Error("offline");
    apiFetchMock.mockRejectedValueOnce(error);
    await expect(importService.getPreview(importId)).rejects.toBe(error);
    expect(apiFetchMock.mock.calls.every(([path]) => String(path).startsWith("/forecast/recipe/import"))).toBe(true);
    expect(apiFetchBlobMock).not.toHaveBeenCalled();
  });
});
