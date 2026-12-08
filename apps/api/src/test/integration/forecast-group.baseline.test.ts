import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import app from "../../app.js";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";
import {
    cleanupForecastGroupFixtures, createChannel, createFgs, createGroup, addIssuance, FG_FIXTURE_PREFIX as P,
} from "./forecast-group.fixture.js";

// S0.1 wire baseline of GET /api/integration/v1/forecast-groups (BR15, AC21).
// The JSON file is frozen and edited by hand only; this test never writes it.
// It compares keys, types, and null-ness, never values: the values of `slug` and `code` change in S8.
// An array shows as "array" here; a section and a member are checked as their own shapes below.

type Shape = string | { [key: string]: Shape };
type Baseline = {
    page_200: {
        status: number; body: Shape; group_section: Shape; ungrouped_section: Shape;
        member_with_role: Shape; member_without_role: Shape;
    };
    unauthorized_401: { status: number; body: Shape };
    invalid_take_422: { status: number; body: Shape; detail: Shape };
};

const baseline = JSON.parse(
    readFileSync(new URL("./baseline/forecast-groups.shape.json", import.meta.url), "utf8"),
) as Baseline;

function shapeOf(value: unknown): Shape {
    if (value === null) return "null";
    if (Array.isArray(value)) return "array";
    if (typeof value === "object") {
        const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
        return Object.fromEntries(entries.map(([key, inner]) => [key, shapeOf(inner)]));
    }
    return typeof value;
}

const BASE = "/api/integration/v1/forecast-groups";

type Member = { role: string | null };
type Section = { kind: string; members: Member[] };
// `kind` is a wire value of the section, so the test may read it to find the two sections.
type PageBody = { data: { items: Section[] } };

let auth: { Authorization: string } = { Authorization: "" };

const call = async (query: string, headers: Record<string, string>) => {
    const res = await app.request(`${BASE}${query}`, { headers });
    return { status: res.status, body: (await res.json()) as unknown };
};

beforeAll(async () => {
    await cleanupForecastGroupFixtures();
    await cleanupIntegrationClients();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({ code: "fgbaseline", scopes: ["integration:forecast-group:read"] })).authHeader;

    const channel = await createChannel("baseline");
    const group = await createGroup(`${P} Baseline`);
    const ids = await createFgs([
        { code: `${P}-b01`, name: "Baseline One", groupId: group.id, role: "MAIN_BOTTLE" },
        { code: `${P}-b02`, name: "Baseline Two", groupId: group.id },
        { code: `${P}-b03`, name: "Baseline Free" },
    ]);
    await addIssuance(ids.get(`${P}-b01`)!, channel.id, 2020, 1, 10);
});
beforeEach(flushRedis);
afterAll(async () => {
    await cleanupForecastGroupFixtures();
    await cleanupIntegrationClients();
});

describe("integration forecast-groups wire baseline (S0.1, BR15, AC21)", () => {
    test("200 page keeps its status, envelope, page keys, and field types", async () => {
        const { status, body } = await call(`?search=${encodeURIComponent(P)}`, auth);
        const expected = baseline.page_200;

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);

        const items = (body as PageBody).data.items;
        const groups = items.filter((section) => section.kind === "GROUP");
        const ungrouped = items.filter((section) => section.kind === "UNGROUPED");
        expect(groups).toHaveLength(1);
        expect(ungrouped).toHaveLength(1);

        // Every section of a kind and every member has the same shape as its baseline.
        for (const section of groups) expect(shapeOf(section)).toEqual(expected.group_section);
        for (const section of ungrouped) expect(shapeOf(section)).toEqual(expected.ungrouped_section);

        const members = items.flatMap((section) => section.members);
        const withRole = members.filter((member) => member.role !== null);
        const withoutRole = members.filter((member) => member.role === null);
        expect(withRole.length).toBeGreaterThan(0);
        expect(withoutRole.length).toBeGreaterThan(0);
        for (const member of withRole) expect(shapeOf(member)).toEqual(expected.member_with_role);
        for (const member of withoutRole) expect(shapeOf(member)).toEqual(expected.member_without_role);
    });

    test("401 without a key keeps its status and envelope", async () => {
        const { status, body } = await call("", {});
        const expected = baseline.unauthorized_401;

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);
    });

    test("422 for a bad take keeps its status, envelope, and detail item", async () => {
        const { status, body } = await call("?take=101", auth);
        const expected = baseline.invalid_take_422;

        expect(status).toBe(expected.status);
        expect(shapeOf(body)).toEqual(expected.body);

        const details = (body as { details: unknown[] }).details;
        expect(details.length).toBeGreaterThan(0);
        for (const detail of details) expect(shapeOf(detail)).toEqual(expected.detail);
    });
});
