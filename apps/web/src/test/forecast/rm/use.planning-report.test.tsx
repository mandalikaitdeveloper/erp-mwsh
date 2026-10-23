/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
const mocks = vi.hoisted(() => ({ report: vi.fn(), csv: vi.fn(), error: vi.fn() }));
vi.mock("@/features/forecast/rm/rm.service", () => ({ exportReportCsv: mocks.csv, report: mocks.report }));
vi.mock("jotai", () => ({ useSetAtom: () => mocks.error, atom: vi.fn() }));
import { buildRmPlanningTableReportRequest, useActionRmPlanningReport } from "@/features/forecast/rm/use.planning-report";
const options = { query: { page: 2, take: 25, start_month: 12, start_year: 2026 }, columnIds: ["rm_name"], selectedSlugs: [] };
function wrapper({ children }: { children: ReactNode }) { return <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>{children}</QueryClientProvider>; }
describe("RM report request", () => {
 it("carries the Status WO filter for ALL and SELECTED reports", () => {
  for (const scope of ["ALL", "SELECTED"] as const) {
   const request = buildRmPlanningTableReportRequest({ ...options, scope, selectedSlugs: ["a"], query: { ...options.query, group: "FFO", work_order_review: "CORRECTION" } });
   expect(request.query).toMatchObject({ group: "FFO", work_order_review: "CORRECTION" });
  }
  expect(buildRmPlanningTableReportRequest(options).query?.work_order_review).toBeUndefined();
 });
});
describe("RM report actions", () => {
 beforeEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });
 it("opens synchronously and fetches all filtered rows", async () => {
  const popup = { document: { write: vi.fn(), close: vi.fn() }, close: vi.fn(), focus: vi.fn(), closed: false };
  const open = vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  mocks.report.mockResolvedValue({ title: "RM", columns: [{ key: "rm_name", label: "Material" }], rows: [{ rm_name: "Outside page" }], total: 1, periods: [], history_periods: [], po_periods: [] });
  const { result } = renderHook(useActionRmPlanningReport, { wrapper });
  let promise: Promise<void> = Promise.resolve();
  act(() => { promise = result.current.printPdf(options); expect(open).toHaveBeenCalledOnce(); });
  await act(async () => { await promise; });
  expect(mocks.report.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ scope: "ALL", query: expect.objectContaining({ start_month: 12, start_year: 2026, export_mode: "table" }), columns: ["rm_name"] }));
  expect(popup.document.write).toHaveBeenCalledWith(expect.stringContaining("Outside page"));
 });
 it("handles blocked popup and closes popup on rejection", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  const { result } = renderHook(useActionRmPlanningReport, { wrapper });
  await act(async () => { await result.current.printPdf(options); });
  expect(mocks.error).toHaveBeenCalledWith({ message: expect.stringContaining("pop-up") });
  expect(mocks.report).not.toHaveBeenCalled();
  const popup = { close: vi.fn(), document: { write: vi.fn(), close: vi.fn() } };
  open.mockReturnValue(popup as unknown as Window); mocks.report.mockRejectedValue(new Error("request failed"));
  await act(async () => { await result.current.printPdf(options); });
  expect(popup.close).toHaveBeenCalledOnce(); expect(mocks.error).toHaveBeenCalledWith({ message: "request failed" });
 });
 it("downloads server blob and revokes its URL", async () => {
  mocks.csv.mockResolvedValue(new Blob(["csv"]));
  const revoke = vi.fn(); vi.stubGlobal("URL", { createObjectURL: vi.fn().mockReturnValue("blob:csv"), revokeObjectURL: revoke });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const { result } = renderHook(useActionRmPlanningReport, { wrapper });
  await act(async () => { await result.current.exportCsv({ ...options, scope: "SELECTED", selectedSlugs: ["rm-a"] }); });
  expect(mocks.csv.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ scope: "SELECTED", selected_ids: ["rm-a"] })); expect(revoke).toHaveBeenCalledWith("blob:csv"); vi.unstubAllGlobals();
 });
});
