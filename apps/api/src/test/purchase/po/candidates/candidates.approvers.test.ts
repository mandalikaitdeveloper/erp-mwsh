import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { ResponseApproversSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import {
  OTHER_MONTH, PERIOD, approve, cleanupSignOff, createRm, createSigner, createWorkOrder, deleteSignature, type PreferredKind, type SignerFixture,
} from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupActivity, codeOf, dataOf, getJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);

// Approver boxes of the candidates list (BR14, BR15; AC8 read, AC23, AC24, AC25; AB4).
const BASE = "/api/app/purchase/po/candidates";
const CATEGORIES = [
  { name: "fragrance", path: `${BASE}/fragrance/approvers`, read: "purchase:po:fragrance:read", kind: "FFO" as PreferredKind },
  { name: "local", path: `${BASE}/general/local/approvers`, read: "purchase:po:local:read", kind: "FP_LOCAL" as PreferredKind },
  { name: "import", path: `${BASE}/general/import/approvers`, read: "purchase:po:import:read", kind: "FP_IMPORT" as PreferredKind },
];
const LOCAL = CATEGORIES[1]!;
const QUERY = `month=${PERIOD.month}&year=${PERIOD.year}`;

let reader: SignerFixture;
let approverC: SignerFixture;
let approverD: SignerFixture;
async function cleanup() {
  await cleanupActivity();
  await cleanupSignOff();
}
beforeEach(async () => {
  await cleanup();
  reader = await createSigner("Reader");
  approverC = await createSigner("ApproverC", { signature: true });
  approverD = await createSigner("ApproverD");
});
afterAll(cleanup);

let counter = 0;
async function workOrder(kind: PreferredKind, options: { period?: { month: number; year: number }; approver?: SignerFixture } = {}) {
  counter += 1;
  const rm = await createRm(`AP${counter}`, kind);
  const wo = await createWorkOrder(rm.id, 100, options.period ? { period: options.period } : {});
  return options.approver ? approve(wo.id, options.approver) : wo;
}
const call = async (category: (typeof CATEGORIES)[number], query = QUERY, perms = [category.read]) =>
  getJson(`${category.path}?${query}`, await tokenFor(reader, perms));

describe.each(CATEGORIES)("GET $path", (category) => {
  test("401 without a token", async () => {
    expect((await getJson(`${category.path}?${QUERY}`)).status).toBe(401);
  });

  test("403 without the read key of the category, and no presigned URL leaves the server (AB4)", async () => {
    await workOrder(category.kind, { approver: approverC });

    const res = await call(category, QUERY, ["forecast:rm:read"]);

    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toContain("cdn.test");
  });

  test("400 for a missing or bad month and year (the neighbors' status)", async () => {
    expect((await call(category, "year=2037")).status).toBe(400);
    expect((await call(category, "month=13&year=2037")).status).toBe(400);
    expect((await call(category, "month=7")).status).toBe(400);
    expect(await codeOf(await call(category, "month=x&year=2037"))).toBe("VALIDATION_ERROR");
  });

  test("200: the approver of an APPROVED WO of the category, parsed with the shared schema", async () => {
    await workOrder(category.kind, { approver: approverC });

    const res = await call(category);

    expect(res.status).toBe(200);
    const data = ResponseApproversSchema.parse(await dataOf(res));
    expect(data.approvers).toHaveLength(1);
    expect(data.approvers[0]).toMatchObject({ email: approverC.email, name: approverC.name, signature_url: `https://cdn.test/${approverC.signatureKey}` });
  });
});

describe("approver rule (BR15)", () => {
  test("AC24: two approvers for four APPROVED WOs, one box each with the latest approval time", async () => {
    const wos = [
      await workOrder("FP_LOCAL", { approver: approverC }),
      await workOrder("FP_LOCAL", { approver: approverC }),
      await workOrder("FP_LOCAL", { approver: approverC }),
      await workOrder("FP_LOCAL", { approver: approverD }),
    ];
    const latestC = new Date(Date.now() + 120_000);
    await prisma.rMWorkOrder.update({ where: { id: wos[1]!.id }, data: { approved_at: latestC } });

    const data = ResponseApproversSchema.parse(await dataOf(await call(LOCAL)));

    expect(data.approvers.map((a) => a.email).sort()).toEqual([approverC.email, approverD.email].sort());
    expect(data.approvers.find((a) => a.email === approverC.email)?.approved_at.getTime()).toBe(latestC.getTime());
    expect(data.approvers.find((a) => a.email === approverD.email)).toMatchObject({ name: approverD.name, signature_url: null });
  });

  test("AC25: DRAFT WOs give no approver", async () => {
    await workOrder("FP_LOCAL");
    await workOrder("FP_LOCAL");

    expect(ResponseApproversSchema.parse(await dataOf(await call(LOCAL))).approvers).toEqual([]);
  });

  test("AC8 (read): an approver who deleted the signature still shows the stored image", async () => {
    await workOrder("FP_LOCAL", { approver: approverC });
    await deleteSignature(approverC);

    const data = ResponseApproversSchema.parse(await dataOf(await call(LOCAL)));

    expect(data.approvers[0]?.signature_url).toBe(`https://cdn.test/${approverC.signatureKey}`);
  });

  test("AC23 and BR14: an approval from before the release shows the user name and no image", async () => {
    const wo = await workOrder("FP_LOCAL");
    await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { status: "APPROVED", approved_by: approverC.email, approved_at: new Date() } });

    const data = ResponseApproversSchema.parse(await dataOf(await call(LOCAL)));

    expect(data.approvers).toHaveLength(1);
    expect(data.approvers[0]).toMatchObject({ email: approverC.email, name: approverC.name, signature_url: null });
  });

  test("the list scope: other categories and other months never add an approver", async () => {
    await workOrder("FP_IMPORT", { approver: approverD });
    await workOrder("FFO", { approver: approverD });
    await workOrder("FP_LOCAL", { approver: approverD, period: OTHER_MONTH });
    await workOrder("FP_LOCAL", { approver: approverC });

    const data = ResponseApproversSchema.parse(await dataOf(await call(LOCAL)));

    expect(data.approvers.map((a) => a.email)).toEqual([approverC.email]);
  });

  test("a Discontinue or Prodev-source WO of the list also gives its approver, as the list shows it", async () => {
    const rm = await createRm("APDSC", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 10, { source: "DISCONTINUE" });
    await approve(wo.id, approverD);

    const data = ResponseApproversSchema.parse(await dataOf(await call(LOCAL)));

    expect(data.approvers.map((a) => a.email)).toEqual([approverD.email]);
  });
});
