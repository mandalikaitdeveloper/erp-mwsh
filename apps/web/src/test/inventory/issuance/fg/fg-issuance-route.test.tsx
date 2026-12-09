// @vitest-environment jsdom
import { createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryFGIssuanceSchema } from "@erp/shared/inventory/issuance/fg/issuance.schema";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

vi.mock("@/features/inventory/issuance/fg/issuance.service", () => ({ list: vi.fn(), rekap: vi.fn() }));

import { issuanceQueries } from "@/features/inventory/issuance/fg/issuance.queries";
import { Route } from "@/app/(application)/inventory/issuance/fg";

afterEach(() => {
  vi.clearAllMocks();
});

describe("FG issuance list route (FD04, FD05)", () => {
  it("parses the search with the shared query schema", () => {
    const validate = Route.options.validateSearch;
    if (typeof validate !== "function") throw new Error("Expected validateSearch");

    const parsed = validate({ page: "2", take: "25", start_year: "2026", sortBy: "fg_name", sortOrder: "asc" });

    expect(parsed).toEqual(QueryFGIssuanceSchema.parse({ page: "2", take: "25", start_year: "2026", sortBy: "fg_name", sortOrder: "asc" }));
    expect(parsed).toMatchObject({ page: 2, take: 25, start_year: 2026 });
  });

  it("applies the schema defaults and falls back for a bad value (BR33)", () => {
    const validate = Route.options.validateSearch;
    if (typeof validate !== "function") throw new Error("Expected validateSearch");

    expect(validate({})).toMatchObject({ page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" });
    expect(validate({ sortBy: "unknown" })).toMatchObject({ page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" });
    expect(validate({ take: "9999" })).toMatchObject({ page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" });
  });

  it("passes the search to the loader and starts the list without waiting", async () => {
    const search = { page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" } as const;
    const deps = Route.options.loaderDeps;
    const loader = Route.options.loader;
    if (typeof deps !== "function" || typeof loader !== "function") throw new Error("Expected loaderDeps and loader");
    expect(deps({ search } as never)).toEqual({ search });

    const queryClient = recordingQueryClient();
    const context = { store: createStore(), queryClient };
    const outcome = await loaderOutcome(() => loader({ context, deps: { search } } as never));

    expect(outcome).toBe("resolved");
    expect(queryClient.queries.map((query) => query.queryKey)).toEqual([issuanceQueries.list(search).queryKey]);
    expect(queryClient.queries.map((query) => query.staleTime)).toEqual(["static"]);
    expect(loader({ context, deps: { search } } as never)).toBeUndefined();
  });

  it("has an error component for a bad search", () => {
    expect(Route.options.errorComponent).toBeTypeOf("function");
  });
});
