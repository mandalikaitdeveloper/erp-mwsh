import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { ResponseApproversSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { loadUnitContent, type SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { signOff } from "../../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { cleanupProdev, createRmItem } from "../../../prodev/prodev.fixtures.js";
import { seedProjection } from "../../../prodev/prodev.seed.js";
import { cleanupLegacyWorkOrders, seedLegacyWorkOrder } from "../../../fixtures/legacy-rows.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { markLegacyUnits } from "../../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import {
  OTHER_MONTH, PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, deleteSignature, releaseUnitsOf, cleanupUnitFixtures, setQuantity, type PreferredKind, type SignerFixture,
} from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupActivity, codeOf, dataOf, getJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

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
  await cleanupUnitFixtures();
  // An old RM of this test links to a WOSG supplier: the helper unlinks it before the supplier cleanup.
  await cleanupLegacyWorkOrders();
  await cleanupSignOff();
  await cleanupProdev();
}
// T48: the approvers read answers 503 before the release (N9).
useApprovalRelease();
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
  const rm = await createItemRm(`AP${counter}`, kind);
  const wo = await createWorkOrder(rm.id, 100, options.period ? { period: options.period } : {});
  return options.approver ? approve(wo.id, options.approver) : wo;
}
// Units hold item Work Orders only (BR3, BR14): a sign-off box test signs a unit that holds an item Work Order.
async function itemWorkOrder(kind: PreferredKind) {
  counter += 1;
  const item = await createItemRm(`AI${counter}`, kind);
  return createWorkOrder(item.id, 100);
}
// BR24: the response shows only WOs of DIAJUKAN or DIRILIS units. The rule tests below are about approvers, so each call
// first signs the units of the fixture WOs against their current content (candidates.units.test.ts covers the DRAFT rules).
const releaseFixtureUnits = async () => {
  const rows = await prisma.rMWorkOrder.findMany({ where: { OR: [{ item: { sku: { startsWith: "WOSG-" } } }, { rm: { barcode: { startsWith: "WOSG-" } } }, { rm: { slug: { startsWith: "prdv-" } } }] }, select: { id: true } });
  if (rows.length > 0) await releaseUnitsOf(rows.map((row) => row.id));
};
const rawCall = async (category: (typeof CATEGORIES)[number], query = QUERY, perms = [category.read]) =>
  getJson(`${category.path}?${query}`, await tokenFor(reader, perms));
const call = async (category: (typeof CATEGORIES)[number], query = QUERY, perms = [category.read]) => {
  await releaseFixtureUnits();
  return rawCall(category, query, perms);
};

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

  test("BR4: a Discontinue WO of an old RM is not in the list, so it gives no approver", async () => {
    // OLD-ROW guard (legacy-rows.ts, BR4): the old RM has a LOCAL supplier, so only its `rm_id` key keeps it out.
    const local = await createItemRm("APDSC", "FP_LOCAL");
    const supplierId = (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: local.id }, select: { supplier_id: true } })).supplier_id;
    const { workOrder: wo } = await seedLegacyWorkOrder({ tag: "apdsc", source: "DISCONTINUE", quantity: 10, ...PERIOD, supplierId });
    await approve(wo.id, approverD);

    const data = ResponseApproversSchema.parse(await dataOf(await call(LOCAL)));

    expect(data.approvers).toEqual([]);
  });
});

// BR20: "Dibuat Oleh" of the candidates screen is the sign-off of the main RM group of the category.
describe("sign_off of the main RM group (BR20, AC36, AC37)", () => {
  // The old maker sign is a write: it needs the release (L1-R2-F1, BR20, N19).
  useApprovalRelease();
  const unitOf = (group: "FFO" | "FP_LOCAL" | "FP_IMPORT"): SignOffUnit => ({ scope: "RM_GROUP", group, ...PERIOD });
  // The old maker sign works only for an unfinished legacy unit (recommendation approval BR20, BR27): mark it first.
  const signUnit = async (group: "FFO" | "FP_LOCAL" | "FP_IMPORT", signer: SignerFixture) => {
    await markLegacyUnits([unitOf(group)]);
    return signOff(prisma, unitOf(group), (await loadUnitContent(prisma, unitOf(group))).fingerprint, signer.actor);
  };
  const signOffOf = async (category: (typeof CATEGORIES)[number]) => ResponseApproversSchema.parse(await dataOf(await rawCall(category))).sign_off;

  test("AC36: a signed FP_LOCAL unit shows the signer, the image, and the time to a reader with only the local read key", async () => {
    const signer = await createSigner("SignerA", { signature: true });
    await itemWorkOrder("FP_LOCAL");
    const view = await signUnit("FP_LOCAL", signer);

    const signOffBox = await signOffOf(LOCAL);

    expect(signOffBox).toEqual({ status: "VALID", signer_name: signer.name, signature_url: `https://cdn.test/${signer.signatureKey}`, signed_at: view.signed_at });
    expect(signOffBox.signed_at).toBeInstanceOf(Date);
  });

  test("the response carries no fingerprint and no signer email", async () => {
    const signer = await createSigner("SignerA", { signature: true });
    await itemWorkOrder("FP_LOCAL");
    await signUnit("FP_LOCAL", signer);

    const text = JSON.stringify(await (await rawCall(LOCAL)).json());

    expect(text).not.toContain(signer.email);
    expect(text).not.toContain("fingerprint");
  });

  test("AC37: an unsigned import unit shows UNSIGNED with no signer and no image", async () => {
    await itemWorkOrder("FP_IMPORT");

    expect(await signOffOf(CATEGORIES[2]!)).toEqual({ status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null });
  });

  test("AC37: a stale unit shows STALE with no signer and no image", async () => {
    const signer = await createSigner("SignerA", { signature: true });
    const wo = await itemWorkOrder("FP_IMPORT");
    await signUnit("FP_IMPORT", signer);
    await setQuantity(wo.id, 5);

    expect(await signOffOf(CATEGORIES[2]!)).toEqual({ status: "STALE", signer_name: null, signature_url: null, signed_at: null });
  });

  test("each category reads its own group: fragrance is FFO, local is FP_LOCAL, import is FP_IMPORT", async () => {
    const signer = await createSigner("SignerA", { signature: true });
    for (const kind of ["FFO", "FP_LOCAL", "FP_IMPORT"] as const) await itemWorkOrder(kind);
    await signUnit("FFO", signer);

    expect((await signOffOf(CATEGORIES[0]!)).status).toBe("VALID");
    expect((await signOffOf(LOCAL)).status).toBe("UNSIGNED");
    expect((await signOffOf(CATEGORIES[2]!)).status).toBe("UNSIGNED");
  });

  test("a Discontinue or Prodev WO in the list does not change the box", async () => {
    const signer = await createSigner("SignerA", { signature: true });
    await itemWorkOrder("FP_LOCAL");
    await signUnit("FP_LOCAL", signer);
    const before = await signOffOf(LOCAL);

    // OLD-ROW guard (legacy-rows.ts, BR4): old `rm_id` Discontinue and Prodev Work Orders leave the box unchanged.
    const supplierId = (await prisma.supplier.findFirstOrThrow({ where: { code: { startsWith: "WOSG-" } } })).id;
    await seedLegacyWorkOrder({ tag: "sgdsc", source: "DISCONTINUE", quantity: 10, ...PERIOD, supplierId });
    const { projection } = await seedProjection("SgApp", [{ key: "SGAPP", bom: [{ component: await createRmItem("sgapp"), quantity: 1 }] }]);
    await seedLegacyWorkOrder({ tag: "sgapp", source: "PRODEV", projectionId: projection.id, quantity: 7, ...PERIOD, supplierId });

    expect(await signOffOf(LOCAL)).toEqual(before);
    expect(before.status).toBe("VALID");
  });
});
