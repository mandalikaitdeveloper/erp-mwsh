import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import { listApprovers } from "../../../../modules/application/purchase/po/candidates/candidates.approvers.service.js";
import { listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { cleanupLegacyUnits } from "../../../fixtures/recommendation-units.js";
import { cleanupSignOff, submitUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { bulkWorkOrders, vacuumBulkTables } from "./candidates.bulk.fixture.js";

// L1-R2-F4 (D09): no statement of the legacy read carries one bind parameter per Work Order. PostgreSQL refuses a statement above
// 65535 parameters, so a legacy unit of 70000 open WOs would fail both reads. The periods of this file are in 2041.
const EMAIL = "wosg.legparam@wosg.test";
const BIG = { month: 4, year: 2041 };
const actor: RequestUser = { id: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:candidate-approve", "purchase:po:local:read"], email: EMAIL, is_system: false };

async function cleanup() {
  await cleanupLegacyUnits();
  await cleanupSignOff();
}
beforeEach(cleanup);
afterAll(cleanup);

describe("no statement carries a bind parameter per Work Order", () => {
  useApprovalRelease();

  /**
   * The most bind parameters that one statement of `run` sends. It throws when the spy captured no statement with parameters: a probe that
   * saw nothing would report 0 and pass every limit (R3-F4).
   */
  const maxParameters = async (run: () => Promise<unknown>): Promise<number> => {
    const spy = spyOn(Client.prototype, "query");
    spy.mockClear();
    let counts: number[];
    try {
      await run();
      counts = spy.mock.calls.map(([query]) => {
        const config: unknown = query;
        return typeof config === "object" && config !== null && "values" in config && Array.isArray(config.values) ? config.values.length : 0;
      }).filter((count) => count > 0);
    } finally {
      spy.mockRestore();
    }
    if (counts.length === 0) throw new Error("the probe captured no statement with bind parameters");
    return Math.max(...counts);
  };

  test("the probe fails when it captures nothing (R3-F4)", async () => {
    await expect(maxParameters(async () => undefined)).rejects.toThrow("captured no statement");
  });

  test("Given 1200 open WOs of one legacy Discontinue unit, then the list and the approvers read send at most two ids per shown row in one statement (1050), never one per Work Order of the unit", async () => {
    const ids = await bulkWorkOrders({ count: 1200, prefix: "LSBIG", period: BIG, source: "DISCONTINUE", email: EMAIL });
    await submitUnitsOf([ids[0]!]); // the unit is a legacy unit at DIAJUKAN: every WO of it is visible

    let rows: Awaited<ReturnType<typeof listCandidates>> = [];
    let approvers: Awaited<ReturnType<typeof listApprovers>> | undefined;
    const listMax = await maxParameters(async () => { rows = await listCandidates("LOCAL", BIG, actor); });
    const approversMax = await maxParameters(async () => { approvers = await listApprovers("LOCAL", BIG, actor); });

    expect(rows.length).toBe(500);
    expect(approvers?.units.map((unit) => unit.key)).toEqual(["DISCONTINUE"]);
    // A page is 500 ids and a statement binds them at most twice (1001 measured). Before the fix one statement bound all 1200 (1202 measured).
    expect(listMax).toBeLessThanOrEqual(1050);
    expect(approversMax).toBeLessThanOrEqual(1050);

    await cleanup();
    await vacuumBulkTables();
  }, 180_000);
});
