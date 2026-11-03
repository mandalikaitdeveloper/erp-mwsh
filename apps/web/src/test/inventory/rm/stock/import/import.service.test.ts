import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));

import { apiFetchBlob } from "@/lib/api";
import * as importService from "@/features/inventory/rm/stock/import/import.service";

const apiFetchBlobMock = apiFetchBlob as unknown as Mock;

afterEach(() => {
  apiFetchBlobMock.mockReset();
});

describe("RM stock import service downloadTemplate", () => {
  it("GETs the template as text/csv and returns the blob", async () => {
    const blob = new Blob(["a"], { type: "text/csv" });
    apiFetchBlobMock.mockResolvedValueOnce(blob);
    await expect(importService.downloadTemplate()).resolves.toBe(blob);
    expect(apiFetchBlobMock.mock.calls).toEqual([
      ["/inventory/rm/stock/import/template", { headers: { Accept: "text/csv" } }],
    ]);
  });
});
