import { describe, test, expect } from "bun:test";
import { Hono } from "hono";
import type { PermissionKey } from "@erp/shared/rbac/permissions";
import { requirePerm, requireAnyPerm } from "../../middleware/permission.js";

// @ts-expect-error permission middleware must reject keys outside the shared registry
requirePerm("forecast:acuan-mange");
import { errorHandler } from "../../middleware/error.handler.js";
import type { RequestUser } from "../../types/index.js";

/**
 * Unit tests for the requirePerm authorization middleware — exercised directly
 * on a minimal Hono app (no PASETO / DB) so each claim shape is testable in
 * isolation from the auth stack.
 */

function appWith(user: RequestUser | undefined, key: PermissionKey = "inventory:fg:read") {
    const app = new Hono<{ Variables: { user: RequestUser } }>();
    app.onError(errorHandler);
    app.use("*", async (c, next) => {
        if (user) c.set("user", user);
        await next();
    });
    app.get("/guarded", requirePerm(key), (c) => c.json({ ok: true }));
    return app;
}

function appWithAny(user: RequestUser | undefined, ...keys: PermissionKey[]) {
    const app = new Hono<{ Variables: { user: RequestUser } }>();
    app.onError(errorHandler);
    app.use("*", async (c, next) => {
        if (user) c.set("user", user);
        await next();
    });
    app.get("/guarded", requireAnyPerm(...keys), (c) => c.json({ ok: true }));
    return app;
}

const baseUser: RequestUser = {
    id: "acc-1",
    role: "staff",
    perms: [],
    is_system: false,
    email: "staff@test.local",
};

describe("requirePerm", () => {
    test("403 when user lacks the permission", async () => {
        const res = await appWith({ ...baseUser, perms: ["inventory:rm:read"] }).request("/guarded");
        expect(res.status).toBe(403);
    });

    test("200 when user holds the permission", async () => {
        const res = await appWith({ ...baseUser, perms: ["inventory:fg:read"] }).request("/guarded");
        expect(res.status).toBe(200);
    });

    test("403 when no user set (unauthenticated context)", async () => {
        const res = await appWith(undefined).request("/guarded");
        expect(res.status).toBe(403);
    });

    test("200 for is_system user even with empty perms (bypass)", async () => {
        // System positions (superadmin/developer) must not depend on the seed
        // enumerating every key — a new permission key deployed without re-seeding
        // would otherwise 403 the superadmin.
        const res = await appWith({ ...baseUser, is_system: true, perms: [] }).request("/guarded");
        expect(res.status).toBe(200);
    });

    test("403 for non-system user with empty perms (no accidental bypass)", async () => {
        const res = await appWith({ ...baseUser, is_system: false, perms: [] }).request("/guarded");
        expect(res.status).toBe(403);
    });
});

function appWithScoped(user: RequestUser | undefined, key: PermissionKey = "warehouse:read") {
    const app = new Hono<{ Variables: { user: RequestUser } }>();
    app.onError(errorHandler);
    app.use("*", async (c, next) => {
        if (user) c.set("user", user);
        await next();
    });
    app.get("/guarded", requirePerm(key, { scoped: true }), (c) => c.json({ ok: true }));
    return app;
}

describe("requirePerm with the scoped option", () => {
    test("200 when user holds the static key", async () => {
        const res = await appWithScoped({ ...baseUser, perms: ["warehouse:read"] }).request("/guarded");
        expect(res.status).toBe(200);
    });

    test("200 when user holds one scoped key of the static key prefix", async () => {
        const res = await appWithScoped({ ...baseUser, perms: ["warehouse:read:gfg-sby"] }).request("/guarded");
        expect(res.status).toBe(200);
    });

    test("403 when user holds neither the static key nor a scoped key", async () => {
        const res = await appWithScoped({ ...baseUser, perms: ["warehouse:update", "outlet:read"] }).request("/guarded");
        expect(res.status).toBe(403);
    });

    test("403 when a scoped key of another prefix is held", async () => {
        const res = await appWithScoped({ ...baseUser, perms: ["warehouse:stock:read", "warehouse:readx"] }).request("/guarded");
        expect(res.status).toBe(403);
    });

    test("200 for is_system user even with empty perms (bypass)", async () => {
        const res = await appWithScoped({ ...baseUser, is_system: true, perms: [] }).request("/guarded");
        expect(res.status).toBe(200);
    });

    test("403 when no user set", async () => {
        const res = await appWithScoped(undefined).request("/guarded");
        expect(res.status).toBe(403);
    });

    test("literal wildcard key passes the guard as a scoped key; the service grants it nothing", async () => {
        const res = await appWithScoped({ ...baseUser, perms: ["warehouse:read:*"] }).request("/guarded");
        expect(res.status).toBe(200);
    });

    test("scoped key is not accepted without the option", async () => {
        const res = await appWith({ ...baseUser, perms: ["warehouse:read:gfg-sby"] }, "warehouse:read").request("/guarded");
        expect(res.status).toBe(403);
    });
});

describe("requireAnyPerm", () => {
    const keyA: PermissionKey = "inventory:fg-issuance:read";
    const keyB: PermissionKey = "inventory:issuance-channel:manage";
    const keys: PermissionKey[] = [keyA, keyB];

    test("403 when user holds neither key", async () => {
        const res = await appWithAny({ ...baseUser, perms: ["inventory:rm:read"] }, ...keys).request("/guarded");
        expect(res.status).toBe(403);
    });

    test("200 when user holds only the first key", async () => {
        const res = await appWithAny({ ...baseUser, perms: [keyA] }, ...keys).request("/guarded");
        expect(res.status).toBe(200);
    });

    test("200 when user holds only the second key", async () => {
        const res = await appWithAny({ ...baseUser, perms: [keyB] }, ...keys).request("/guarded");
        expect(res.status).toBe(200);
    });

    test("403 when no user set (unauthenticated context)", async () => {
        const res = await appWithAny(undefined, ...keys).request("/guarded");
        expect(res.status).toBe(403);
    });

    test("200 for is_system user even with empty perms (bypass)", async () => {
        const res = await appWithAny({ ...baseUser, is_system: true, perms: [] }, ...keys).request("/guarded");
        expect(res.status).toBe(200);
    });

    test("403 for non-system user with empty perms (no accidental bypass)", async () => {
        const res = await appWithAny({ ...baseUser, is_system: false, perms: [] }, ...keys).request("/guarded");
        expect(res.status).toBe(403);
    });
});
