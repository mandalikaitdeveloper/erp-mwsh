/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
const mocks = vi.hoisted(() => ({ report: vi.fn(), csv: vi.fn(), error: vi.fn() }));
vi.mock("@/features/forecast/rm/rm.service", () => ({ exportReportCsv: mocks.csv, report: mocks.report }));
vi.mock("jotai", () => ({ useSetAtom: () => mocks.error, atom: vi.fn() }));
import { buildRmPlanningTableReportRequest, useActionRmPlanningReport } from "@/features/forecast/rm/use.planning-report";
import { FakeBroadcastChannel } from "../components/broadcast-channel.fixtures";
const JOB = "0b7c5e1a-3f4d-4c2b-9a8e-1d2f3a4b5c6d";
const reportData = { title: "RM", columns: [{ key: "name", label: "Material" }], rows: [{ name: "Outside page" }], total: 1, periods: [], history_periods: [], po_periods: [] };
function hostTab() {
 const channel = new FakeBroadcastChannel(`erp-print:${JOB}`);
 const received: unknown[] = [];
 // Like the real host: confirm a report with received.
 channel.onmessage = (event) => {
  received.push(event.data);
  if (typeof event.data === "object" && event.data !== null && "type" in event.data && event.data.type === "report") channel.postMessage({ type: "received" });
 };
 return { channel, received, ready: () => channel.postMessage({ type: "ready" }) };
}
const ITEM_A = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";
const options = { query: { page: 2, take: 25, start_month: 12, start_year: 2026 }, columnIds: ["name"], selectedItemIds: [] };
function wrapper({ children }: { children: ReactNode }) { return <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>{children}</QueryClientProvider>; }
describe("RM report request", () => {
 it("carries the Status WO filter for ALL and SELECTED reports", () => {
  for (const scope of ["ALL", "SELECTED"] as const) {
   const request = buildRmPlanningTableReportRequest({ ...options, scope, selectedItemIds: [ITEM_A], query: { ...options.query, group: "FFO", work_order_review: "CORRECTION" } });
   expect(request.query).toMatchObject({ group: "FFO", work_order_review: "CORRECTION" });
  }
  expect(buildRmPlanningTableReportRequest(options).query?.work_order_review).toBeUndefined();
 });
 // ARC report Priority item (R3-R1-F10): a report holds every row that passes the screen filter, Priority included (DS-B02).
 it("carries the Priority filter for ALL and SELECTED reports", () => {
  for (const scope of ["ALL", "SELECTED"] as const) for (const priority of ["PRIORITY", "NON_PRIORITY"] as const) {
   const request = buildRmPlanningTableReportRequest({ ...options, scope, selectedItemIds: [ITEM_A], query: { ...options.query, group: "FFO", priority } });
   expect(request.query).toMatchObject({ group: "FFO", priority });
  }
 });
 it("sends the Priority column in a group report only, like the Workorder column", () => {
  const columnIds = ["name", "workorder", "work_order_priority"];
  expect(buildRmPlanningTableReportRequest({ ...options, columnIds, query: { ...options.query, group: "FFO" } }).columns).toEqual(["name", "workorder", "work_order_priority"]);
  expect(buildRmPlanningTableReportRequest({ ...options, columnIds }).columns).toEqual(["name"]);
 });
 it("sends no `priority` key without a Priority filter", () => {
  const request = buildRmPlanningTableReportRequest({ ...options, query: { ...options.query, group: "FFO", priority: undefined } });
  expect("priority" in (request.query ?? {})).toBe(false);
 });
});
describe("RM report actions", () => {
 beforeEach(() => {
  vi.restoreAllMocks(); vi.clearAllMocks(); FakeBroadcastChannel.reset();
  vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel); vi.spyOn(crypto, "randomUUID").mockReturnValue(JOB);
 });
 afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
 it("opens the print host in the click task and prints all filtered rows there", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  mocks.report.mockResolvedValue(reportData);
  const { result } = renderHook(useActionRmPlanningReport, { wrapper });
  let promise: Promise<void> = Promise.resolve();
  act(() => { promise = result.current.printPdf(options); expect(open.mock.calls).toEqual([[`/print-host.html#${JOB}`, "_blank", "noopener"]]); });
  const host = hostTab(); host.ready();
  await act(async () => { await promise; await Promise.resolve(); });
  expect(mocks.report.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ scope: "ALL", query: expect.objectContaining({ start_month: 12, start_year: 2026, export_mode: "table" }), columns: ["name"] }));
  expect(host.received).toEqual([{ type: "ack" }, { type: "report", html: expect.stringContaining("Outside page") }]);
 });
 it("reports a blocked popup while the ERP tab stays visible", async () => {
  vi.useFakeTimers();
  vi.spyOn(window, "open").mockReturnValue(null);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  mocks.report.mockResolvedValue(reportData);
  const { result } = renderHook(useActionRmPlanningReport, { wrapper });
  let promise: Promise<void> = Promise.resolve();
  act(() => { promise = result.current.printPdf(options); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1_500); await promise; });
  expect(mocks.error).toHaveBeenCalledWith({ message: "Pop-up diblokir browser. Izinkan pop-up untuk situs ini, lalu klik tombol cetak lagi." });
  expect(result.current.isPending).toBe(false);
 });
 it("sends fail to the host and shows the request error", async () => {
  vi.spyOn(window, "open").mockReturnValue(null);
  mocks.report.mockRejectedValue(new Error("request failed"));
  const { result } = renderHook(useActionRmPlanningReport, { wrapper });
  let promise: Promise<void> = Promise.resolve();
  act(() => { promise = result.current.printPdf(options); });
  const host = hostTab(); host.ready();
  await act(async () => { await promise; await Promise.resolve(); });
  expect(host.received).toEqual([{ type: "ack" }, { type: "fail" }]);
  expect(mocks.error).toHaveBeenCalledWith({ message: "request failed" });
 });
 it("drops a second click while a print runs and opens a new host after the host expired", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  mocks.report.mockReturnValue(new Promise(() => undefined));
  const { result } = renderHook(useActionRmPlanningReport, { wrapper });
  let first: Promise<void> = Promise.resolve();
  act(() => { first = result.current.printPdf(options); void result.current.printPdf(options); });
  expect(open).toHaveBeenCalledOnce();
  const host = hostTab(); host.ready();
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  host.channel.postMessage({ type: "expired" });
  await act(async () => { await first; });
  expect(mocks.error).toHaveBeenCalledWith({ message: "Waktu menyiapkan laporan habis. Persempit filter atau coba lagi." });
  expect(result.current.isPending).toBe(false);
  act(() => { void result.current.printPdf(options); });
  expect(open).toHaveBeenCalledTimes(2);
 });
 it("downloads server blob and revokes its URL", async () => {
  mocks.csv.mockResolvedValue(new Blob(["csv"]));
  const revoke = vi.fn(); vi.stubGlobal("URL", { createObjectURL: vi.fn().mockReturnValue("blob:csv"), revokeObjectURL: revoke });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const { result } = renderHook(useActionRmPlanningReport, { wrapper });
  await act(async () => { await result.current.exportCsv({ ...options, scope: "SELECTED", selectedItemIds: [ITEM_A] }); });
  expect(mocks.csv.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ scope: "SELECTED", selected_ids: [ITEM_A] })); expect(revoke).toHaveBeenCalledWith("blob:csv"); vi.unstubAllGlobals();
 });

 // rm-category-filter AC5: CSV and print with scope ALL carry the same string as the URL.
 it("carries category_slugs in the report body for ALL and SELECTED", () => {
  for (const scope of ["ALL", "SELECTED"] as const) {
   const request = buildRmPlanningTableReportRequest({ ...options, scope, selectedItemIds: [ITEM_A], query: { ...options.query, category_slugs: "botol,kemasan" } });
   expect(request.query?.category_slugs).toBe("botol,kemasan");
  }
  expect(buildRmPlanningTableReportRequest(options).query?.category_slugs).toBeUndefined();
 });
});
