import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import prisma from "../../../config/prisma.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { finalizeHistory } from "../../../modules/application/forecast/history/history.capture.shared.js";
import {
  cleanupHistoryFixtures,
  ensureForecastSetting,
  HIST_ACTOR,
  HIST_MONTH,
  HIST_YEAR,
  seedForecastRow,
  seedGeneralFg,
  seedRegularRm,
} from "./history.fixtures.js";

let superToken: string;
let noPermToken: string;
let fgReadToken: string;
let rmReadToken: string;
let archiveId: string;
let rmArchiveId: string;

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
  noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: HIST_ACTOR });
  fgReadToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:read"], is_system: false, email: HIST_ACTOR });
  rmReadToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: HIST_ACTOR });
});

beforeEach(async () => {
  await cleanupHistoryFixtures();
  await ensureForecastSetting();
  const fg = await seedGeneralFg("ROUTE");
  await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 111);
  const fgResult = await finalizeHistory(
    prisma,
    { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 },
    HIST_ACTOR,
  );
  archiveId = fgResult.context.archive_id;

  await seedRegularRm("ROUTE");
  const rmResult = await finalizeHistory(
    prisma,
    { scope: "RM", month: HIST_MONTH, year: HIST_YEAR, horizon: 4, poMonths: 3 },
    HIST_ACTOR,
  );
  rmArchiveId = rmResult.context.archive_id;
});
afterEach(cleanupHistoryFixtures);
afterAll(cleanupHistoryFixtures);

describe("history routes", () => {
  test("unauthenticated archive list is 401", async () => {
    const res = await app.request("/api/app/forecast/history");
    expect(res.status).toBe(401);
  });

  test("no forecast read permission is 403", async () => {
    const res = await app.request("/api/app/forecast/history", { headers: auth(noPermToken) });
    expect(res.status).toBe(403);
  });

  test("FG read lists authorized archives and excludes RM scope", async () => {
    const res = await app.request("/api/app/forecast/history", { headers: auth(fgReadToken) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { items: Array<{ archive_id: string; scope: string }> } };
    const ids = body.data.items.map((item) => item.archive_id);
    expect(ids).toContain(archiveId);
    expect(ids).not.toContain(rmArchiveId);
  });

  test("cross-scope archive detail is denied", async () => {
    const res = await app.request(`/api/app/forecast/history/${rmArchiveId}`, {
      headers: auth(fgReadToken),
    });
    expect(res.status).toBe(403);
  });

  test("RM read can access the RM archive rows", async () => {
    const res = await app.request(`/api/app/forecast/history/${rmArchiveId}/rows`, {
      headers: auth(rmReadToken),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { context: { state: string }; items: unknown[] } };
    expect(body.data.context.state).toBe("COMPLETE");
    expect(body.data.items.length).toBeGreaterThanOrEqual(1);
  });

  test("period endpoint reports the captured complete context", async () => {
    const res = await app.request(
      `/api/app/forecast/history/period?scope=FG_GENERAL&month=${HIST_MONTH}&year=${HIST_YEAR}`,
      { headers: auth(fgReadToken) },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { state: string; archive_id: string } };
    expect(body.data.state).toBe("COMPLETE");
    expect(body.data.archive_id).toBe(archiveId);
  });

  test("snapshot CSV export returns a BOM-prefixed attachment", async () => {
    const res = await app.request(`/api/app/forecast/history/${archiveId}/export`, {
      headers: auth(fgReadToken),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
  });

  test("invalid scope in query is rejected", async () => {
    const res = await app.request("/api/app/forecast/history?scope=BAD", {
      headers: auth(superToken),
    });
    expect([400, 422]).toContain(res.status);
  });
});
