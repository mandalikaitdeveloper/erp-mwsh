# Exchange Rate Master Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `/api/app/master/exchange-rates` — shared master data module that fetches IDR sell rates (USD, CNY, EUR) from Bank Indonesia SOAP API daily, stores history in `exchange_rate_history` table, and exposes live-rate + force-refresh endpoints for the ERP.

**Architecture:** DB-primary (no Redis cache for rates), BullMQ cron `15 8 * * 1-5` Asia/Jakarta for auto-refresh, stale flag when `fetched_at > 26h`, `convertToIdr()` pure utility for PO module consumption. Spec: `docs/superpowers/specs/2026-06-17-exchange-rate-master-design.md`.

**Tech Stack:** Hono, Prisma v6 (PostgreSQL), BullMQ, fast-xml-parser, Bun, Zod, bun:test

## Global Constraints

- Use `bun` not `node`: `bun test`, `bunx prisma`, `bun run`
- All imports end with `.js` extension (ESM)
- No `any` or `unknown`-lazy types — `backend-type-safety` SOP
- `sendSuccess(c, data, status)` from `src/lib/api.response.ts` for all responses
- `logActivity(c, activity, description)` after every mutation handler — `backend-controller-routes` SOP §D
- `requirePerm(key)` from `src/middleware/permission.ts` for route auth
- `validate("json"|"query", Schema)` from `src/lib/validator.ts` for input validation
- Prisma client: `import prisma from "../../../../config/prisma.js"` (adjust depth per file)
- Test runner: `bun test` — no vitest/jest
- Do NOT mock the database in tests (use live DB)
- Mutations must call `logActivity`; GET handlers must NOT

---

## File Map

**Create:**

```
src/modules/application/master/
  exchange-rate/
    exchange-rate.schema.ts
    exchange-rate.utils.ts
    exchange-rate.worker.ts
    exchange-rate.service.ts
    exchange-rate.controller.ts
    exchange-rate.route.ts
  master.route.ts

src/queues/
  exchange-rate.processor.ts

src/test/master/exchange-rate/
  utils.test.ts
  service.test.ts
  route.test.ts
```

**Modify:**

```
prisma/schema.prisma                          — add ExchangeRateHistory model
src/lib/errors.ts                             — add ServiceUnavailableError (503)
src/lib/permissions.ts                        — add MASTER.EXCHANGE_RATE_REFRESH
src/modules/application/app.routes.ts         — mount masterRoute
src/worker.ts                                 — register exchange-rate processor + bootstrap
```

---

## Task 1: Foundation — Dependency, Errors, Permissions, DB Schema, Schema DTO, Utils

**Files:**

- Install: `fast-xml-parser`
- Modify: `prisma/schema.prisma`
- Modify: `src/lib/errors.ts`
- Modify: `src/lib/permissions.ts`
- Create: `src/modules/application/master/exchange-rate/exchange-rate.schema.ts`
- Create: `src/modules/application/master/exchange-rate/exchange-rate.utils.ts`
- Create: `src/test/master/exchange-rate/utils.test.ts`

**Interfaces:**

- Produces:
    - `ResponseExchangeRateDTO` — used by Task 2, 3, 4
    - `SupportedCurrency` — used by Task 2, 4
    - `convertToIdr(amount, currency, rates)` — exported utility for PO module
    - `ServiceUnavailableError` — used by Task 2
    - permission key `'master:exchange_rate:refresh'` — used by Task 4

- [ ] **Step 1: Install fast-xml-parser**

```bash
bun add fast-xml-parser
```

Expected output: package added to `package.json` + `bun.lockb` updated.

- [ ] **Step 2: Add `ServiceUnavailableError` to `src/lib/errors.ts`**

Append after the last class in the file (after `ImageProcessError`):

```ts
export class ServiceUnavailableError extends AppError {
    constructor(
        message = "Service temporarily unavailable",
        code = "SERVICE_UNAVAILABLE",
    ) {
        super(message, 503, code);
    }
}
```

- [ ] **Step 3: Add `MASTER` permission group to `src/lib/permissions.ts`**

Add after the `SYSTEM` block (before the closing `} as const`):

```ts
  MASTER: {
    EXCHANGE_RATE_REFRESH: {
      key: 'master:exchange_rate:refresh',
      description: 'Force refresh kurs dari Bank Indonesia',
    },
  },
```

The `getAllPermissions()` function already iterates all keys dynamically — no other change needed. The DEVELOPER position in `prisma/seed.ts` uses `getAllPermissions()` so it will automatically include the new key.

- [ ] **Step 4: Add `ExchangeRateHistory` model to `prisma/schema.prisma`**

Append after the last model in the file:

```prisma
model ExchangeRateHistory {
  id         String   @id @default(uuid())
  usd_sell   Decimal  @db.Decimal(12, 2)
  cny_sell   Decimal  @db.Decimal(12, 2)
  eur_sell   Decimal  @db.Decimal(12, 2)
  fetched_at DateTime
  created_at DateTime @default(now())

  @@index([fetched_at(sort: Desc)])
  @@map("exchange_rate_history")
}
```

- [ ] **Step 5: Run migration**

```bash
bunx prisma migrate dev --name add_exchange_rate_history
```

Expected: migration file created, schema applied, Prisma client regenerated.

- [ ] **Step 6: Write failing test for `convertToIdr`**

Create `src/test/master/exchange-rate/utils.test.ts`:

```ts
import { describe, test, expect } from "bun:test";
import { convertToIdr } from "../../../modules/application/master/exchange-rate/exchange-rate.utils.js";

describe("convertToIdr", () => {
    const rates = { USD: 16000, CNY: 2200, EUR: 17500 };

    test("converts USD to IDR", () => {
        expect(convertToIdr(500, "USD", rates)).toBe(8_000_000);
    });

    test("converts CNY to IDR", () => {
        expect(convertToIdr(1000, "CNY", rates)).toBe(2_200_000);
    });

    test("converts EUR to IDR", () => {
        expect(convertToIdr(100, "EUR", rates)).toBe(1_750_000);
    });

    test("rounds fractional result", () => {
        expect(convertToIdr(1, "USD", { USD: 16250.67, CNY: 0, EUR: 0 })).toBe(
            16251,
        );
    });

    test("handles zero amount", () => {
        expect(convertToIdr(0, "USD", rates)).toBe(0);
    });
});
```

- [ ] **Step 7: Run test to confirm it fails**

```bash
bun test src/test/master/exchange-rate/utils.test.ts
```

Expected: `FAIL` — `Cannot find module`.

- [ ] **Step 8: Create `exchange-rate.schema.ts`**

Create `src/modules/application/master/exchange-rate/exchange-rate.schema.ts`:

```ts
import { z } from "zod";

export const ResponseExchangeRateSchema = z.object({
    id: z.string().guid(),
    base: z.literal("IDR"),
    rates: z.object({
        USD: z.number(),
        CNY: z.number(),
        EUR: z.number(),
    }),
    fetched_at: z.coerce.date(),
    stale: z.boolean(),
});

export type ResponseExchangeRateDTO = z.infer<
    typeof ResponseExchangeRateSchema
>;

// Shared type for BI SOAP fetch result — used by service + worker
export type BiRates = {
    usd_sell: number;
    cny_sell: number;
    eur_sell: number;
    fetched_at: Date;
};
```

- [ ] **Step 9: Create `exchange-rate.utils.ts`**

Create `src/modules/application/master/exchange-rate/exchange-rate.utils.ts`:

```ts
export type SupportedCurrency = "USD" | "CNY" | "EUR";

export function convertToIdr(
    amount: number,
    currency: SupportedCurrency,
    rates: Record<SupportedCurrency, number>,
): number {
    return Math.round(amount * rates[currency]);
}
```

- [ ] **Step 10: Run test to confirm it passes**

```bash
bun test src/test/master/exchange-rate/utils.test.ts
```

Expected: `PASS` — 5 tests passing.

- [ ] **Step 11: Type check**

```bash
rtk tsc --noEmit
```

Expected: no errors.

- [ ] **Step 12: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/ src/lib/errors.ts src/lib/permissions.ts \
  src/modules/application/master/exchange-rate/exchange-rate.schema.ts \
  src/modules/application/master/exchange-rate/exchange-rate.utils.ts \
  src/test/master/exchange-rate/utils.test.ts package.json bun.lockb
git commit -m "feat(master/exchange-rate): foundation — schema, utils, DB model, permission key"
```

---

## Task 2: Service Layer

**Files:**

- Create: `src/modules/application/master/exchange-rate/exchange-rate.service.ts`
- Create: `src/test/master/exchange-rate/service.test.ts`

**Interfaces:**

- Consumes:
    - `prisma` from `../../../../config/prisma.js`
    - `ServiceUnavailableError` from `../../../../lib/errors.js`
    - `logger` from `../../../../lib/logger.js`
    - `ResponseExchangeRateDTO` from `./exchange-rate.schema.js`
    - `BiRates` from `./exchange-rate.worker.js` (defined in Task 3 — forward-compatible via type import)
- Produces:
    - `getLatest(): Promise<ResponseExchangeRateDTO>` — used by controller (Task 4)
    - `refresh(fetchFn?: () => Promise<BiRates>): Promise<ResponseExchangeRateDTO>` — used by controller + processor (Task 4)

**Note on `fetchBiRates`:** `exchange-rate.worker.ts` is created in Task 3. The service imports it but Task 2 tests pass a mock `fetchFn` as parameter to `refresh()` — no module import of the worker needed in tests.

- [ ] **Step 1: Write failing service tests**

Create `src/test/master/exchange-rate/service.test.ts`:

```ts
import { describe, test, expect, afterEach } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    getLatest,
    refresh,
} from "../../../modules/application/master/exchange-rate/exchange-rate.service.js";
import { ServiceUnavailableError } from "../../../lib/errors.js";
import type { BiRates } from "../../../modules/application/master/exchange-rate/exchange-rate.schema.js";

const TEST_PREFIX = `svc-test-${Date.now()}`;

const mockBiRates = (): BiRates => ({
    usd_sell: 16000,
    cny_sell: 2200,
    eur_sell: 17500,
    fetched_at: new Date(),
});

afterEach(async () => {
    await prisma.exchangeRateHistory.deleteMany({
        where: {
            fetched_at: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
    });
});

describe("getLatest", () => {
    test("returns DTO with stale:false when fetched_at is recent", async () => {
        await prisma.exchangeRateHistory.create({
            data: {
                usd_sell: 16000,
                cny_sell: 2200,
                eur_sell: 17500,
                fetched_at: new Date(),
            },
        });

        const result = await getLatest();

        expect(result.base).toBe("IDR");
        expect(result.rates.USD).toBe(16000);
        expect(result.rates.CNY).toBe(2200);
        expect(result.rates.EUR).toBe(17500);
        expect(result.stale).toBe(false);
        expect(result.id).toBeTruthy();
    });

    test("returns stale:true when fetched_at is older than 26 hours", async () => {
        const oldDate = new Date(Date.now() - 27 * 60 * 60 * 1000);
        await prisma.exchangeRateHistory.create({
            data: {
                usd_sell: 15500,
                cny_sell: 2100,
                eur_sell: 17000,
                fetched_at: oldDate,
            },
        });

        const result = await getLatest();

        expect(result.stale).toBe(true);
    });

    test("throws ServiceUnavailableError when DB is empty", async () => {
        await prisma.exchangeRateHistory.deleteMany();
        await expect(getLatest()).rejects.toThrow(ServiceUnavailableError);
    });
});

describe("refresh", () => {
    test("inserts new record and returns stale:false on success", async () => {
        const result = await refresh(() => Promise.resolve(mockBiRates()));

        expect(result.stale).toBe(false);
        expect(result.rates.USD).toBe(16000);
        expect(result.rates.CNY).toBe(2200);
        expect(result.rates.EUR).toBe(17500);

        const count = await prisma.exchangeRateHistory.count();
        expect(count).toBeGreaterThan(0);
    });

    test("returns stale data from DB when fetchFn throws", async () => {
        await prisma.exchangeRateHistory.create({
            data: {
                usd_sell: 15000,
                cny_sell: 2100,
                eur_sell: 16800,
                fetched_at: new Date(),
            },
        });

        const result = await refresh(() =>
            Promise.reject(new Error("BI down")),
        );

        expect(result.rates.USD).toBe(15000);
    });

    test("throws ServiceUnavailableError when fetchFn throws and DB is empty", async () => {
        await prisma.exchangeRateHistory.deleteMany();
        await expect(
            refresh(() => Promise.reject(new Error("BI down"))),
        ).rejects.toThrow(ServiceUnavailableError);
    });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
bun test src/test/master/exchange-rate/service.test.ts
```

Expected: `FAIL` — `Cannot find module`.

- [ ] **Step 3: Create `exchange-rate.service.ts`**

Create `src/modules/application/master/exchange-rate/exchange-rate.service.ts`:

```ts
import prisma from "../../../../config/prisma.js";
import { logger } from "../../../../lib/logger.js";
import { ServiceUnavailableError } from "../../../../lib/errors.js";
import type {
    ResponseExchangeRateDTO,
    BiRates,
} from "./exchange-rate.schema.js";

const STALE_THRESHOLD_MS = 26 * 60 * 60 * 1000;

function isStale(fetchedAt: Date): boolean {
    return Date.now() - fetchedAt.getTime() > STALE_THRESHOLD_MS;
}

function mapToDTO(record: {
    id: string;
    usd_sell: { toNumber(): number };
    cny_sell: { toNumber(): number };
    eur_sell: { toNumber(): number };
    fetched_at: Date;
}): ResponseExchangeRateDTO {
    return {
        id: record.id,
        base: "IDR",
        rates: {
            USD: record.usd_sell.toNumber(),
            CNY: record.cny_sell.toNumber(),
            EUR: record.eur_sell.toNumber(),
        },
        fetched_at: record.fetched_at,
        stale: isStale(record.fetched_at),
    };
}

export async function getLatest(): Promise<ResponseExchangeRateDTO> {
    const record = await prisma.exchangeRateHistory.findFirst({
        orderBy: { fetched_at: "desc" },
    });
    if (!record) {
        throw new ServiceUnavailableError(
            "Exchange rate unavailable, please try again later",
        );
    }
    return mapToDTO(record);
}

export async function refresh(
    fetchFn: () => Promise<BiRates> = defaultFetch,
): Promise<ResponseExchangeRateDTO> {
    try {
        const rates = await fetchFn();
        const record = await prisma.exchangeRateHistory.create({ data: rates });
        return mapToDTO(record);
    } catch (err) {
        logger.error("Exchange rate fetch failed, using fallback", {
            error: err,
        });
        const latest = await prisma.exchangeRateHistory.findFirst({
            orderBy: { fetched_at: "desc" },
        });
        if (!latest) {
            throw new ServiceUnavailableError(
                "Exchange rate unavailable, please try again later",
            );
        }
        return mapToDTO(latest);
    }
}

// Lazy import to avoid circular dep issues at load time
async function defaultFetch(): Promise<BiRates> {
    const { fetchBiRates } = await import("./exchange-rate.worker.js");
    return fetchBiRates();
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
bun test src/test/master/exchange-rate/service.test.ts
```

Expected: `PASS` — 6 tests passing.

- [ ] **Step 5: Type check**

```bash
rtk tsc --noEmit
```

Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/modules/application/master/exchange-rate/exchange-rate.service.ts \
  src/test/master/exchange-rate/service.test.ts
git commit -m "feat(master/exchange-rate): service layer — getLatest, refresh, stale detection"
```

---

## Task 3: BI SOAP Worker + BullMQ Processor

**Files:**

- Create: `src/modules/application/master/exchange-rate/exchange-rate.worker.ts`
- Create: `src/queues/exchange-rate.processor.ts`
- Modify: `src/worker.ts`

**Interfaces:**

- Produces:
    - `fetchBiRates(): Promise<BiRates>` — called by service `defaultFetch()`
- Consumes:
    - `refresh()` from service (processor calls it for BullMQ job)

**BI SOAP endpoint:**

```
GET https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursLokal3
    ?mts={USD|CNY|EUR}&startdate={yyyy-mm-dd}&enddate={yyyy-mm-dd}
```

**Expected XML response format** (Microsoft .NET DataSet DiffGram):

```xml
<?xml version="1.0" encoding="utf-8"?>
<DataSet xmlns="http://www.bi.go.id/">
  <diffgr:diffgram xmlns:diffgr="urn:schemas-microsoft-com:xml-diffgram-v1">
    <NewDataSet>
      <Table>
        <mts_kode>USD</mts_kode>
        <kurs_jual>16250.00</kurs_jual>
        <kurs_beli>16050.00</kurs_beli>
        <kurs_tengah>16150.00</kurs_tengah>
      </Table>
    </NewDataSet>
  </diffgr:diffgram>
</DataSet>
```

- [ ] **Step 1: Create `exchange-rate.worker.ts`**

Create `src/modules/application/master/exchange-rate/exchange-rate.worker.ts`:

```ts
import { XMLParser } from "fast-xml-parser";
import { logger } from "../../../../lib/logger.js";
import type { BiRates } from "./exchange-rate.schema.js";

const BI_BASE =
    "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursLokal3";
const parser = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true });

function todayStr(): string {
    return new Date().toISOString().slice(0, 10);
}

async function fetchOneRate(currency: "USD" | "CNY" | "EUR"): Promise<number> {
    const today = todayStr();
    const url = `${BI_BASE}?mts=${currency}&startdate=${today}&enddate=${today}`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`BI SOAP ${currency} HTTP ${res.status}`);

    const xml = await res.text();
    const parsed = parser.parse(xml) as Record<string, unknown>;

    const newDataSet = (parsed?.DataSet as Record<string, unknown>)
        ?.diffgram as Record<string, unknown>;
    const tableData = (newDataSet?.NewDataSet as Record<string, unknown>)
        ?.Table as Record<string, unknown>;
    const table = Array.isArray(tableData) ? tableData[0] : tableData;

    const rate = Number(table?.kurs_jual);
    if (!rate || isNaN(rate)) {
        throw new Error(
            `BI SOAP ${currency}: could not parse kurs_jual from response`,
        );
    }
    return rate;
}

export async function fetchBiRates(): Promise<BiRates> {
    logger.info("Fetching BI exchange rates");

    const [usd_sell, cny_sell, eur_sell] = await Promise.all([
        fetchOneRate("USD"),
        fetchOneRate("CNY"),
        fetchOneRate("EUR"),
    ]);

    logger.info("BI exchange rates fetched", { usd_sell, cny_sell, eur_sell });

    return {
        usd_sell,
        cny_sell,
        eur_sell,
        fetched_at: new Date(),
    };
}
```

- [ ] **Step 2: Create `exchange-rate.processor.ts`**

Create `src/queues/exchange-rate.processor.ts`:

```ts
import { Queue } from "bullmq";
import type { Job, RedisOptions } from "bullmq";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";
import { refresh } from "../modules/application/master/exchange-rate/exchange-rate.service.js";
import prisma from "../config/prisma.js";

const connection: RedisOptions = {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD || undefined,
    db: env.REDIS_DB,
};

export const exchangeRateProcessor = async (_job: Job): Promise<void> => {
    logger.info("Exchange rate refresh job started");
    await refresh();
    logger.info("Exchange rate refresh job completed");
};

export async function bootstrapExchangeRate(): Promise<void> {
    const queue = new Queue("fx-rate-refresh", { connection });

    await queue.add(
        "refresh",
        {},
        {
            repeat: { cron: "15 8 * * 1-5", tz: "Asia/Jakarta" },
            jobId: "fx-rate-refresh-cron",
        },
    );
    logger.info("Exchange rate cron registered: 08:15 WIB weekdays");

    const latest = await prisma.exchangeRateHistory.findFirst({
        orderBy: { fetched_at: "desc" },
    });
    if (!latest) {
        await queue.add("refresh-bootstrap", {});
        logger.info(
            "Exchange rate bootstrap job enqueued (DB empty on cold start)",
        );
    }
}
```

- [ ] **Step 3: Update `src/worker.ts`**

Add import and registrations. Insert after the `exampleProcessor` import line:

```ts
import {
    exchangeRateProcessor,
    bootstrapExchangeRate,
} from "./queues/exchange-rate.processor.js";
```

Insert after `registerQueue('example', exampleProcessor);`:

```ts
registerQueue("fx-rate-refresh", exchangeRateProcessor);
bootstrapExchangeRate().catch((err) =>
    logger.error("Exchange rate bootstrap failed", { error: err.message }),
);
```

- [ ] **Step 4: Type check**

```bash
rtk tsc --noEmit
```

Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/modules/application/master/exchange-rate/exchange-rate.worker.ts \
  src/queues/exchange-rate.processor.ts \
  src/worker.ts
git commit -m "feat(master/exchange-rate): BI SOAP worker + BullMQ processor + cron bootstrap"
```

---

## Task 4: Controller, Routes, Integration Tests (TDD)

**Files:**

- Create: `src/modules/application/master/exchange-rate/exchange-rate.controller.ts`
- Create: `src/modules/application/master/exchange-rate/exchange-rate.route.ts`
- Create: `src/modules/application/master/master.route.ts`
- Modify: `src/modules/application/app.routes.ts`
- Create: `src/test/master/exchange-rate/route.test.ts`

**Interfaces:**

- Consumes:
    - `getLatest()`, `refresh()` from `./exchange-rate.service.js`
    - `sendSuccess` from `../../../../lib/api.response.js`
    - `logActivity` from `../../../../lib/activity-logger.js`
    - `requirePerm` from `../../../../middleware/permission.js`
    - `encryptAccess` + `getAllPermissions` (test only, for token generation)
- Produces:
    - `GET  /api/app/master/exchange-rates` → 200 `ResponseExchangeRateDTO`
    - `POST /api/app/master/exchange-rates/refresh` → 200 `ResponseExchangeRateDTO`

- [ ] **Step 1: Write failing integration tests**

Create `src/test/master/exchange-rate/route.test.ts`:

```ts
import { describe, test, expect, beforeAll, afterAll, mock } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
let superToken: string;
let noPermToken: string;

// Mock fetch for BI SOAP calls in POST /refresh tests
const originalFetch = globalThis.fetch;
const mockFetch = mock(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("bi.go.id")) {
        const xml = `<?xml version="1.0" encoding="utf-8"?>
<DataSet xmlns="http://www.bi.go.id/">
  <diffgr:diffgram xmlns:diffgr="urn:schemas-microsoft-com:xml-diffgram-v1">
    <NewDataSet>
      <Table><mts_kode>USD</mts_kode><kurs_jual>16250</kurs_jual><kurs_beli>16050</kurs_beli></Table>
    </NewDataSet>
  </diffgr:diffgram>
</DataSet>`;
        return new Response(xml, {
            status: 200,
            headers: { "Content-Type": "text/xml" },
        });
    }
    return originalFetch(input);
});

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: "test-admin",
        role: "superadmin",
        perms: ALL_PERMS,
    });
    noPermToken = await encryptAccess({
        sub: "test-staff",
        role: "staff",
        perms: [],
    });

    // Seed one exchange rate record for GET / tests
    await prisma.exchangeRateHistory.create({
        data: {
            usd_sell: 16000,
            cny_sell: 2200,
            eur_sell: 17500,
            fetched_at: new Date(),
        },
    });
});

afterAll(async () => {
    globalThis.fetch = originalFetch;
    await prisma.exchangeRateHistory.deleteMany({
        where: {
            fetched_at: { gte: new Date(Date.now() - 48 * 60 * 60 * 1000) },
        },
    });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("GET /api/app/master/exchange-rates", () => {
    test("200 returns exchange rate DTO", async () => {
        const res = await app.request("/api/app/master/exchange-rates", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: {
                id: string;
                base: string;
                rates: { USD: number; CNY: number; EUR: number };
                stale: boolean;
            };
        };
        expect(body.data.base).toBe("IDR");
        expect(body.data.rates).toHaveProperty("USD");
        expect(body.data.rates).toHaveProperty("CNY");
        expect(body.data.rates).toHaveProperty("EUR");
        expect(typeof body.data.stale).toBe("boolean");
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/master/exchange-rates");
        expect(res.status).toBe(401);
    });
});

describe("POST /api/app/master/exchange-rates/refresh", () => {
    test("403 without permission", async () => {
        const res = await app.request(
            "/api/app/master/exchange-rates/refresh",
            {
                method: "POST",
                headers: auth(noPermToken),
            },
        );
        expect(res.status).toBe(403);
    });

    test("401 without token", async () => {
        const res = await app.request(
            "/api/app/master/exchange-rates/refresh",
            {
                method: "POST",
            },
        );
        expect(res.status).toBe(401);
    });

    test("200 with permission — returns fresh rate", async () => {
        globalThis.fetch = mockFetch;

        const res = await app.request(
            "/api/app/master/exchange-rates/refresh",
            {
                method: "POST",
                headers: auth(superToken),
            },
        );

        globalThis.fetch = originalFetch;

        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: { base: string; stale: boolean; rates: { USD: number } };
        };
        expect(body.data.base).toBe("IDR");
        expect(body.data.stale).toBe(false);
        expect(body.data.rates.USD).toBe(16250);
    });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
bun test src/test/master/exchange-rate/route.test.ts
```

Expected: `FAIL` — route not mounted.

- [ ] **Step 3: Create `exchange-rate.controller.ts`**

Create `src/modules/application/master/exchange-rate/exchange-rate.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as ExchangeRateService from "./exchange-rate.service.js";

export async function getCurrentRateHandler(c: Context) {
    return sendSuccess(c, await ExchangeRateService.getLatest());
}

export async function refreshRateHandler(c: Context) {
    const result = await ExchangeRateService.refresh();
    await logActivity(
        c,
        "CREATE",
        "Force refreshed exchange rate from Bank Indonesia",
    );
    return sendSuccess(c, result);
}
```

- [ ] **Step 4: Create `exchange-rate.route.ts`**

Create `src/modules/application/master/exchange-rate/exchange-rate.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import {
    getCurrentRateHandler,
    refreshRateHandler,
} from "./exchange-rate.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const exchangeRateRoute = new Hono<{ Variables: { user: RequestUser } }>();

exchangeRateRoute.get("/", getCurrentRateHandler);

exchangeRateRoute.post(
    "/refresh",
    requirePerm("master:exchange_rate:refresh"),
    refreshRateHandler,
);

export default exchangeRateRoute;
```

- [ ] **Step 5: Create `master.route.ts`**

Create `src/modules/application/master/master.route.ts`:

```ts
import { Hono } from "hono";
import exchangeRateRoute from "./exchange-rate/exchange-rate.route.js";
import type { RequestUser } from "../../../types/index.js";

const masterRoute = new Hono<{ Variables: { user: RequestUser } }>();

masterRoute.route("/exchange-rates", exchangeRateRoute);

export default masterRoute;
```

- [ ] **Step 6: Update `app.routes.ts` to mount master route**

In `src/modules/application/app.routes.ts`, add the import and route:

```ts
import { Hono } from "hono";
import rbacRoute from "./rbac/rbac.route.js";
import masterRoute from "./master/master.route.js";
import { authenticate } from "../../middleware/auth.js";

const appRoutes = new Hono().use(authenticate);

appRoutes.route("/rbac", rbacRoute);
appRoutes.route("/master", masterRoute);

export default appRoutes;
```

- [ ] **Step 7: Run all exchange-rate tests to confirm they pass**

```bash
bun test src/test/master/exchange-rate/
```

Expected: `PASS` — all tests green (utils + service + route).

- [ ] **Step 8: Run full test suite to check for regressions**

```bash
bun test
```

Expected: all existing tests still pass.

- [ ] **Step 9: Type check**

```bash
rtk tsc --noEmit
```

Expected: no errors.

- [ ] **Step 10: Commit**

```bash
git add src/modules/application/master/ \
  src/test/master/ \
  src/modules/application/app.routes.ts
git commit -m "feat(master/exchange-rate): controller, routes, integration tests — GET+POST endpoints"
```

---

## Post-Implementation Checklist

Run after all 4 tasks complete:

- [ ] `bun test` — all tests green (no regressions)
- [ ] `rtk tsc --noEmit` — zero type errors
- [ ] Verify `GET /api/app/master/exchange-rates` returns 200 with correct shape
- [ ] Verify `POST /api/app/master/exchange-rates/refresh` returns 403 for no-perm token
- [ ] Check `exchange_rate_history` table has records after a refresh call
- [ ] Check `logging_activities` table has a CREATE entry after POST /refresh

---

## References

- Spec: `docs/superpowers/specs/2026-06-17-exchange-rate-master-design.md`
- SOP: `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-testing`
- BI SOAP docs: [wsKursBI Web Service](https://www.bi.go.id/biwebservice/wskursbi.asmx?op=getSubKursLokal3)
- Future consumer: `src/modules/application/purchasing/purchase-order/` via `convertToIdr` + FK to `exchange_rate_history.id`
