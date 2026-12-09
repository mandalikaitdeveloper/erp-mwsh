import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { ResponseApproversSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import {
  PERIOD, approve, cleanupSignOff, cleanupUnitFixtures, createItemRm, createRm, createSigner, createWorkOrder, releaseUnitsOf, type SignerFixture,
} from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupActivity, dataOf, getJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);

// AC20, BR15: until S4 the Purchase candidate endpoints read old RM rows only. An item Work Order never shows in Kandidat WO,
// even in a DIRILIS unit, and its approver never shows in the approvers response.
const BASE = "/api/app/purchase/po/candidates";
const QUERY = `month=${PERIOD.month}&year=${PERIOD.year}`;
const READ = ["purchase:po:fragrance:read"];

let reader: SignerFixture;
let approver: SignerFixture;
async function cleanup() {
  await cleanupActivity();
  await cleanupUnitFixtures();
  await cleanupSignOff();
}
beforeEach(async () => {
  await cleanup();
  reader = await createSigner("ReaderI");
  approver = await createSigner("ApproverI", { signature: true });
});
afterAll(cleanup);

const listedIds = async () => (await dataOf<Array<{ work_order_id: number }>>(await getJson(`${BASE}/fragrance?${QUERY}`, await tokenFor(reader, READ)))).map((row) => row.work_order_id).sort();

describe("AC20: an item Work Order is not in Kandidat WO", () => {
  test("an APPROVED item Work Order of a DIRILIS unit is not listed, and an old Work Order of the same bucket still is", async () => {
    const item = await createItemRm("CI1", "FFO");
    const old = await createRm("CI1O", "FFO");
    const itemWo = await approve((await createWorkOrder(item.id, 100)).id, approver);
    const oldWo = await approve((await createWorkOrder(old.id, 50)).id, approver);
    await releaseUnitsOf([itemWo.id]);

    const ids = await listedIds();

    expect(ids).toContain(oldWo.id);
    expect(ids).not.toContain(itemWo.id);
  });

  test("the approvers response names the approver of the old Work Order only, and the unit still counts the item Work Order", async () => {
    const other = await createSigner("ApproverJ", { signature: true });
    const item = await createItemRm("CI2", "FFO");
    const old = await createRm("CI2O", "FFO");
    const itemWo = await approve((await createWorkOrder(item.id, 100)).id, other);
    await approve((await createWorkOrder(old.id, 50)).id, approver);
    await releaseUnitsOf([itemWo.id]);

    const data = ResponseApproversSchema.parse(await dataOf(await getJson(`${BASE}/fragrance/approvers?${QUERY}`, await tokenFor(reader, READ))));

    expect(data.approvers.map((row) => row.email)).toEqual([approver.email]);
    expect(data.units[0]).toMatchObject({ kind: "RM_GROUP", key: "FFO", stage: "DIRILIS", wo_count: 1 });
  });
});
