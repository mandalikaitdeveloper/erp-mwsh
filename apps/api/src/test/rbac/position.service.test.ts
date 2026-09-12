import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import prisma from "../../config/prisma.js";
import {
    createPosition,
    listPositions,
    getPosition,
    updatePosition,
    updatePositionPermissions,
    softDeletePosition,
    hardDeletePosition,
} from "../../modules/application/rbac/position/position.service.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../lib/errors.js";

const PREFIX = `test-pos-${Date.now()}`;
let divisionId: string;

beforeAll(async () => {
    const div = await prisma.division.create({
        data: { name: "Test Division Pos", slug: `${PREFIX}-div` },
    });
    divisionId = div.id;
});

afterAll(async () => {
    await prisma.position.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.division.deleteMany({ where: { slug: { startsWith: PREFIX } } });
});

describe("createPosition", () => {
    test("creates position and auto-generates slug from name", async () => {
        const name = `${PREFIX} Admin Test`;
        const pos = await createPosition({
            division_id: divisionId,
            name,
            permissions: ["system:division:manage"],
        });
        expect(pos.name).toBe(name);
        expect(pos.slug).toBe(`${PREFIX}-admin-test`);
        expect(pos.permissions).toContain("system:division:manage");
        expect(pos.deleted_at).toBeNull();
    });

    test("throws ConflictError on duplicate name (case-insensitive)", async () => {
        const name = `${PREFIX} Dup`;
        await createPosition({ division_id: divisionId, name, permissions: [] });
        await expect(
            createPosition({ division_id: divisionId, name: name.toUpperCase(), permissions: [] }),
        ).rejects.toThrow(ConflictError);
    });

    test("throws ConflictError on duplicate name even across different divisions (slug is globally unique)", async () => {
        const otherDiv = await prisma.division.create({
            data: { name: `${PREFIX} Other Div`, slug: `${PREFIX}-other-div` },
        });
        const name = `${PREFIX} Shared Name`;
        await createPosition({ division_id: divisionId, name, permissions: [] });
        await expect(
            createPosition({ division_id: otherDiv.id, name, permissions: [] }),
        ).rejects.toThrow(ConflictError);
    });

    test("throws NotFoundError for a missing Division", async () => {
        await expect(
            createPosition({
                division_id: "11111111-1111-4111-8111-111111111111",
                name: `${PREFIX} Missing Division`,
                permissions: [],
            }),
        ).rejects.toThrow(NotFoundError);
    });

    test("throws NotFoundError for a hidden Division", async () => {
        const hidden = await prisma.division.create({
            data: {
                name: `${PREFIX} Hidden Division`,
                slug: `${PREFIX}-hidden-division`,
                deleted_at: new Date(),
            },
        });

        await expect(
            createPosition({
                division_id: hidden.id,
                name: `${PREFIX} Hidden Target`,
                permissions: [],
            }),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("listPositions", () => {
    test("returns paginated list excluding soft-deleted", async () => {
        const result = await listPositions({ page: 1, take: 50 });
        expect(result.items.every((p) => p.deleted_at === null)).toBe(true);
    });

    test("filters by division_id", async () => {
        const result = await listPositions({ page: 1, take: 50, division_id: divisionId });
        expect(result.items.every((p) => p.division_id === divisionId)).toBe(true);
    });
});

describe("getPosition", () => {
    test("returns position by id", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} GetTest`,
            permissions: [],
        });
        const found = await getPosition(pos.id);
        expect(found.id).toBe(pos.id);
    });

    test("throws NotFoundError", async () => {
        await expect(getPosition("00000000-0000-0000-0000-000000000000")).rejects.toThrow(
            NotFoundError,
        );
    });

    test("response shape is limited to declared fields plus a narrowed division relation", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} ShapeTest`,
            permissions: [],
        });
        const found = await getPosition(pos.id);
        expect(Object.keys(found).sort()).toEqual(
            [
                "created_at", "deleted_at", "division", "division_id", "id",
                "is_system", "name", "permissions", "slug", "updated_at",
            ].sort(),
        );
        expect(Object.keys(found.division).sort()).toEqual(["id", "name", "slug"].sort());
    });
});

describe("updatePosition", () => {
    test("updates name and keeps slug unchanged (immutable)", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} Old Pos Name`,
            permissions: [],
        });
        const originalSlug = pos.slug;
        const updated = await updatePosition(pos.id, { name: `${PREFIX} New Pos Name` });
        expect(updated.name).toBe(`${PREFIX} New Pos Name`);
        expect(updated.slug).toBe(originalSlug);
    });

    test("throws ConflictError renaming to a name already used elsewhere", async () => {
        const a = await createPosition({ division_id: divisionId, name: `${PREFIX} Conf A`, permissions: [] });
        const b = await createPosition({ division_id: divisionId, name: `${PREFIX} Conf B`, permissions: [] });
        await expect(updatePosition(b.id, { name: a.name })).rejects.toThrow(ConflictError);
    });

    test("rejects moving a Position to a hidden Division without changing its Division", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} Hidden Move Service`,
            permissions: [],
        });
        const hidden = await prisma.division.create({
            data: {
                name: `${PREFIX} Hidden Update Division`,
                slug: `${PREFIX}-hidden-update-division`,
                deleted_at: new Date(),
            },
        });

        await expect(
            updatePosition(pos.id, { division_id: hidden.id }),
        ).rejects.toThrow(NotFoundError);

        const persisted = await prisma.position.findUniqueOrThrow({
            where: { id: pos.id },
            select: { division_id: true },
        });
        expect(persisted.division_id).toBe(divisionId);
    });
});

describe("updatePositionPermissions", () => {
    test("replaces full permissions array", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} PermTest`,
            permissions: [],
        });
        const updated = await updatePositionPermissions(pos.id, [
            "system:division:manage",
            "system:position:manage",
            "purchase:po:local:read",
        ]);
        expect(updated.permissions).toEqual([
            "system:division:manage",
            "system:position:manage",
            "purchase:po:local:read",
        ]);
    });

    test("throws ValidationError on invalid permission key", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} BadPerm`,
            permissions: [],
        });
        await expect(updatePositionPermissions(pos.id, ["this:is:invalid"])).rejects.toThrow(
            ValidationError,
        );
    });
});

describe("softDeletePosition", () => {
    test("sets deleted_at", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} SoftDel`,
            permissions: [],
        });
        await softDeletePosition(pos.id);
        const raw = await prisma.position.findUnique({ where: { id: pos.id } });
        expect(raw?.deleted_at).not.toBeNull();
    });

    test("throws ForbiddenError on is_system position", async () => {
        const sysPos = await prisma.position.findFirst({ where: { is_system: true } });
        if (!sysPos) throw new Error("no system position — run seed");
        await expect(softDeletePosition(sysPos.id)).rejects.toThrow(ForbiddenError);
    });
});

describe("hardDeletePosition", () => {
    test("deletes position when no active accounts", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: `${PREFIX} HardDel`,
            permissions: [],
        });
        await hardDeletePosition(pos.id);
        expect(await prisma.position.findUnique({ where: { id: pos.id } })).toBeNull();
    });
});
