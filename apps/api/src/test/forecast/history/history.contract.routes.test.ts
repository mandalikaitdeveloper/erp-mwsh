import { afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { ResponseForecastHistorySchema } from "@erp/shared/forecast/history/history.schema";
import { finalizeHistory } from "../../../modules/application/forecast/history/history.capture.shared.js";
import { cleanupHistoryFixtures, ensureForecastSetting, HIST_ACTOR, HIST_MONTH, HIST_YEAR, seedForecastRow, seedGeneralFg } from "./history.fixtures.js";
let token: string;
beforeAll(async () => { token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:read"], is_system: false, email: HIST_ACTOR }); });
beforeEach(async () => { await cleanupHistoryFixtures(); await ensureForecastSetting(); });
afterEach(cleanupHistoryFixtures);

test("archive detail wire response satisfies canonical FE context schema", async () => {
  const fg = await seedGeneralFg("WIRE");
  await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 100);
  const result = await finalizeHistory(prisma, { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 }, HIST_ACTOR);
  const response = await app.request(`/api/app/forecast/history/${result.context.archive_id}`, { headers: { Authorization: `Bearer ${token}` } });
  expect(response.status).toBe(200);
  const body: { data: unknown } = await response.json();
  expect(ResponseForecastHistorySchema.parse(body.data)).toEqual(result.context);
});
