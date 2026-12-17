import { describe, expect, test } from "bun:test";
import { GateRefusal } from "../../../../scripts/item-gate/allow-list.js";
import { GateApiError, createGateApiClient } from "../../../../scripts/item-gate/api-client.js";
import { exportResults, type FetchLike } from "../../../../scripts/item-gate/export-results.js";

type Call = { method: string; path: string; auth: string | null; body: unknown };

const TOKEN = "super-secret-token-value";
const ok = (data: unknown, status = 200): Response => new Response(JSON.stringify({ status: "success", data }), { status });

const fgRow = (key: "sku" | "fg_code", sku: string) => ({
    [key]: sku,
    monthly_data: [
        { month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11 },
        { month: 2, year: 2027, base_forecast: 20, gross_forecast: null, final_forecast: null },
    ],
});
const rmRow = (key: "sku" | "rm_code", sku: string) => ({
    [key]: sku,
    total_need: 99,
    recommendation_quantity: 7,
    planning: {
        total_need: 50,
        recommendation_quantity: 5,
        monthly: [{ month: 1, year: 2027, effective_need: 3 }, { month: 2, year: 2027, effective_need: 4 }],
    },
});

/** A fake API: records every call, serves two pages per list, and completes a run on its second poll. */
function fakeApi(options: { fgKey?: "sku" | "fg_code"; rmKey?: "sku" | "rm_code"; failRun?: "fg" | "rm" } = {}) {
    const calls: Call[] = [];
    const polls: Record<string, number> = {};
    const fgKey = options.fgKey ?? "sku";
    const rmKey = options.rmKey ?? "sku";
    const fetchFake: FetchLike = async (input, init) => {
        const url = new URL(String(input));
        const method = init?.method ?? "GET";
        const headers = new Headers(init?.headers);
        const body = init?.body ? JSON.parse(String(init.body)) : null;
        calls.push({ method, path: `${url.pathname}${url.search}`, auth: headers.get("authorization"), body });
        const path = url.pathname.replace(/^\/api\/app/, "");
        if (method === "POST" && path === "/forecast/run") return ok({ jobId: "fg-job", state: "queued" }, 202);
        if (method === "POST" && path === "/forecast/rm/run") return ok({ jobId: "rm-job", state: "queued" }, 202);
        const status = path.match(/^\/forecast\/(rm\/)?run\/(.+)$/);
        if (method === "GET" && status) {
            const jobId = status[2]!;
            polls[jobId] = (polls[jobId] ?? 0) + 1;
            if (options.failRun && jobId === `${options.failRun}-job`) return ok({ jobId, state: "failed", progress: {}, error: "boom" });
            return ok(polls[jobId]! < 2 ? { jobId, state: "active", progress: {} } : { jobId, state: "completed", progress: {}, result: {} });
        }
        if (method === "GET" && (path === "/forecast" || path === "/forecast/rm")) {
            const page = Number(url.searchParams.get("page"));
            const isRm = path === "/forecast/rm";
            const rows = page === 1
                ? [isRm ? rmRow(rmKey, "AAA") : fgRow(fgKey, "AAA")]
                : page === 2 ? [isRm ? rmRow(rmKey, "BBB") : fgRow(fgKey, "BBB")] : [];
            return ok({ items: rows, total: 2, page, take: Number(url.searchParams.get("take")) });
        }
        return new Response("not found", { status: 404 });
    };
    return { fetchFake, calls, polls };
}

const RUN = { startMonth: 1, startYear: 2027, horizon: 2, take: 1 };
const client = (fetchFake: FetchLike) => createGateApiClient({ baseUrl: "http://localhost:3101", token: TOKEN, fetch: fetchFake });
const noSleep = async () => {};

describe("exportResults (N5, fake fetch)", () => {
    test("starts both runs, polls them, and reads every page of both lists", async () => {
        const { fetchFake, calls } = fakeApi();

        const result = await exportResults(client(fetchFake), { ...RUN, sleep: noSleep });

        const posts = calls.filter((call) => call.method === "POST");
        expect(posts.map((call) => call.path)).toEqual(["/api/app/forecast/run", "/api/app/forecast/rm/run"]);
        expect(posts[0]!.body).toEqual({ start_month: 1, start_year: 2027, horizon: 2 });
        // Both runs finish before the first list read.
        const firstRead = calls.findIndex((call) => call.method === "GET" && /^\/api\/app\/forecast(\/rm)?\?/.test(call.path));
        const lastPoll = calls.map((call) => call.path).lastIndexOf("/api/app/forecast/rm/run/rm-job");
        expect(lastPoll).toBeLessThan(firstRead);
        expect(result.fg.map((row) => row.sku)).toEqual(["AAA", "BBB"]);
        expect(result.rm.map((row) => row.sku)).toEqual(["AAA", "BBB"]);
    });

    test("every call carries the bearer token", async () => {
        const { fetchFake, calls } = fakeApi();
        await exportResults(client(fetchFake), { ...RUN, sleep: noSleep });
        expect(calls.length).toBeGreaterThan(0);
        for (const call of calls) expect(call.auth).toBe(`Bearer ${TOKEN}`);
    });

    test("reads FG Forecast per SKU and month", async () => {
        const { fetchFake } = fakeApi();
        const result = await exportResults(client(fetchFake), { ...RUN, sleep: noSleep });
        expect(result.fg[0]).toEqual({
            sku: "AAA",
            monthly: [
                { month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11 },
                { month: 2, year: 2027, base_forecast: 20, gross_forecast: null, final_forecast: null },
            ],
        });
    });

    test("reads BOM need and RM Recommendation from planning", async () => {
        const { fetchFake } = fakeApi();
        const result = await exportResults(client(fetchFake), { ...RUN, sleep: noSleep });
        expect(result.rm[0]).toEqual({
            sku: "AAA",
            total_need: 50,
            recommendation_quantity: 5,
            monthly: [{ month: 1, year: 2027, effective_need: 3 }, { month: 2, year: 2027, effective_need: 4 }],
        });
    });

    test("side A names the row by fg_code and rm_code (ADR 0031)", async () => {
        const { fetchFake } = fakeApi({ fgKey: "fg_code", rmKey: "rm_code" });
        const result = await exportResults(client(fetchFake), { ...RUN, sleep: noSleep });
        expect(result.fg.map((row) => row.sku)).toEqual(["AAA", "BBB"]);
        expect(result.rm.map((row) => row.sku)).toEqual(["AAA", "BBB"]);
    });

    test("a failed run stops the export and the error never holds the token", async () => {
        const { fetchFake, calls } = fakeApi({ failRun: "rm" });
        try {
            await exportResults(client(fetchFake), { ...RUN, sleep: noSleep });
            throw new Error("must fail");
        } catch (error) {
            expect((error as Error).message).toContain("RM");
            expect((error as Error).message).not.toContain(TOKEN);
        }
        expect(calls.some((call) => call.method === "GET" && call.path.startsWith("/api/app/forecast?"))).toBe(false);
    });

    test("a run that never completes ends after the poll limit", async () => {
        const fetchFake: FetchLike = async (_input, init) => {
            if (init?.method === "POST") return ok({ jobId: "j", state: "queued" }, 202);
            return ok({ jobId: "j", state: "active", progress: {} });
        };
        await expect(exportResults(client(fetchFake), { ...RUN, sleep: noSleep, maxPolls: 3 })).rejects.toThrow(/tidak selesai/);
    });

    test("an HTTP error message holds the status and path but not the token", async () => {
        const fetchFake: FetchLike = async () => new Response("nope", { status: 403 });
        try {
            await exportResults(client(fetchFake), { ...RUN, sleep: noSleep });
            throw new Error("must fail");
        } catch (error) {
            expect((error as Error).message).toContain("403");
            expect((error as Error).message).not.toContain(TOKEN);
        }
    });
});

describe("createGateApiClient", () => {
    test("refuses a base URL that is not on the allow list, before any call", () => {
        const { fetchFake, calls } = fakeApi();
        expect(() => createGateApiClient({ baseUrl: "https://erp.example.com", token: TOKEN, fetch: fetchFake })).toThrow(GateRefusal);
        expect(calls).toEqual([]);
    });

    test("S21: refuses the dev API port before any call", () => {
        const { fetchFake, calls } = fakeApi();
        expect(() => createGateApiClient({ baseUrl: "http://localhost:3000", token: TOKEN, fetch: fetchFake })).toThrow(GateRefusal);
        expect(calls).toEqual([]);
    });

    test("S21/L169: every request sets redirect error, so the bearer token never follows a redirect", async () => {
        const seen: Array<RequestInit["redirect"]> = [];
        const fetchFake: FetchLike = async (_input, init) => {
            seen.push(init?.redirect);
            return ok({ ok: true });
        };
        const api = client(fetchFake);

        await api.get("/forecast", { page: 1 });
        await api.post("/forecast/run", {});

        expect(seen).toEqual(["error", "error"]);
    });

    test("S21/L169: a redirect fails with a clear message that holds no token", async () => {
        const redirecting: FetchLike = async () => {
            throw new TypeError("Redirect was encountered; redirect mode is error");
        };
        const status302: FetchLike = async () => new Response(null, { status: 302, headers: { Location: "http://evil.example/steal" } });

        for (const fetchFake of [redirecting, status302]) {
            try {
                await client(fetchFake).get("/forecast");
                throw new Error("must fail");
            } catch (error) {
                expect(error).toBeInstanceOf(GateApiError);
                expect((error as Error).message).toContain("redirect");
                expect((error as Error).message).not.toContain(TOKEN);
                expect((error as Error).message).not.toContain("evil.example");
            }
        }
    });
});

describe("createGateApiClient timeout (C04)", () => {
    const hangingUntilAbort: FetchLike = (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
        });

    test("C04: every request carries a timeout signal", async () => {
        const signals: Array<AbortSignal | null | undefined> = [];
        const fetchFake: FetchLike = async (_input, init) => {
            signals.push(init?.signal);
            return ok({ ok: true });
        };
        const api = client(fetchFake);

        await api.get("/forecast");
        await api.post("/forecast/run", {});

        expect(signals).toHaveLength(2);
        for (const signal of signals) expect(signal).toBeInstanceOf(AbortSignal);
    });

    test("C04: a request that passes the limit fails with a timeout message that holds no token", async () => {
        const api = createGateApiClient({ baseUrl: "http://localhost:3101", token: TOKEN, fetch: hangingUntilAbort, timeoutMs: 20 });

        try {
            await api.get("/forecast");
            throw new Error("must fail");
        } catch (error) {
            expect(error).toBeInstanceOf(GateApiError);
            expect((error as Error).message).toContain("batas waktu");
            expect((error as Error).message).not.toContain("redirect");
            expect((error as Error).message).not.toContain(TOKEN);
        }
    });
});
