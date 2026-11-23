import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { startActAsSession } from "../../../lib/rbac/act-as-session.js";
import { cleanupRbacFixtures } from "../../fixtures/rbac.js";
import type { SignerFixture } from "./sign-off.fixtures.js";

// Token and request helpers shared by the route tests of the sign-off endpoints (RM, Discontinue, Prodev).
export const tokenFor = (signer: SignerFixture, perms: string[]) =>
  encryptAccess({ sub: signer.accountId, role: "staff", perms, is_system: false, email: signer.email });

type Account = { accountId: string; email: string };

// Act-as needs a real grant: the actor holds a Division grant and a higher Position than the target (isEligibleTarget).
// An act-as request reads the permissions of the target Role, so `targetPerms` is what the target holds.
const AA = "wosgaa";
export async function createActAsPair(targetPerms: string[] = []): Promise<{ actor: Account; target: Account }> {
  await cleanupActAsPair();
  const division = (key: string, parent?: string) => prisma.division.create({ data: { name: `${AA} ${key}`, slug: `${AA}-${key}`, parent_id: parent ?? null }, select: { id: true } });
  const ops = await division("ops");
  const gudang = await division("gudang", ops.id);
  const manager = await prisma.position.create({ data: { name: `${AA} manager`, slug: `${AA}-manager`, rank: 1_000_102 }, select: { id: true } });
  const staff = await prisma.position.create({ data: { name: `${AA} staff`, slug: `${AA}-staff`, rank: 1_000_104 }, select: { id: true } });
  const account = async (key: string, divisionId: string, positionId: string, permissions: string[]): Promise<Account> => {
    const role = await prisma.role.create({ data: { slug: `${AA}-${key}`, division_id: divisionId, position_id: positionId, permissions }, select: { id: true } });
    const email = `${AA}-${key}@wosg.test`;
    const created = await prisma.account.create({
      data: { email, password: "dummy-not-used", status: "ACTIVE", role_id: role.id, user: { create: { first_name: key } } }, select: { id: true },
    });
    return { accountId: created.id, email };
  };
  const actor = await account("actor", ops.id, manager.id, []);
  const target = await account("target", gudang.id, staff.id, targetPerms);
  await prisma.actAsGrantDivision.create({ data: { account_id: actor.accountId, division_id: ops.id, granted_by: "dev@wosg.test" } });
  return { actor, target };
}
export async function cleanupActAsPair(): Promise<void> {
  await prisma.actAsGrantDivision.deleteMany({ where: { account: { email: { startsWith: AA } } } });
  await cleanupRbacFixtures(AA);
}

/** An act-as token: `actor` acts as `target`. The session is one Redis key, so the test removes it afterwards. */
export async function actAsTokenFor(actor: Account, target: Account, perms: string[]) {
  const { session } = await startActAsSession(actor.accountId, target.accountId);
  return encryptAccess(
    { sub: target.accountId, role: "staff", perms, is_system: false, email: target.email, act: { sub: actor.accountId, email: actor.email, sid: session.sid } },
    { expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
  );
}
export const endActAs = (actor: Account) => redisClient.del(`act-as:session:${actor.accountId}`);

export const getJson = (url: string, token?: string) =>
  app.request(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

export const postJson = (url: string, body: unknown, token?: string) =>
  app.request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

export const dataOf = async <T>(res: Response): Promise<T> => ((await res.json()) as { data: T }).data;
export const codeOf = async (res: Response): Promise<string | undefined> => ((await res.json()) as { code?: string }).code;

export const cleanupActivity = () => prisma.loggingActivity.deleteMany({ where: { email: { endsWith: "@wosg.test" } } });
