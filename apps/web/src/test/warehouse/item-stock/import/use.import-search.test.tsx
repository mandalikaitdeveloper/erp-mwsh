/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useItemStockImportSearch } from "@/features/warehouse/item-stock/import/use.import-search";

const FG_PATH = "/warehouse/item-stock/fg/import";
const RM_PATH = "/warehouse/item-stock/rm/import";

const router = vi.hoisted(() => ({
  navigateFg: vi.fn(),
  navigateRm: vi.fn(),
  useSearch: vi.fn(),
  useNavigate: vi.fn(),
}));

// Only the two router hooks are replaced. The hook under test builds the search patch itself.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSearch: router.useSearch,
  useNavigate: router.useNavigate,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const IMPORT_ID = "c5b5e331-dce0-43cf-94cc-2eb376fa4d90";
const NEW_IMPORT_ID = "0b1d3f7e-5a84-4c3e-9d2a-7f6c8e1b2a34";

function setup(type: "fg" | "rm", search: { import_id?: string }) {
  router.useSearch.mockReturnValue(search);
  // One navigator per route: a hook that picks the wrong route writes to the wrong spy.
  router.useNavigate.mockImplementation(({ from }: { from: string }) =>
    from === FG_PATH ? router.navigateFg : router.navigateRm);
  return renderHook(() => useItemStockImportSearch(type));
}

/** The search that the last call of the navigator of the type writes, given the search of the URL before it. */
function writtenSearch(type: "fg" | "rm", before: Record<string, unknown>): Record<string, unknown> {
  const navigator = type === "fg" ? router.navigateFg : router.navigateRm;
  const other = type === "fg" ? router.navigateRm : router.navigateFg;
  expect(other).not.toHaveBeenCalled();
  expect(navigator).toHaveBeenCalledOnce();
  const call = navigator.mock.calls[0]?.[0] as
    | { search: (prev: Record<string, unknown>) => Record<string, unknown>; replace?: boolean }
    | undefined;
  if (!call) throw new Error("the hook did not navigate");
  expect(call.replace).toBe(true);
  return call.search(before);
}

it.each([
  ["fg", "/(application)/warehouse/item-stock/fg/import"],
  ["rm", "/(application)/warehouse/item-stock/rm/import"],
] as const)("reads the import id of the %s import route", (type, routeId) => {
  const { result } = setup(type, { import_id: IMPORT_ID });

  expect(useSearch).toHaveBeenCalledWith({ from: routeId });
  expect(result.current.importId).toBe(IMPORT_ID);
});

it("gives an empty id when the URL has none", () => {
  expect(setup("fg", {}).result.current.importId).toBe("");
});

it.each([
  ["fg", FG_PATH],
  ["rm", RM_PATH],
] as const)("writes the id of the new preview to the %s route only, without a history entry", (type, path) => {
  const { result } = setup(type, { import_id: IMPORT_ID });
  result.current.setImportId(NEW_IMPORT_ID);

  expect(useNavigate).toHaveBeenCalledWith({ from: path });
  expect(writtenSearch(type, { import_id: IMPORT_ID })).toEqual({ import_id: NEW_IMPORT_ID });
});

it.each(["fg", "rm"] as const)("clears the id on the %s route when a new file starts", (type) => {
  const { result } = setup(type, { import_id: IMPORT_ID });
  result.current.setImportId(undefined);

  expect(writtenSearch(type, { import_id: IMPORT_ID }).import_id).toBeUndefined();
});
