/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";

const mocks = vi.hoisted(() => ({ report: vi.fn(), csv: vi.fn(), error: vi.fn(), getRm: vi.fn(), printInHost: vi.fn() }));
vi.mock("@/features/forecast/rm/rm.service", () => ({ exportReportCsv: mocks.csv, report: mocks.report }));
vi.mock("@/features/forecast/rm/sign-off/sign-off.service", () => ({ getRm: mocks.getRm }));
vi.mock("jotai", () => ({ useSetAtom: () => mocks.error, atom: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({
    printTableReportInHost: async (load: () => Promise<unknown>, preparedBy: unknown, render: (r: unknown, p: unknown) => string) => {
        mocks.printInHost(render(await load(), preparedBy));
    },
}));
import { isPartialRmPrint, useActionRmPlanningReport } from "@/features/forecast/rm/use.planning-report";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

const view: ResponseSignOffDTO = {
    status: "VALID",
    fingerprint: "a".repeat(64),
    signer_name: "Nama A",
    signer_email: "a@x.id",
    signature_url: "https://files.example.com/a.png",
    signed_at: new Date("2026-11-23T03:15:00.000Z"),
    approvers: [{ email: "c@x.id", name: "Nama C", signature_url: null, approved_at: new Date("2026-11-22T03:00:00.000Z") }],
    ...WORKFLOW_FIELDS,
    approver_sign_off: { signer_name: "Nama C", signature_url: null, signed_at: new Date("2026-11-22T03:00:00.000Z") },
};
const reportData = { title: "Rekomendasi FFO", columns: [{ key: "name", label: "Material" }], rows: [{ name: "Oil" }], total: 1, periods: [], history_periods: [], po_periods: [], group: "FFO" };
const options = { query: { page: 1, take: 25, group: "FFO" as const, start_month: 11, start_year: 2026 }, columnIds: ["name"], selectedItemIds: [] };
const unit = { group: "FFO" as const, month: 11, year: 2026 };

function setup() {
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { qc, ...renderHook(useActionRmPlanningReport, { wrapper }) };
}

beforeEach(() => {
    mocks.report.mockResolvedValue(reportData);
    mocks.getRm.mockResolvedValue(view);
});
afterEach(() => vi.resetAllMocks());

describe("RM print reads a fresh sign-off (N8)", () => {
    it("fetches the sign-off of the unit and prints its boxes", async () => {
        const { result } = setup();

        await act(async () => { await result.current.printPdf({ ...options, signOffUnit: unit }); });

        expect(mocks.getRm.mock.calls).toEqual([[unit]]);
        const html = String(mocks.printInHost.mock.calls[0]?.[0]);
        expect(html).toContain("Nama A");
        expect(html).toContain("Nama C");
    });

    it("fetches again on a second print, even when the first result is cached", async () => {
        const { result } = setup();

        await act(async () => { await result.current.printPdf({ ...options, signOffUnit: unit }); });
        await act(async () => { await result.current.printPdf({ ...options, signOffUnit: unit }); });

        expect(mocks.getRm).toHaveBeenCalledTimes(2);
    });

    it("reads no sign-off for a print without a unit (Master RM)", async () => {
        const { result } = setup();

        await act(async () => { await result.current.printPdf(options); });

        expect(mocks.getRm).not.toHaveBeenCalled();
        expect(String(mocks.printInHost.mock.calls[0]?.[0])).not.toContain("sign-cell");
    });

    it("opens no print and shows the error when the sign-off fails", async () => {
        mocks.getRm.mockRejectedValue(new Error("Tanda tangan gagal"));
        const { result } = setup();

        await act(async () => { await result.current.printPdf({ ...options, signOffUnit: unit }); });

        expect(mocks.printInHost).not.toHaveBeenCalled();
        expect(mocks.error).toHaveBeenCalledWith({ message: "Tanda tangan gagal" });
    });

    it("F2: a SELECTED print adds the partial note", async () => {
        const { result } = setup();

        await act(async () => { await result.current.printPdf({ ...options, scope: "SELECTED", selectedItemIds: ["0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f"], signOffUnit: unit }); });

        expect(String(mocks.printInHost.mock.calls[0]?.[0])).toContain("Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.");
    });

    it("F2: an ALL print with a narrowing filter adds the note", async () => {
        const { result } = setup();

        await act(async () => { await result.current.printPdf({ ...options, query: { ...options.query, search: "oil" }, signOffUnit: unit }); });

        expect(String(mocks.printInHost.mock.calls[0]?.[0])).toContain("Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.");
    });

    it("F2: an ALL print without a filter adds no note", async () => {
        const { result } = setup();

        await act(async () => { await result.current.printPdf({ ...options, signOffUnit: unit }); });

        expect(String(mocks.printInHost.mock.calls[0]?.[0])).not.toContain("Tanda tangan berlaku");
    });
});

describe("isPartialRmPrint visibility (code review fe3)", () => {
    const base = { scope: "ALL" as const, query: { group: "FFO" as const } };

    it("VISIBLE hides the hidden RMs of the unit, so it is partial", () => {
        expect(isPartialRmPrint({ ...base, query: { ...base.query, visibility: "VISIBLE" } })).toBe(true);
    });

    it("HIDDEN shows only the hidden RMs, so it is partial", () => {
        expect(isPartialRmPrint({ ...base, query: { ...base.query, visibility: "HIDDEN" } })).toBe(true);
    });

    it("ALL without a filter is the whole unit", () => {
        expect(isPartialRmPrint({ ...base, query: { ...base.query, visibility: "ALL" } })).toBe(false);
    });

    it("an undefined visibility follows the backend default ALL (rm-forecast.read.shared.ts:403)", () => {
        expect(isPartialRmPrint(base)).toBe(false);
    });

    it("keeps the other conditions with ALL", () => {
        expect(isPartialRmPrint({ ...base, scope: "SELECTED" })).toBe(true);
        expect(isPartialRmPrint({ ...base, query: { ...base.query, visibility: "ALL", search: "oil" } })).toBe(true);
    });
});
