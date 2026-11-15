import { describe, test, expect, vi, beforeEach } from "vitest";
import * as builderService from "@/features/inventory/fg/builder/builder.service";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

const fg = {
  sku: "FG_PX_100", name: "Parfum X 100ml", size: 100,
  gender: "UNISEX" as const, status: "ACTIVE" as const, unit: "PCS",
};

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
  vi.mocked(apiFetch).mockResolvedValue({
    fg: {}, recipe_item_count: 0,
    created_rm_slugs: [], created_supplier_slugs: [],
  });
});

describe("builderService.create", () => {
  test("POSTs to /inventory/fg/builder", async () => {
    await builderService.create({ fg });

    expect(apiFetch).toHaveBeenCalledWith(
      "/inventory/fg/builder",
      expect.objectContaining({ method: "POST" }),
    );
  });

  test("sends the FG sku and no pair field", async () => {
    await builderService.create({ fg });

    const [, options] = vi.mocked(apiFetch).mock.calls[0];
    expect(options?.json).toEqual({ fg });
  });

  test("strips the form-only has_recipe field from the payload", async () => {
    await builderService.create({ fg, has_recipe: true } as never);

    const [, options] = vi.mocked(apiFetch).mock.calls[0];
    expect(JSON.stringify(options)).not.toContain("has_recipe");
  });

  test("returns the parsed response body", async () => {
    const res = await builderService.create({ fg });
    expect(res.recipe_item_count).toBe(0);
  });
});
