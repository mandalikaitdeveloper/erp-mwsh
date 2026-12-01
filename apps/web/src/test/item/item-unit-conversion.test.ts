import { expect, it, vi } from "vitest";
import { skipToken } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import * as service from "@/features/item/item-unit-conversion.service";
import { itemUnitConversionQueries } from "@/features/item/item-unit-conversion.queries";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
it("requests the base filtered list and the selected detail", async () => {
  await service.list({ base_unit_id: 7 });
  await service.detail(3);
  expect(vi.mocked(apiFetch).mock.calls).toEqual([["/master/unit-conversion", { searchParams: { base_unit_id: 7 } }], ["/master/unit-conversion/3"]]);
  expect(itemUnitConversionQueries.list(null).queryFn).toBe(skipToken);
  expect(itemUnitConversionQueries.detail(null).queryFn).toBe(skipToken);
  expect(itemUnitConversionQueries.list(7).queryKey).toContain(7);
});
