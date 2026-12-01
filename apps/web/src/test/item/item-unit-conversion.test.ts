import { expect, it, vi } from "vitest";
import { QueryClient, skipToken } from "@tanstack/react-query";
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
  const list = itemUnitConversionQueries.list(7);
  expect(list.queryKey).toContain(7);
  if (list.queryFn === skipToken || !list.queryFn) throw new Error("Missing list query");
  await list.queryFn({ client: new QueryClient(), pageParam: 1, queryKey: list.queryKey, signal: new AbortController().signal, direction: "forward", meta: undefined });
  expect(vi.mocked(apiFetch).mock.calls.at(-1)).toEqual(["/master/unit-conversion", { searchParams: { base_unit_id: 7, page: 1, take: 100 } }]);
});
