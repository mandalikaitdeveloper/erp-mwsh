import { describe, test, expect, afterAll } from "bun:test";
import prisma from "../../config/prisma.js";
import {
    createDivision,
    listDivisions,
    getDivision,
    updateDivision,
    changeVisibilitiesDivision,
    hardDeleteDivision,
} from "../../modules/application/rbac/division/division.service.js";
import { ConflictError, NotFoundError } from "../../lib/errors.js";

const SLUG_PREFIX = `test-div-${Date.now()}`;

afterAll(async () => {
    await prisma.division.deleteMany({ where: { slug: { startsWith: "test-div-" } } });
});

describe("createDivision", () => {
    test("creates division and auto-generates slug from name", async () => {
        const name = `${SLUG_PREFIX} Finance`;
        const div = await createDivision({ name });
        expect(div.name).toBe(name);
        expect(div.slug).toBe(`${SLUG_PREFIX}-finance`);
        expect(div.deleted_at).toBeNull();
    });

    test("throws ConflictError on duplicate name (case-insensitive)", async () => {
        const name = `${SLUG_PREFIX} Dup`;
        await createDivision({ name });
        await expect(createDivision({ name: name.toUpperCase() })).rejects.toThrow(ConflictError);
    });

    test("throws ConflictError on duplicate name matching a hidden division", async () => {
        const name = `${SLUG_PREFIX} Hidden Dup`;
        const div = await createDivision({ name });
        await changeVisibilitiesDivision(div.id, "hide");
        await expect(createDivision({ name })).rejects.toThrow(ConflictError);
    });
});

describe("listDivisions", () => {
    test("returns paginated list excluding soft-deleted", async () => {
        const result = await listDivisions({ page: 1, take: 50 });
        expect(result).toHaveProperty("items");
        expect(result).toHaveProperty("total");
        expect(result.items.every((d) => d.deleted_at === null)).toBe(true);
    });
});

describe("getDivision", () => {
    test("returns division by id", async () => {
        const created = await createDivision({ name: `${SLUG_PREFIX} Get Test` });
        const found = await getDivision(created.id);
        expect(found.id).toBe(created.id);
    });

    test("throws NotFoundError if not found", async () => {
        await expect(getDivision("00000000-0000-0000-0000-000000000000")).rejects.toThrow(
            NotFoundError,
        );
    });

    test("response shape is limited to the declared ResponseDivisionSchema fields", async () => {
        const created = await createDivision({ name: `${SLUG_PREFIX} Shape Test` });
        const found = await getDivision(created.id);
        expect(Object.keys(found).sort()).toEqual(
            ["created_at", "deleted_at", "id", "name", "slug", "updated_at"].sort(),
        );
    });
});

describe("updateDivision", () => {
    test("updates name and keeps slug unchanged (immutable)", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} Old Name` });
        const originalSlug = div.slug;
        const updated = await updateDivision(div.id, { name: `${SLUG_PREFIX} New Name` });
        expect(updated.name).toBe(`${SLUG_PREFIX} New Name`);
        expect(updated.slug).toBe(originalSlug);
    });

    test("throws ConflictError renaming to a name already used by another division", async () => {
        const a = await createDivision({ name: `${SLUG_PREFIX} Conf A` });
        const b = await createDivision({ name: `${SLUG_PREFIX} Conf B` });
        await expect(updateDivision(b.id, { name: a.name })).rejects.toThrow(ConflictError);
    });
});

describe("changeVisibilitiesDivision", () => {
    test("hide: sets deleted_at", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} ToHide` });
        await changeVisibilitiesDivision(div.id, "hide");
        const raw = await prisma.division.findUnique({ where: { id: div.id } });
        expect(raw?.deleted_at).not.toBeNull();
    });

    test("show: clears deleted_at on hidden division", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} ToShow` });
        await changeVisibilitiesDivision(div.id, "hide");
        await changeVisibilitiesDivision(div.id, "show");
        const raw = await prisma.division.findUnique({ where: { id: div.id } });
        expect(raw?.deleted_at).toBeNull();
    });

    test("hide: throws ConflictError if already hidden", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} AlreadyHidden` });
        await changeVisibilitiesDivision(div.id, "hide");
        await expect(changeVisibilitiesDivision(div.id, "hide")).rejects.toThrow(ConflictError);
    });

    test("show: throws ConflictError if already visible", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} AlreadyVisible` });
        await expect(changeVisibilitiesDivision(div.id, "show")).rejects.toThrow(ConflictError);
    });
});

describe("hardDeleteDivision", () => {
    test("deletes division when no positions exist", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} ToHardDel` });
        await hardDeleteDivision(div.id);
        const raw = await prisma.division.findUnique({ where: { id: div.id } });
        expect(raw).toBeNull();
    });

    test("throws ConflictError when positions still exist", async () => {
        const div = await createDivision({ name: `${SLUG_PREFIX} WithPos` });
        await prisma.position.create({
            data: { division_id: div.id, name: "P", slug: `${SLUG_PREFIX}-p`, permissions: [] },
        });
        await expect(hardDeleteDivision(div.id)).rejects.toThrow(ConflictError);

        // Clean up position manually to avoid affecting next tests
        await prisma.position.delete({ where: { slug: `${SLUG_PREFIX}-p` } });
    });
});
