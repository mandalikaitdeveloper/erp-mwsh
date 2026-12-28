import { describe, expect, test } from "bun:test";
import { RECOMMENDATION_READ_STATEMENT_TIMEOUT_MS, RECOMMENDATION_READ_TX_OPTIONS, readOnly } from "../../../modules/application/forecast/recommendation/recommendation.service.js";

// The read snapshot of the Recommendation reads (GET unit, units, history, draft-pos) has an explicit transaction timeout. The
// Prisma default is 5 s, and a large Sheet read (16,800 Prodev units over 12 months) can pass it, so the request would answer 500
// with an expired transaction (T34). The app answers a request after 60 s (`app.ts` `timeout(60000)`): the read stays below it.
const APP_REQUEST_TIMEOUT_MS = 60_000;

describe("the read transaction of the Recommendation reads", () => {
  test("carries an explicit timeout above the Prisma default of 5 s and below the request timeout of the app", () => {
    expect(RECOMMENDATION_READ_TX_OPTIONS.timeout).toBeGreaterThan(5_000);
    expect(RECOMMENDATION_READ_TX_OPTIONS.timeout).toBeLessThan(APP_REQUEST_TIMEOUT_MS);
  });

  test("R4-F1: the time budget is the connection wait (5 s) + the transaction timeout (45 s) + the statement timeout (10 s) = the request timeout of the app (60 s)", () => {
    expect(RECOMMENDATION_READ_TX_OPTIONS).toMatchObject({ maxWait: 5_000, timeout: 45_000 });
    expect(RECOMMENDATION_READ_STATEMENT_TIMEOUT_MS).toBe(10_000);
    expect(RECOMMENDATION_READ_TX_OPTIONS.maxWait + RECOMMENDATION_READ_TX_OPTIONS.timeout + RECOMMENDATION_READ_STATEMENT_TIMEOUT_MS).toBeLessThanOrEqual(APP_REQUEST_TIMEOUT_MS);
  });

  test("R3-F2: the statement timeout of the read transaction is 10 s", async () => {
    const seen = await readOnly(async (tx) => {
      const [row] = await tx.$queryRaw<Array<{ value: string }>>`SELECT current_setting('statement_timeout') AS value`;
      return row?.value;
    });

    expect(seen).toBe("10s");
  });

  test("R3-F2, R4-F2: a statement that runs longer than 10 s is cancelled by PostgreSQL (statement timeout, 57014)", async () => {
    const outcome = await readOnly((tx) => tx.$queryRaw`SELECT pg_sleep(12)::text`).then(() => "done", (error: unknown) => String((error as { message?: string }).message ?? error));

    expect(outcome).toMatch(/statement timeout|57014|canceling statement/i);
  }, 30_000);

  test("a read that runs 6 s (slowed with pg_sleep) is not cut by the transaction timeout and stays read-only", async () => {
    const answer = await readOnly(async (tx) => {
      await tx.$queryRaw`SELECT pg_sleep(6)::text`;
      const [row] = await tx.$queryRaw<Array<{ read_only: string }>>`SELECT current_setting('transaction_read_only') AS read_only`;
      return row?.read_only;
    });

    expect(answer).toBe("on");
  }, 30_000);
});
