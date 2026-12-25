import { describe, expect, test } from "bun:test";
import { RECOMMENDATION_READ_TX_OPTIONS, readOnly } from "../../../modules/application/forecast/recommendation/recommendation.service.js";

// The read snapshot of the Recommendation reads (GET unit, units, history, draft-pos) has an explicit transaction timeout. The
// Prisma default is 5 s, and a large Sheet read (16,800 Prodev units over 12 months) can pass it, so the request would answer 500
// with an expired transaction (T34). The app answers a request after 60 s (`app.ts` `timeout(60000)`): the read stays below it.
const APP_REQUEST_TIMEOUT_MS = 60_000;

describe("the read transaction of the Recommendation reads", () => {
  test("carries an explicit timeout above the Prisma default of 5 s and below the request timeout of the app", () => {
    expect(RECOMMENDATION_READ_TX_OPTIONS.timeout).toBeGreaterThan(5_000);
    expect(RECOMMENDATION_READ_TX_OPTIONS.timeout).toBeLessThan(APP_REQUEST_TIMEOUT_MS);
  });

  test("a read that runs 6 s (slowed with pg_sleep) is not cut by the transaction timeout and stays read-only", async () => {
    const answer = await readOnly(async (tx) => {
      await tx.$queryRaw`SELECT pg_sleep(6)::text`;
      const [row] = await tx.$queryRaw<Array<{ read_only: string }>>`SELECT current_setting('transaction_read_only') AS read_only`;
      return row?.read_only;
    });

    expect(answer).toBe("on");
  }, 30_000);
});
