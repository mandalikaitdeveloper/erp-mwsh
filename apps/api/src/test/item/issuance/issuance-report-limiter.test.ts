import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { clientIpIdentity } from "../../../modules/application/item/issuance/issuance-report.shared.js";

// Code review r1 s2-F1, S15: the report routes limit per account AND per trusted client IP.
// NODE_ENV=test skips the limiter itself (L190), so the test covers the identity function and the route wiring.

const identityFor = async (address: string | undefined, headers: Record<string, string> = {}): Promise<string> => {
    const probe = new Hono();
    probe.get("/", (c) => c.text(clientIpIdentity(c)));
    const server = { requestIP: () => (address ? { address, family: "IPv4", port: 1 } : null) };
    const response = await probe.request("/", { headers }, { server });
    return response.text();
};

describe("report limiter per IP", () => {
    test("buckets by the connection address, not by the token or a forwarded header", async () => {
        const first = await identityFor("203.0.113.9", { Authorization: "Bearer one", "X-Forwarded-For": "198.51.100.1" });
        const second = await identityFor("203.0.113.9", { Authorization: "Bearer two", "X-Forwarded-For": "198.51.100.2" });
        const other = await identityFor("203.0.113.10");

        expect(first).toBe("ip:203.0.113.9");
        expect(second).toBe(first);
        expect(other).toBe("ip:203.0.113.10");
    });

    test("falls back to one shared bucket when the address is unknown", async () => {
        expect(await identityFor(undefined)).toBe("ip:127.0.0.1");
    });

    test("every report route runs the per-IP limiter next to the per-account limiter", async () => {
        const source = await Bun.file(new URL("../../../modules/application/item/issuance/issuance.route.ts", import.meta.url)).text();
        const reportRoutes = source.split("\n").filter((line) => /\.post\("(\/rekap)?\/report\/(csv|print)"/.test(line));

        expect(reportRoutes).toHaveLength(8);
        for (const line of reportRoutes) expect(line).toContain("limitReports");
        const shared = await Bun.file(new URL("../../../modules/application/item/issuance/issuance-report.shared.ts", import.meta.url)).text();
        // The two budgets live in the shared factory (middleware/report-rate-limit.ts); the issuance module only names its namespace.
        const factory = await Bun.file(new URL("../../../middleware/report-rate-limit.ts", import.meta.url)).text();
        expect(source).toContain("limitReports");
        expect(shared).toMatch(/limitReports\s*=\s*limitTableReports\("item-issuance-report"\)/);
        expect(factory).toMatch(/limitPerIp\s*=\s*rateLimiter\(\{[\s\S]*?identify:\s*clientIpIdentity/);
        expect(factory).toMatch(/limitPerAccount\(c,\s*async \(\) => \{\s*await limitPerIp\(c, next\)/);
    });
});
