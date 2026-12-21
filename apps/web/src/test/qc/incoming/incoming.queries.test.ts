import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/qc/incoming/incoming.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ slug: "inc-1" })),
}));
vi.mock("@/features/qc/incoming/incoming-decision.service", () => ({
    samplingPlans: vi.fn(async () => ({ standard: { slug: "kritis" }, lots: [] })),
}));

import * as incomingDecisionService from "@/features/qc/incoming/incoming-decision.service";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { incomingQueries, qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { ApiClientError } from "@/lib/api";
import { ResponseQCIncomingSamplingPlansSchema, ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { wireIncoming } from "../qc.fixtures";

afterEach(() => {
    vi.clearAllMocks();
});

describe("qcIncomingKeys", () => {
    it("roots every key at qc.incoming and separates list from detail", () => {
        expect(qcIncomingKeys.all).toEqual(["qc.incoming"]);
        expect(qcIncomingKeys.lists()).toEqual(["qc.incoming", "list"]);
        expect(qcIncomingKeys.list({ status: "QUANTITY_CHECK", page: 2 })).toEqual(["qc.incoming", "list", { status: "QUANTITY_CHECK", page: 2 }]);
        expect(qcIncomingKeys.detail("inc-1")).toEqual(["qc.incoming", "detail", "inc-1"]);
    });
});

it("T40.1 appends scope to the slug prefix", () => {
    expect(incomingQueries.detail("inc-1", "A", () => "A").queryKey).toEqual([...qcIncomingKeys.detail("inc-1"), "A"]);
});

it("T40.1 keeps two entries for the same slug", () => {
    const client = new QueryClient();
    const row = ResponseQCIncomingSchema.parse(wireIncoming);
    const rows = [row, { ...row, version: row.version + 1 }];
    const keys = ["A", "B"].map((scope) => incomingQueries.detail(row.slug, scope, () => scope).queryKey);
    keys.forEach((key, index) => client.setQueryData(key, rows[index]));
    expect(keys.map((key) => client.getQueryData(key))).toEqual(rows);
});

it("T40.1 invalidates both scopes with one slug prefix", async () => {
    const client = new QueryClient();
    const keys = ["A", "B"].map((scope) => incomingQueries.detail("inc-1", scope, () => scope).queryKey);
    keys.forEach((key) => client.setQueryData(key, ResponseQCIncomingSchema.parse(wireIncoming)));
    await client.invalidateQueries({ queryKey: qcIncomingKeys.detail("inc-1") });
    expect(client.getQueryCache().findAll({ queryKey: qcIncomingKeys.detail("inc-1"), stale: true })).toHaveLength(2);
});

it("T40.6 refuses a mismatched scope before dispatch", async () => {
    const client = new QueryClient();
    const read = client.query(incomingQueries.detail("inc-1", "A", () => "B"));
    await expect(read).rejects.toBeInstanceOf(ApiClientError);
    await expect(read).rejects.toMatchObject({ status: 401 });
    expect(incomingService.detail).not.toHaveBeenCalled();
});

it("T40.6 refuses a late answer before it enters the cache", async () => {
    const client = new QueryClient();
    let scope = "A";
    const row = ResponseQCIncomingSchema.parse(wireIncoming);
    let finish!: (value: typeof row) => void;
    vi.mocked(incomingService.detail).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const read = client.query(incomingQueries.detail("inc-1", scope, () => scope));
    expect(incomingService.detail).toHaveBeenCalledTimes(1);
    scope = "B";
    finish(row);
    await expect(read).rejects.toBeInstanceOf(ApiClientError);
    await expect(read).rejects.toMatchObject({ status: 401 });
    expect(client.getQueriesData({}).every(([, data]) => data === undefined)).toBe(true);
});

describe("incomingQueries", () => {
    it("list fetches through the service with the same query and caches it under the list key", async () => {
        const client = new QueryClient();
        const query = { po_slug: "po-1", take: 50 };

        await client.fetchQuery(incomingQueries.list(query));

        expect(incomingService.list).toHaveBeenCalledWith(query);
        expect(client.getQueryData(["qc.incoming", "list", query])).toEqual({ items: [], total: 0, page: 1, take: 25, query: {} });
    });

    it("detail fetches through the service with the slug and caches it under the detail key", async () => {
        const client = new QueryClient();

        await client.query(incomingQueries.detail("inc-1", "A", () => "A"));

        expect(vi.mocked(incomingService.detail).mock.calls).toEqual([["inc-1", expect.any(Function)]]);
        expect(client.getQueryData(["qc.incoming", "detail", "inc-1", "A"])).toEqual({ slug: "inc-1" });
    });
});

describe("T16 sampling plans of a chosen version (AC14, BR14)", () => {
    it("keys the plans per scope and version under the scoped detail, so a decision or a default move marks them stale", async () => {
        const client = new QueryClient();
        const options = incomingQueries.samplingPlans("inc-1", "kritis", "A", () => "A");
        expect(options.queryKey).toEqual([...qcIncomingKeys.detail("inc-1"), "A", "sampling-plans", "VISUAL", "kritis"]);
        expect(options.queryKey).not.toEqual(incomingQueries.samplingPlans("inc-1", "umum", "A", () => "A").queryKey);

        await client.query(options);
        await client.invalidateQueries({ queryKey: qcIncomingKeys.details(), refetchType: "none" });

        expect(vi.mocked(incomingDecisionService.samplingPlans).mock.calls).toEqual([["inc-1", "kritis", expect.any(Function)]]);
        expect(client.getQueryState(options.queryKey)?.isInvalidated).toBe(true);
    });

    it("refuses a mismatched scope before dispatch and a late answer before it enters the cache", async () => {
        const client = new QueryClient();
        await expect(client.query(incomingQueries.samplingPlans("inc-1", "kritis", "A", () => "B"))).rejects.toMatchObject({ status: 401 });
        expect(incomingDecisionService.samplingPlans).not.toHaveBeenCalled();

        let scope = "A";
        const plans = ResponseQCIncomingSamplingPlansSchema.parse({ standard: { slug: "kritis", version_number: 2, name: "Kritis", is_default: false }, lots: [] });
        let finish!: (value: typeof plans) => void;
        vi.mocked(incomingDecisionService.samplingPlans).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
        const read = client.query(incomingQueries.samplingPlans("inc-1", "kritis", scope, () => scope));
        scope = "B";
        finish(plans);
        await expect(read).rejects.toMatchObject({ status: 401 });
        expect(client.getQueryData([...qcIncomingKeys.detail("inc-1"), "A", "sampling-plans", "VISUAL", "kritis"])).toBeUndefined();
    });

    it("special-test BR5 keys the purpose, so VISUAL and SPECIAL of one version are two entries, and SPECIAL sends its purpose", async () => {
        const client = new QueryClient();
        const read = (standard: { is_default: boolean; is_special_default: boolean }) => ResponseQCIncomingSamplingPlansSchema.parse({
            standard: { slug: "kritis", version_number: 2, name: "Kritis", ...standard }, lots: [],
        });
        const visual = read({ is_default: true, is_special_default: false });
        const special = read({ is_default: false, is_special_default: true });
        vi.mocked(incomingDecisionService.samplingPlans).mockResolvedValueOnce(visual).mockResolvedValueOnce(special);
        const visualOptions = incomingQueries.samplingPlans("inc-1", "kritis", "A", () => "A");
        const specialOptions = incomingQueries.samplingPlans("inc-1", "kritis", "A", () => "A", "SPECIAL");

        expect(specialOptions.queryKey).toEqual([...qcIncomingKeys.detail("inc-1"), "A", "sampling-plans", "SPECIAL", "kritis"]);
        await client.query(visualOptions);
        await client.query(specialOptions);

        expect(vi.mocked(incomingDecisionService.samplingPlans).mock.calls).toEqual([
            ["inc-1", "kritis", expect.any(Function)],
            ["inc-1", "kritis", expect.any(Function), "SPECIAL"],
        ]);
        expect(client.getQueryData(visualOptions.queryKey)).toEqual(visual);
        expect(client.getQueryData(specialOptions.queryKey)).toEqual(special);
        await client.invalidateQueries({ queryKey: qcIncomingKeys.details(), refetchType: "none" });
        expect(client.getQueryState(specialOptions.queryKey)?.isInvalidated).toBe(true);
    });
});
