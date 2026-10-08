// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useActionIssuanceReport as useFG, buildIssuanceReportRequest as fgRequest } from "@/features/inventory/issuance/fg/use.issuance";
import { useActionIssuanceReport as useRM, buildIssuanceReportRequest as rmRequest } from "@/features/inventory/issuance/rm/use.issuance";
import * as fgService from "@/features/inventory/issuance/fg/issuance.service";
import * as rmService from "@/features/inventory/issuance/rm/issuance.service";
vi.mock("@/lib/utils/table-report", () => ({ downloadTableReportCsv: vi.fn(), printTableReport: vi.fn() }));
afterEach(() => vi.restoreAllMocks());
for (const [name, build, service] of [["FG", fgRequest, fgService], ["RM", rmRequest, rmService]] as const) {
    describe(`${name} canonical issuance CSV`, () => {
        for (const scope of ["ALL", "SELECTED"] as const) {
            it(`${scope} sends query and selection without display column subset`, async () => {
                const spy = vi.spyOn(service, "exportReportCsv").mockResolvedValue(new Blob(["csv"]));
                const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
                const wrapper = ({ children }: { children: ReactNode }) => <Provider><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
                const body = build({ page: 2, take: 25, start_year: 2026, start_month: 10, end_year: 2026, end_month: 10, channel_code: "ONLINE" }, scope, ["a", "b"], ["total_qty"]);
                if (name === "FG") {
                    const { result } = renderHook(useFG, { wrapper });
                    await act(async () => { await result.current.exportCsv(fgRequest({ start_year: 2026, start_month: 10, end_year: 2026, end_month: 10, channel_code: "ONLINE" }, scope, ["a", "b"], ["total_qty"])); });
                } else {
                    const { result } = renderHook(useRM, { wrapper });
                    await act(async () => { await result.current.exportCsv(rmRequest({ start_year: 2026, start_month: 10, end_year: 2026, end_month: 10, channel_code: "ONLINE" }, scope, ["a", "b"], ["total_qty"])); });
                }
                expect(spy).toHaveBeenCalledOnce();
                expect(spy.mock.calls[0][0]).not.toHaveProperty("columns");
                expect(spy.mock.calls[0][0]).toMatchObject({ scope, query: { start_year: 2026, start_month: 10, end_year: 2026, end_month: 10, channel_code: "ONLINE" }, ...(scope === "SELECTED" ? { selected_ids: ["a", "b"] } : {}) });
                expect(body.columns).toEqual(["total_qty"]);
            });
        }
    });
}
