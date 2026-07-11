import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import prisma from "../../../config/prisma.js";
import { listMasterUsers } from "../../../modules/application/master/user/user.service.js";

const PREFIX = `mu-svc-${Date.now()}`;
let divId: string;
let normalPosId: string;
let sysPosId: string;
let devPosId: string;
let devPosCreated = false;
const acctIds: string[] = [];

beforeAll(async () => {
  const div = await prisma.division.create({ data: { name: "MU Svc Div", slug: `${PREFIX}-div` } });
  divId = div.id;

  const normal = await prisma.position.create({
    data: { division_id: divId, name: "MU Staff", slug: `${PREFIX}-staff`, permissions: [], is_system: false },
  });
  normalPosId = normal.id;

  const sys = await prisma.position.create({
    data: { division_id: divId, name: "MU Sys", slug: `${PREFIX}-sys`, permissions: [], is_system: true },
  });
  sysPosId = sys.id;

  // 'developer' slug is @unique and the filter checks it literally — upsert so we don't collide.
  const existingDev = await prisma.position.findUnique({ where: { slug: "developer" } });
  if (existingDev) {
    devPosId = existingDev.id;
  } else {
    const dev = await prisma.position.create({
      data: { division_id: divId, name: "MU Dev", slug: "developer", permissions: [], is_system: false },
    });
    devPosId = dev.id;
    devPosCreated = true;
  }

  const mk = async (email: string, status: "ACTIVE" | "SUSPENDED", positionId: string, first: string, last: string | null) => {
    const a = await prisma.account.create({
      data: { email, password: "x", status, position_id: positionId, user: { create: { first_name: first, last_name: last } } },
    });
    acctIds.push(a.id);
  };

  await mk(`${PREFIX}-anna@t.local`, "ACTIVE", normalPosId, "Anna", "Smith");   // appears
  await mk(`${PREFIX}-bob@t.local`, "SUSPENDED", normalPosId, "Bob", "Jones");  // excluded: suspended
  await mk(`${PREFIX}-sys@t.local`, "ACTIVE", sysPosId, "Sysuser", null);       // excluded: is_system
  await mk(`${PREFIX}-dev@t.local`, "ACTIVE", devPosId, "Devon", null);         // excluded: developer slug
});

afterAll(async () => {
  await prisma.account.deleteMany({ where: { id: { in: acctIds } } }); // cascade → user
  await prisma.position.deleteMany({ where: { id: { in: [normalPosId, sysPosId] } } });
  if (devPosCreated) await prisma.position.delete({ where: { id: devPosId } });
  await prisma.division.delete({ where: { id: divId } });
});

describe("listMasterUsers", () => {
  test("returns only ACTIVE, non-system, non-developer users with a profile", async () => {
    const res = await listMasterUsers({ take: 100, page: 1 });
    const emails = res.items.map((i) => i.email);
    expect(emails).toContain(`${PREFIX}-anna@t.local`);
    expect(emails).not.toContain(`${PREFIX}-bob@t.local`);
    expect(emails).not.toContain(`${PREFIX}-sys@t.local`);
    expect(emails).not.toContain(`${PREFIX}-dev@t.local`);
  });

  test("returns exactly the thin shape", async () => {
    const res = await listMasterUsers({ search: `${PREFIX}-anna` });
    const u = res.items.find((i) => i.email === `${PREFIX}-anna@t.local`);
    expect(u).toBeDefined();
    expect(Object.keys(u!).sort()).toEqual(["email", "first_name", "id", "last_name"]);
    expect(u!.first_name).toBe("Anna");
    expect(u!.last_name).toBe("Smith");
  });

  test("search matches first_name", async () => {
    const res = await listMasterUsers({ search: "Anna" });
    expect(res.items.some((i) => i.email === `${PREFIX}-anna@t.local`)).toBe(true);
  });

  test("paginates with total/page/take", async () => {
    const res = await listMasterUsers({ page: 1, take: 1 });
    expect(res.take).toBe(1);
    expect(res.page).toBe(1);
    expect(typeof res.total).toBe("number");
    expect(res.items.length).toBeLessThanOrEqual(1);
  });
});
