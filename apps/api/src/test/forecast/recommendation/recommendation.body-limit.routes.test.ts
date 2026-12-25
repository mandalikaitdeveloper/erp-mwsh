import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { KEY, codeOf, tokenWith, BASE } from "./recommendation.fixtures.js";

// T32 (be-core): the body limit of every write route of the Recommendation folder (api.md → Limits and 413 PAYLOAD_TOO_LARGE, S06). A body above 64 KiB
// answers 413 before the validation runs: each body here also fails its schema, so a 400 would show that the validation ran first. A body at the limit
// reaches the validation. Nothing is written: the action request table and the sign-off table keep their counts.
const MAX_BODY_BYTES = 64 * 1024;
const OVER_LIMIT = MAX_BODY_BYTES + 1;

type Route = { name: string; method: "POST" | "PATCH"; path: string; key: string };
const ROUTES: Route[] = [
  { name: "POST submit", method: "POST", path: "/submit", key: KEY.submit },
  { name: "POST revise", method: "POST", path: "/revise", key: KEY.submit },
  { name: "POST reject", method: "POST", path: "/reject", key: KEY.approve },
  { name: "POST confirm-empty", method: "POST", path: "/confirm-empty", key: KEY.approve },
  { name: "PATCH work-orders/priority", method: "PATCH", path: "/work-orders/priority", key: KEY.submit },
];

const tokens = new Map<string, string>();
beforeAll(async () => {
  for (const key of new Set(ROUTES.map((route) => route.key))) tokens.set(key, await tokenWith([key]));
});
afterAll(async () => {
  await prisma.recommendationReleaseSetting.update({ where: { id: 1 }, data: { approval_released_at: null } });
});

const send = (route: Route, body: string): Promise<Response> =>
  Promise.resolve(app.request(`${BASE}${route.path}`, {
    method: route.method,
    headers: { Authorization: `Bearer ${tokens.get(route.key)}`, "content-type": "application/json" },
    body,
  }));

/** A JSON body of exactly `bytes` bytes that fails every schema (`idempotency_key` is not a UUID, and `padding` is an unknown field). */
const bodyOfSize = (bytes: number): string => {
  const base = JSON.stringify({ idempotency_key: "not-a-uuid", padding: "" });
  return JSON.stringify({ idempotency_key: "not-a-uuid", padding: "x".repeat(bytes - Buffer.byteLength(base)) });
};

const counts = async () => ({
  actions: await prisma.recommendationActionRequest.count(),
  signOffs: await prisma.recommendationSignOff.count(),
});

describe("T32: 413 PAYLOAD_TOO_LARGE before the validation on every write route", () => {
  useApprovalRelease();

  for (const route of ROUTES) {
    test(`${route.name}: a body of 64 KiB + 1 byte that also fails validation answers 413 PAYLOAD_TOO_LARGE, not 400; nothing is written`, async () => {
      const before = await counts();

      const res = await send(route, bodyOfSize(OVER_LIMIT));

      expect([res.status, await codeOf(res)]).toEqual([413, "PAYLOAD_TOO_LARGE"]);
      expect(await counts()).toEqual(before);
    });

    test(`${route.name}: a body of exactly 64 KiB passes the limit and reaches the validation (400)`, async () => {
      const res = await send(route, bodyOfSize(MAX_BODY_BYTES));

      expect(res.status).toBe(400);
    });
  }
});
