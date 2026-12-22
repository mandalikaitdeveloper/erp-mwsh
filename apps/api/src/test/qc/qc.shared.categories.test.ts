import { describe, expect, test } from "bun:test";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import { assertQcCategory, readableQcCategories, readsEveryQcCategory, type QCActor } from "../../modules/application/qc/internal/qc.shared.js";

const fragranceSupplier = { is_fragrance: true, source: "IMPORT" as const };
const localSupplier = { is_fragrance: false, source: "LOCAL" as const };

const actorWith = (...perms: PermissionKey[]): QCActor => ({ id: "actor-id", email: "actor@example.com", perms, is_system: false });

describe("readsEveryQcCategory (ADR 0026 §3, Q1)", () => {
    test("is true only when the readable categories hold all three values", () => {
        expect(readsEveryQcCategory(["LOCAL", "IMPORT", "FRAGRANCE"])).toBe(true);
        expect(readsEveryQcCategory(["FRAGRANCE", "IMPORT", "LOCAL"])).toBe(true);
        expect(readsEveryQcCategory([...PurchaseOrderCategory])).toBe(true);
        expect(readsEveryQcCategory(["LOCAL", "IMPORT"])).toBe(false);
        expect(readsEveryQcCategory(["LOCAL", "FRAGRANCE"])).toBe(false);
        expect(readsEveryQcCategory(["IMPORT", "FRAGRANCE"])).toBe(false);
        expect(readsEveryQcCategory(["LOCAL"])).toBe(false);
        expect(readsEveryQcCategory(["IMPORT"])).toBe(false);
        expect(readsEveryQcCategory(["FRAGRANCE"])).toBe(false);
        expect(readsEveryQcCategory([])).toBe(false);
    });
});

describe("assertQcCategory (BR2, BR3)", () => {
    test("read needs the QC category key and ignores the Purchase read key", () => {
        expect(() => assertQcCategory(actorWith(PERMISSIONS.qc.categoryFragranceRead), fragranceSupplier, "read")).not.toThrow();
        expect(() => assertQcCategory(actorWith(PERMISSIONS.purchase.fragranceRead), fragranceSupplier, "read")).toThrow(
            expect.objectContaining({ statusCode: 403, message: "Permission required: qc:category:fragrance:read" }),
        );
    });

    test("read of another category stays forbidden", () => {
        expect(() => assertQcCategory(actorWith(PERMISSIONS.qc.categoryFragranceRead), localSupplier, "read")).toThrow(
            expect.objectContaining({ statusCode: 403, message: "Permission required: qc:category:local:read" }),
        );
    });

    test("receive needs the QC category key and the Purchase receive key", () => {
        expect(() => assertQcCategory(actorWith(PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReceive), localSupplier, "receive")).not.toThrow();
        expect(() => assertQcCategory(actorWith(PERMISSIONS.qc.categoryLocalRead), localSupplier, "receive")).toThrow(
            expect.objectContaining({ statusCode: 403, message: "Permission required: purchase:po:local:receive" }),
        );
        expect(() => assertQcCategory(actorWith(PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive), localSupplier, "receive")).toThrow(
            expect.objectContaining({ statusCode: 403, message: "Permission required: qc:category:local:read" }),
        );
    });

    test("reverse needs the QC category key and the Purchase reverse key", () => {
        expect(() => assertQcCategory(actorWith(PERMISSIONS.qc.categoryImportRead, PERMISSIONS.purchase.importReverse), { is_fragrance: false, source: "IMPORT" }, "reverse")).not.toThrow();
        expect(() => assertQcCategory(actorWith(PERMISSIONS.qc.categoryImportRead), { is_fragrance: false, source: "IMPORT" }, "reverse")).toThrow(
            expect.objectContaining({ statusCode: 403, message: "Permission required: purchase:po:import:reverse" }),
        );
    });
});

describe("readableQcCategories (BR4)", () => {
    test("lists the categories of the QC keys only", () => {
        expect(readableQcCategories(actorWith(PERMISSIONS.qc.categoryFragranceRead, PERMISSIONS.purchase.localRead))).toEqual(["FRAGRANCE"]);
        expect(readableQcCategories(actorWith(PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead))).toEqual([]);
    });
});
