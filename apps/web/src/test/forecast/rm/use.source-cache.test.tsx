/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { useFormInventoryFG, useActionInventoryFG } from "@/features/inventory/fg/use.fg";
import { useSupplierForm, useSupplierActions } from "@/features/suppliers/use.supplier";
import { useFragranceForm, useFragranceActions } from "@/features/suppliers/fragrance/use.fragrance";

vi.mock("@/features/inventory/fg/fg.service", () => ({ create: vi.fn().mockResolvedValue({}), update: vi.fn().mockResolvedValue({}), changeStatus: vi.fn().mockResolvedValue({}), softDelete: vi.fn().mockResolvedValue({}), restore: vi.fn().mockResolvedValue({}) }));
vi.mock("@/features/suppliers/supplier.service", () => ({ create: vi.fn().mockResolvedValue({}), update: vi.fn().mockResolvedValue({}), softDelete: vi.fn().mockResolvedValue({}), restore: vi.fn().mockResolvedValue({}) }));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({ create: vi.fn().mockResolvedValue({}), update: vi.fn().mockResolvedValue({}), softDelete: vi.fn().mockResolvedValue({}), restore: vi.fn().mockResolvedValue({}) }));
beforeEach(() => { vi.clearAllMocks(); });

function setup() {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const list = ["forecast-rm", "list", { group: "FP_LOCAL" }];
    const report = ["forecast-rm", "report", {}];
    const run = ["forecast-rm", "run", "job"];
    for (const key of [list, report, run]) client.setQueryData(key, []);
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}><Provider>{children}</Provider></QueryClientProvider>;
    return { client, list, report, run, wrapper };
}

test.each(["size", "status", "remove", "restore"] as const)("FG %s invalidates RM projections and reports without run status", async action => {
    const context = setup();
    const { result } = renderHook(() => ({ form: useFormInventoryFG(), action: useActionInventoryFG() }), { wrapper: context.wrapper });
    await act(async () => {
        if (action === "size") await result.current.form.update.mutateAsync({ slug: "fg", body: { size: 50 } });
        else if (action === "status") await result.current.action.changeStatus.mutateAsync({ slug: "fg", status: "ACTIVE" });
        else if (action === "remove") await result.current.action.remove.mutateAsync({ slug: "fg" });
        else await result.current.action.restore.mutateAsync("fg");
    });
    expect(context.client.getQueryState(context.list)?.isInvalidated).toBe(true);
    expect(context.client.getQueryState(context.report)?.isInvalidated).toBe(true);
    expect(context.client.getQueryState(context.run)?.isInvalidated).toBe(false);
});

test.each(["supplier", "fragrance"] as const)("%s source and lifecycle changes invalidate grouping", async kind => {
    const context = setup();
    const { result } = renderHook(() => ({ supplier: useSupplierForm(), supplierActions: useSupplierActions(), fragrance: useFragranceForm(), fragranceActions: useFragranceActions() }), { wrapper: context.wrapper });
    for (const action of ["update", "remove", "restore"] as const) {
        context.client.setQueryData(context.list, []);
        context.client.setQueryData(context.report, []);
        await act(async () => {
            if (action === "update") await result.current[kind].update.mutateAsync({ slug: "supplier", body: { source: "IMPORT" } });
            else await result.current[kind === "supplier" ? "supplierActions" : "fragranceActions"][action].mutateAsync("supplier");
        });
        expect(context.client.getQueryState(context.list)?.isInvalidated).toBe(true);
        expect(context.client.getQueryState(context.report)?.isInvalidated).toBe(true);
        expect(context.client.getQueryState(context.run)?.isInvalidated).toBe(false);
    }
});
