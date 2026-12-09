import { describe, expect, test } from "bun:test";
import { noSupplierAccess, supplierAccess } from "../../../modules/application/item/item-supplier.service.js";
import type { RequestUser } from "../../../types/index.js";

// BR15, AC24 (stock-module-refactor T14): `supplierAccess` takes the request user, not the Hono Context (A04).
const user = (patch: Partial<RequestUser>): RequestUser => ({ id: "u1", role: "staff", perms: [], email: "a@test.local", is_system: false, ...patch });

describe("supplierAccess(user)", () => {
    test("a user with supplier:read reads general suppliers only", () => {
        expect(supplierAccess(user({ perms: ["supplier:read"] }))).toEqual({ general: true, fragrance: false });
    });

    test("a user with both read keys reads both kinds", () => {
        expect(supplierAccess(user({ perms: ["supplier:read", "supplier:fragrance:read"] }))).toEqual({ general: true, fragrance: true });
    });

    test("a user with no key reads no supplier", () => {
        expect(supplierAccess(user({}))).toEqual({ general: false, fragrance: false });
    });

    test("a system user reads both kinds", () => {
        expect(supplierAccess(user({ is_system: true }))).toEqual({ general: true, fragrance: true });
    });

    test("no user fails closed", () => {
        expect(supplierAccess(undefined)).toEqual(noSupplierAccess);
    });
});
