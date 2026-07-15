import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const BASE = "/api/app/users";
const PREFIX = `us-rt-${Date.now()}`;

let superToken: string;
let noPermToken: string;
let regularPosId: string;

beforeAll(async () => {
  superToken = await encryptAccess({
    sub: TEST_SUPERADMIN_ID,
    role: "superadmin",
    perms: ["user:read", "user:create", "user:update", "user:delete"],
    is_system: true,
    email: "superadmin@test.local",
  });
  noPermToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: [],
    is_system: false,
    email: "staff@test.local",
  });

  const div = await prisma.division.create({
    data: { name: "User Route Div", slug: `${PREFIX}-div` },
  });
  const reg = await prisma.position.create({
    data: {
      division_id: div.id,
      name: "Finance",
      slug: `${PREFIX}-finance`,
      permissions: [],
      is_system: false,
    },
  });
  regularPosId = reg.id;
});

afterAll(async () => {
  await prisma.account.deleteMany({ where: { email: { contains: PREFIX } } });
  await prisma.position.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.division.deleteMany({ where: { slug: { startsWith: PREFIX } } });
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

async function createTestAccount() {
  const acc = await prisma.account.create({
    data: {
      email: `${PREFIX}-${Date.now()}-${Math.random()}@t.com`,
      password: "dummy",
      status: "ACTIVE",
      position_id: regularPosId,
      user: { create: { first_name: "Test", last_name: "User" } },
    },
  });
  return acc;
}

describe("GET /api/app/users", () => {
  test("401 without token", async () => {
    const res = await app.request(BASE);
    expect(res.status).toBe(401);
  });

  test("403 without user:read", async () => {
    const res = await app.request(BASE, { headers: auth(noPermToken) });
    expect(res.status).toBe(403);
  });

  test("200 returns paginated list", async () => {
    const res = await app.request(BASE, { headers: auth(superToken) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveProperty("items");
    expect(body.data).toHaveProperty("total");
  });
});

describe("PATCH /api/app/users/:id/status (suspend)", () => {
  test("200 suspends an active user", async () => {
    const acc = await createTestAccount();
    const res = await app.request(`${BASE}/${acc.id}/status`, {
      method: "PATCH",
      headers: { ...auth(superToken), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "SUSPENDED" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.status).toBe("SUSPENDED");
  });

  test("403 without user:update", async () => {
    const res = await app.request(`${BASE}/00000000-0000-0000-0000-000000000000/status`, {
      method: "PATCH",
      headers: { ...auth(noPermToken), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "SUSPENDED" }),
    });
    expect(res.status).toBe(403);
  });

  test("401 without token", async () => {
    const res = await app.request(`${BASE}/00000000-0000-0000-0000-000000000000/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "SUSPENDED" }),
    });
    expect(res.status).toBe(401);
  });
});

describe("PATCH /api/app/users/:id/status (param id format — guid regression)", () => {
  // Regression: Zod 4 .uuid() is strict RFC 9562 (version nibble 1-8) while
  // Postgres uuid columns accept any hex 8-4-4-4-12. Param validation must
  // use guid semantics or rows the DB legally holds 422 on every per-id route.
  test("404 (not 422) for a well-formed non-RFC-version guid with no row", async () => {
    const res = await app.request(
      `${BASE}/bbbbbbbb-0000-0000-0000-000000000099/status`,
      {
        method: "PATCH",
        headers: { ...auth(superToken), "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SUSPENDED" }),
      },
    );
    expect(res.status).toBe(404);
  });

  test("422 for a malformed id", async () => {
    const res = await app.request(`${BASE}/not-a-uuid/status`, {
      method: "PATCH",
      headers: { ...auth(superToken), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "SUSPENDED" }),
    });
    expect(res.status).toBe(422);
  });
});

describe("PATCH /api/app/users/:id/status (unsuspend)", () => {
  test("200 unsuspends a suspended user", async () => {
    const acc = await createTestAccount();
    await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });

    const res = await app.request(`${BASE}/${acc.id}/status`, {
      method: "PATCH",
      headers: { ...auth(superToken), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "ACTIVE" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.status).toBe("ACTIVE");
  });

  test("200 unsuspending an already active user is idempotent", async () => {
    const acc = await createTestAccount();
    const res = await app.request(`${BASE}/${acc.id}/status`, {
      method: "PATCH",
      headers: { ...auth(superToken), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "ACTIVE" }),
    });
    expect(res.status).toBe(200);
  });
});

describe("DELETE /api/app/users/:id/hard", () => {
  test("200 deletes a suspended user", async () => {
    const acc = await createTestAccount();
    await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });

    const res = await app.request(`${BASE}/${acc.id}/hard`, {
      method: "DELETE",
      headers: auth(superToken),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.message).toBe("User permanently deleted");
  });

  test("409 on non-suspended user", async () => {
    const acc = await createTestAccount();
    const res = await app.request(`${BASE}/${acc.id}/hard`, {
      method: "DELETE",
      headers: auth(superToken),
    });
    expect(res.status).toBe(409);
  });

  test("403 without user:delete", async () => {
    const res = await app.request(`${BASE}/00000000-0000-0000-0000-000000000000/hard`, {
      method: "DELETE",
      headers: auth(noPermToken),
    });
    expect(res.status).toBe(403);
  });
});
