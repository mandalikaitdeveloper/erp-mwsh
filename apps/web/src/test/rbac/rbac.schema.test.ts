import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { ResponseDivisionSchema } from "@erp/shared/rbac/division/division.schema";
import { RequestPositionSchema, ResponsePositionSchema } from "@erp/shared/rbac/position/position.schema";
import { ResponsePermissionItemSchema } from "@erp/shared/rbac/permission/permission.schema";

import { z } from "zod";

describe("rbac schemas", () => {
    it("division response includes deleted_at", () => {
        const r = ResponseDivisionSchema.parse({
            id: "11111111-1111-4111-8111-111111111111",
            name: "Ops", slug: "ops",
            created_at: "2026-06-24T00:00:00.000Z",
            updated_at: "2026-06-24T00:00:00.000Z",
            deleted_at: null,
        });
        expect(r.deleted_at).toBeNull();
    });

    it("position defaults permissions=[]", () => {
        const p = RequestPositionSchema.parse({
            division_id: "11111111-1111-4111-8111-111111111111",
            name: "Staff",
        });
        expect(p.permissions).toEqual([]);
    });

    it("position response includes nested division + permissions", () => {
        const p = ResponsePositionSchema.parse({
            id: "22222222-2222-4222-8222-222222222222",
            division_id: "11111111-1111-4111-8111-111111111111",
            name: "Staff", slug: "staff", is_system: false,
            permissions: ["inventory:fg:read"],
            division: { id: "11111111-1111-4111-8111-111111111111", name: "Ops", slug: "ops" },
            created_at: "2026-06-24T00:00:00.000Z",
            updated_at: "2026-06-24T00:00:00.000Z",
            deleted_at: null,
        });
        expect(p.division?.name).toBe("Ops");
        expect(p.permissions).toContain("inventory:fg:read");
    });

    it("permission catalog parses {key,description,module}[]", () => {
        const c = z.array(ResponsePermissionItemSchema).parse([
            { key: "system:division:manage", description: "Kelola divisi", module: "SYSTEM" },
        ]);
        expect(c[0].module).toBe("SYSTEM");
    });
});
