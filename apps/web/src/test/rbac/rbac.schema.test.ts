import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { RequestDivisionSchema, ResponseDivisionListSchema } from "@/features/rbac/division/division.schema";
import { RequestPositionSchema, ResponsePositionSchema } from "@/features/rbac/position/position.schema";
import { PermissionCatalogSchema } from "@/features/rbac/permission/permission.schema";

describe("rbac schemas", () => {
    it("division slug must be lowercase/hyphen", () => {
        expect(() => RequestDivisionSchema.parse({ name: "Ops", slug: "Ops Team" })).toThrow();
        expect(RequestDivisionSchema.parse({ name: "Ops", slug: "ops-team" }).slug).toBe("ops-team");
    });

    it("division list parses {items,total,page,take}", () => {
        const r = ResponseDivisionListSchema.parse({
            items: [{
                id: "11111111-1111-4111-8111-111111111111",
                name: "Ops", slug: "ops",
                created_at: "2026-06-24T00:00:00.000Z",
                updated_at: "2026-06-24T00:00:00.000Z",
                deleted_at: null,
            }],
            total: 1, page: 1, take: 20,
        });
        expect(r.items[0].deleted_at).toBeNull();
    });

    it("position defaults is_system=false and permissions=[]", () => {
        const p = RequestPositionSchema.parse({
            division_id: "11111111-1111-4111-8111-111111111111",
            name: "Staff", slug: "staff",
        });
        expect(p.is_system).toBe(false);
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
        const c = PermissionCatalogSchema.parse([
            { key: "system:division:manage", description: "Kelola divisi", module: "SYSTEM" },
        ]);
        expect(c[0].module).toBe("SYSTEM");
    });
});
