import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import prisma from "../../config/prisma.js";
import { NotFoundError, ConflictError, ForbiddenError } from "../../lib/errors.js";
import { verifyPassword } from "../../lib/password.js";
import * as UserService from "../../modules/application/user/user.service.js";

const PREFIX = `test-user-${Date.now()}`;
let divId: string;
let regularPosId: string;
let protectedPosId: string; // is_system: true
let devPosId: string; // slug "developer" (global @unique — upsert)
let actorId: string;  // the "current user" every list() call runs as

async function createAccount(email: string, positionId: string, firstName = "Test") {
  const acc = await prisma.account.create({
    data: { email, password: "dummy-hash", status: "ACTIVE", position_id: positionId },
  });
  await prisma.user.create({
    data: { account_id: acc.id, first_name: firstName, last_name: "User" },
  });
  return acc;
}

beforeAll(async () => {
  const div = await prisma.division.create({
    data: { name: "User Test Div", slug: `${PREFIX}-div` },
  });
  divId = div.id;

  const reg = await prisma.position.create({
    data: { division_id: divId, name: "Finance", slug: `${PREFIX}-finance`, permissions: [], is_system: false },
  });
  regularPosId = reg.id;

  const prot = await prisma.position.create({
    data: { division_id: divId, name: "Protected", slug: `${PREFIX}-protected`, permissions: [], is_system: true },
  });
  protectedPosId = prot.id;

  const dev = await prisma.position.upsert({
    where: { slug: "developer" },
    update: {},
    create: { division_id: divId, name: "Developer", slug: "developer", permissions: [], is_system: true },
  });
  devPosId = dev.id;

  const actor = await createAccount(`${PREFIX}-actor@t.com`, regularPosId, "Actor");
  actorId = actor.id;
});

afterAll(async () => {
  await prisma.account.deleteMany({ where: { email: { contains: PREFIX } } });
  await prisma.position.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.division.deleteMany({ where: { slug: { startsWith: PREFIX } } });
});

describe("list", () => {
  test("returns paginated list excluding soft-deleted", async () => {
    const acc = await createAccount(`${PREFIX}-list1@t.com`, regularPosId);
    const softDeleted = await createAccount(`${PREFIX}-list-del@t.com`, regularPosId);
    await prisma.account.update({ where: { id: softDeleted.id }, data: { deleted_at: new Date() } });

    const result = await UserService.list({ page: 1, take: 50 }, actorId);
    const ids = result.items.map((i: any) => i.id);
    expect(ids).toContain(acc.id);
    expect(ids).not.toContain(softDeleted.id);
  });

  test("marks protected accounts as is_restricted", async () => {
    const prot = await createAccount(`${PREFIX}-list-prot@t.com`, protectedPosId);
    const reg  = await createAccount(`${PREFIX}-list-reg@t.com`, regularPosId);

    const result = await UserService.list({ page: 1, take: 50 }, actorId);
    const protItem = result.items.find((i: any) => i.id === prot.id);
    const regItem  = result.items.find((i: any) => i.id === reg.id);
    expect(protItem?.is_restricted).toBe(true);
    expect(regItem?.is_restricted).toBe(false);
  });

  test("filters by status", async () => {
    const suspended = await createAccount(`${PREFIX}-list-sus@t.com`, regularPosId);
    await prisma.account.update({ where: { id: suspended.id }, data: { status: "SUSPENDED" } });

    const result = await UserService.list({ status: "SUSPENDED", page: 1, take: 50 }, actorId);
    expect(result.items.every((i: any) => i.status === "SUSPENDED")).toBe(true);
    expect(result.items.some((i: any) => i.id === suspended.id)).toBe(true);
  });

  test("filters by position_id", async () => {
    const acc = await createAccount(`${PREFIX}-list-pos@t.com`, regularPosId);
    const result = await UserService.list({ position_id: regularPosId, page: 1, take: 50 }, actorId);
    expect(result.items.every((i: any) => i.position.id === regularPosId)).toBe(true);
  });

  test("searches by first_name", async () => {
    await createAccount(`${PREFIX}-srch@t.com`, regularPosId, "Budi");
    const result = await UserService.list({ search: "Budi", page: 1, take: 50 }, actorId);
    expect(result.items.length).toBeGreaterThan(0);
  });

  test("returns correct pagination shape", async () => {
    const result = await UserService.list({ page: 1, take: 5 }, actorId);
    expect(result).toHaveProperty("items");
    expect(result).toHaveProperty("total");
    expect(result.page).toBe(1);
    expect(result.take).toBe(5);
  });

  test("excludes the actor's own account", async () => {
    const result = await UserService.list({ page: 1, take: 100 }, actorId);
    expect(result.items.some((i: any) => i.id === actorId)).toBe(false);
  });

  test("excludes accounts with developer position slug", async () => {
    const dev = await createAccount(`${PREFIX}-list-dev@t.com`, devPosId, "Dev");
    const result = await UserService.list({ page: 1, take: 100 }, actorId);
    expect(result.items.some((i: any) => i.id === dev.id)).toBe(false);
  });

  test("deleted: true returns only soft-deleted accounts", async () => {
    const trashed = await createAccount(`${PREFIX}-list-trash@t.com`, regularPosId);
    await prisma.account.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });
    const live = await createAccount(`${PREFIX}-list-live@t.com`, regularPosId);

    const result = await UserService.list({ deleted: true, page: 1, take: 100 }, actorId);
    const ids = result.items.map((i: any) => i.id);
    expect(ids).toContain(trashed.id);
    expect(ids).not.toContain(live.id);
  });
});

describe("getById", () => {
  test("returns user detail", async () => {
    const acc = await createAccount(`${PREFIX}-get1@t.com`, regularPosId, "Alice");
    const detail = await UserService.getById(acc.id);
    expect(detail.id).toBe(acc.id);
    expect(detail.email).toBe(`${PREFIX}-get1@t.com`);
    expect(detail.profile.first_name).toBe("Alice");
    expect(detail.position.id).toBe(regularPosId);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.getById("00000000-0000-0000-0000-000000000099"))
      .rejects.toThrow(NotFoundError);
  });

  test("throws NotFoundError for soft-deleted account", async () => {
    const acc = await createAccount(`${PREFIX}-get-del@t.com`, regularPosId);
    await prisma.account.update({ where: { id: acc.id }, data: { deleted_at: new Date() } });
    await expect(UserService.getById(acc.id)).rejects.toThrow(NotFoundError);
  });
});

describe("create", () => {
  test("creates account + user in single transaction", async () => {
    const result = await UserService.create({
      email:       `${PREFIX}-create1@t.com`,
      password:    "Password123!",
      position_id: regularPosId,
      first_name:  "John",
      last_name:   "Doe",
    });
    expect(result.email).toBe(`${PREFIX}-create1@t.com`);
    expect(result.status).toBe("ACTIVE");
    expect(result.profile.first_name).toBe("John");
    expect(result.profile.last_name).toBe("Doe");
    expect(result.is_restricted).toBe(false);
  });

  test("allows creating user with is_system position", async () => {
    const result = await UserService.create({
      email:       `${PREFIX}-create-sys@t.com`,
      password:    "Password123!",
      position_id: protectedPosId,
      first_name:  "System",
    });
    expect(result.is_restricted).toBe(true);
  });

  test("throws ConflictError on duplicate email", async () => {
    await UserService.create({
      email: `${PREFIX}-dup@t.com`, password: "Pass1234!",
      position_id: regularPosId, first_name: "Dup",
    });
    await expect(
      UserService.create({
        email: `${PREFIX}-dup@t.com`, password: "Pass1234!",
        position_id: regularPosId, first_name: "Dup2",
      }),
    ).rejects.toThrow(ConflictError);
  });

  test("throws NotFoundError for unknown position_id", async () => {
    await expect(
      UserService.create({
        email: `${PREFIX}-no-pos@t.com`, password: "Pass1234!",
        position_id: "00000000-0000-0000-0000-000000000099", first_name: "X",
      }),
    ).rejects.toThrow(NotFoundError);
  });
});

describe("update", () => {
  test("updates first_name and last_name", async () => {
    const acc = await createAccount(`${PREFIX}-upd-prof@t.com`, regularPosId, "Before");
    const result = await UserService.update(acc.id, { first_name: "After", last_name: "Smith" });
    expect(result.profile.first_name).toBe("After");
    expect(result.profile.last_name).toBe("Smith");
  });

  test("throws ForbiddenError for protected target", async () => {
    const acc = await createAccount(`${PREFIX}-upd-prot@t.com`, protectedPosId);
    await expect(UserService.update(acc.id, { first_name: "X" }))
      .rejects.toThrow(ForbiddenError);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.update("00000000-0000-0000-0000-000000000099", { first_name: "X" }))
      .rejects.toThrow(NotFoundError);
  });
});

describe("changePosition", () => {
  test("updates position and revokes refresh tokens", async () => {
    const acc = await createAccount(`${PREFIX}-chpos@t.com`, regularPosId);
    await prisma.refreshToken.create({
      data: { jti: `jti-${Date.now()}-chpos`, family_id: `fid-chpos`, account_id: acc.id, expires_at: new Date(Date.now() + 86400_000) },
    });

    const result = await UserService.changePosition(acc.id, { position_id: protectedPosId });
    expect(result.position.id).toBe(protectedPosId);

    const tokens = await prisma.refreshToken.findMany({ where: { account_id: acc.id, revoked_at: null } });
    expect(tokens).toHaveLength(0);
  });

  test("throws ForbiddenError for protected target", async () => {
    const acc = await createAccount(`${PREFIX}-chpos-prot@t.com`, protectedPosId);
    await expect(UserService.changePosition(acc.id, { position_id: regularPosId }))
      .rejects.toThrow(ForbiddenError);
  });

  test("throws NotFoundError for unknown new position_id", async () => {
    const acc = await createAccount(`${PREFIX}-chpos-nopos@t.com`, regularPosId);
    await expect(UserService.changePosition(acc.id, { position_id: "00000000-0000-0000-0000-000000000099" }))
      .rejects.toThrow(NotFoundError);
  });
});

describe("changeStatus", () => {
  test("changes status to SUSPENDED and revokes tokens", async () => {
    const acc = await createAccount(`${PREFIX}-chst-sus@t.com`, regularPosId);
    await prisma.refreshToken.create({
      data: { jti: `jti-${Date.now()}-sus`, family_id: `fid-sus`, account_id: acc.id, expires_at: new Date(Date.now() + 86400_000) },
    });

    const result = await UserService.changeStatus(acc.id, { status: "SUSPENDED" });
    expect(result.status).toBe("SUSPENDED");

    const tokens = await prisma.refreshToken.findMany({ where: { account_id: acc.id, revoked_at: null } });
    expect(tokens).toHaveLength(0);
  });

  test("changes status to ACTIVE without revoking tokens", async () => {
    const acc = await createAccount(`${PREFIX}-chst-act@t.com`, regularPosId);
    await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });
    await prisma.refreshToken.create({
      data: { jti: `jti-${Date.now()}-act`, family_id: `fid-act`, account_id: acc.id, expires_at: new Date(Date.now() + 86400_000) },
    });

    const result = await UserService.changeStatus(acc.id, { status: "ACTIVE" });
    expect(result.status).toBe("ACTIVE");

    const tokens = await prisma.refreshToken.findMany({ where: { account_id: acc.id, revoked_at: null } });
    expect(tokens).toHaveLength(1);
  });

  test("throws ForbiddenError for protected target", async () => {
    const acc = await createAccount(`${PREFIX}-chst-prot@t.com`, protectedPosId);
    await expect(UserService.changeStatus(acc.id, { status: "SUSPENDED" }))
      .rejects.toThrow(ForbiddenError);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.changeStatus("00000000-0000-0000-0000-000000000099", { status: "ACTIVE" }))
      .rejects.toThrow(NotFoundError);
  });
});

describe("resetPassword", () => {
  test("returns success ack (no password echoed back) and revokes tokens", async () => {
    const acc = await createAccount(`${PREFIX}-reset@t.com`, regularPosId);
    await prisma.refreshToken.create({
      data: { jti: `jti-${Date.now()}-reset`, family_id: `fid-reset`, account_id: acc.id, expires_at: new Date(Date.now() + 86400_000) },
    });

    const result = await UserService.resetPassword(acc.id, "Adm1n$etPass!");
    expect(result).toEqual({ success: true });
    expect(Object.keys(result)).not.toContain("temp_password");

    const tokens = await prisma.refreshToken.findMany({ where: { account_id: acc.id, revoked_at: null } });
    expect(tokens).toHaveLength(0);
  });

  test("stores the admin-supplied password (hashed), not a generated one", async () => {
    const acc = await createAccount(`${PREFIX}-reset-pw@t.com`, regularPosId);
    const before = await prisma.account.findUniqueOrThrow({ where: { id: acc.id } });
    await UserService.resetPassword(acc.id, "Adm1n$etPass!");
    const after = await prisma.account.findUniqueOrThrow({ where: { id: acc.id } });
    expect(after.password).not.toBe(before.password);
    expect(await verifyPassword(after.password, "Adm1n$etPass!")).toBe(true);
  });

  test("throws ForbiddenError for protected target", async () => {
    const acc = await createAccount(`${PREFIX}-reset-prot@t.com`, protectedPosId);
    await expect(UserService.resetPassword(acc.id, "Adm1n$etPass!")).rejects.toThrow(ForbiddenError);
  });
});

describe("softDelete", () => {
  test("sets deleted_at and revokes tokens", async () => {
    const acc = await createAccount(`${PREFIX}-soft@t.com`, regularPosId);
    await prisma.refreshToken.create({
      data: { jti: `jti-${Date.now()}-soft`, family_id: `fid-soft`, account_id: acc.id, expires_at: new Date(Date.now() + 86400_000) },
    });

    const result = await UserService.softDelete(acc.id);
    expect(result.deleted_at).not.toBeNull();

    const tokens = await prisma.refreshToken.findMany({ where: { account_id: acc.id, revoked_at: null } });
    expect(tokens).toHaveLength(0);
  });

  test("throws ForbiddenError for protected target", async () => {
    const acc = await createAccount(`${PREFIX}-soft-prot@t.com`, protectedPosId);
    await expect(UserService.softDelete(acc.id)).rejects.toThrow(ForbiddenError);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.softDelete("00000000-0000-0000-0000-000000000099"))
      .rejects.toThrow(NotFoundError);
  });
});

describe("hardDelete", () => {
  test("permanently deletes a soft-deleted account and cascades", async () => {
    const acc = await createAccount(`${PREFIX}-hard@t.com`, regularPosId);
    await prisma.account.update({ where: { id: acc.id }, data: { deleted_at: new Date() } });

    const result = await UserService.hardDelete(acc.id);
    expect(result.message).toBe("User permanently deleted");

    const gone = await prisma.account.findUnique({ where: { id: acc.id } });
    expect(gone).toBeNull();

    const userGone = await prisma.user.findUnique({ where: { account_id: acc.id } });
    expect(userGone).toBeNull();
  });

  test("throws ConflictError for a live (not soft-deleted) account", async () => {
    const acc = await createAccount(`${PREFIX}-hard-live@t.com`, regularPosId);
    await expect(UserService.hardDelete(acc.id)).rejects.toThrow(ConflictError);
  });

  test("throws ForbiddenError for a soft-deleted protected target", async () => {
    const acc = await createAccount(`${PREFIX}-hard-prot@t.com`, protectedPosId);
    await prisma.account.update({ where: { id: acc.id }, data: { deleted_at: new Date() } });
    await expect(UserService.hardDelete(acc.id)).rejects.toThrow(ForbiddenError);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.hardDelete("00000000-0000-0000-0000-000000000099"))
      .rejects.toThrow(NotFoundError);
  });
});

describe("restore", () => {
  test("clears deleted_at on a soft-deleted account", async () => {
    const acc = await createAccount(`${PREFIX}-restore@t.com`, regularPosId);
    await prisma.account.update({ where: { id: acc.id }, data: { deleted_at: new Date() } });

    const result = await UserService.restore(acc.id);
    expect(result.id).toBe(acc.id);

    const row = await prisma.account.findUniqueOrThrow({ where: { id: acc.id } });
    expect(row.deleted_at).toBeNull();
  });

  test("throws NotFoundError for a live account", async () => {
    const acc = await createAccount(`${PREFIX}-restore-live@t.com`, regularPosId);
    await expect(UserService.restore(acc.id)).rejects.toThrow(NotFoundError);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.restore("00000000-0000-0000-0000-000000000099"))
      .rejects.toThrow(NotFoundError);
  });

  test("throws ForbiddenError for a soft-deleted protected target", async () => {
    const acc = await createAccount(`${PREFIX}-restore-prot@t.com`, protectedPosId);
    await prisma.account.update({ where: { id: acc.id }, data: { deleted_at: new Date() } });
    await expect(UserService.restore(acc.id)).rejects.toThrow(ForbiddenError);
  });
});
