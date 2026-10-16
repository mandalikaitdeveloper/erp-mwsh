# Performance evidence (k6) — integration outlet stock

- Commit under test: `a0e273e7` (branch `feature/outlet-stock-integration`)
- Date: 2026-10-16. Tool: k6 v2.3.0. Runner: coordinator (Claude), local machine (darwin/arm64).
- Target: local API `bun src/server.ts` on `[::1]:3999`, DB `flamboyan_test`, Redis db 2, `NODE_ENV=test` (integration rate limiter is off in this mode).
- DB pool: `pg` default, 10 connections (`apps/api/src/config/prisma.ts:6`). Prisma interactive transaction `maxWait` default 2 s.
- Synthetic data (removed after the run): 50 outlets × 2,000 FG × 12 months = 1,200,000 outlet rows + 24,000 rows on another location = 1,224,000 `fg_stocks` rows. `qty` from −5 to 54. `ANALYZE` run after insert.
- Approval: user answered yes to "Perlu menjalankan K6 untuk scope ini?" with this scale and these thresholds.

## Query plans (EXPLAIN ANALYZE, one outlet, 24,000 candidate rows)

| Query | Plan | Execution time |
|---|---|---|
| Items, no `fg_codes`, `LIMIT 101` | Bitmap Index Scan on `fg_stocks_period_month_location_id_fg_id_idx` → sort 24,000 rows (quicksort, 2.6 MB) → Unique → Hash Join `finish_goods` | 56.6 ms |
| `last_updated_at` | same index → sort → Unique → Aggregate | 39.2 ms |

Result for the open index item: the existing index is used at 1.2 M rows. The main cost is the sort of all month rows for the outlet (months × FG), not the scan. No new index is needed for this data size.

## Load test 1 — 4 scenarios, ramp 1 → 20 VUs (20 s up, 30 s hold, 10 s down), no think time

| Scenario | Requests | p50 | p95 | p99 | max | Threshold p95 < 300 ms |
|---|---|---|---|---|---|---|
| `list` (`take=100`) | — | 262 ms | 531 ms | 2.69 s | 4.36 s | FAIL |
| `walk` (`take=500`, follow `next_cursor`, ~4 pages) | — | 2.01 s | 6.50 s | 8.02 s | 8.60 s | FAIL |
| `fg5` (5 FG codes) | — | 125 ms | 169 ms | 1.86 s | 3.59 s | PASS |
| `fg100` (100 FG codes, 100 items checked) | — | 143 ms | 187 ms | 230 ms | 334 ms | PASS |

Total 16,314 requests (~64 req/s). `http_req_failed` 0.92 % (151). All 151 failures are HTTP 500 after ~2,000 ms ("Unhandled Exception" in the server log): the interactive transaction could not get a pool connection within `maxWait` (2 s). This is risk S1 from the backend security evidence (accepted as Low), now observed.

An earlier run had 100 % connection errors because the server listened only on `[::1]` and k6 resolved `localhost` to `127.0.0.1`. That run is invalid and not used.

## Load test 2 — baseline, `list` only, constant VUs, 20 s each

| VUs | Throughput | p50 | p95 | max | Failed |
|---|---|---|---|---|---|
| 1 | ~14 req/s | 71 ms | 76 ms | 110 ms | 0 |
| 5 | ~57 req/s | 88 ms | 100 ms | 135 ms | 0 |
| 10 | ~83 req/s | 118 ms | 149 ms | 267 ms | 0 |

## Reading

- Up to 10 concurrent requests (= pool size) the endpoint is fast and has no error: p95 ≤ 149 ms at ~83 req/s.
- Above the pool size, requests wait for a connection. Each request holds one connection for 4 statements inside the transaction. After 2 s of waiting, Prisma fails and the client gets a generic 500.
- The pool is shared with the whole API. Heavy stock traffic can delay other modules, and other modules can make stock requests fail.
- The production rate limit is 600 requests per minute per client (10 req/s). One client cannot reach this load; several clients together, or `walk` loops without pauses, can.

## Scripts

k6 script (`outlet-stock.k6.js`):

```js
// k6 load test — GET /api/integration/v1/outlets/{code}/stock on local API (:3999, flamboyan_test, synthetic data).
import http from "k6/http";
import { check } from "k6";

const BASE = __ENV.BASE_URL || "http://localhost:3999/api/integration/v1";
const KEY = __ENV.ERP_API_KEY;
const headers = { Authorization: `Bearer ${KEY}` };
const outlet = () => `PERF-OUT-${String(1 + Math.floor(Math.random() * 50)).padStart(2, "0")}`;
const fg = () => `PERF-FG-${String(1 + Math.floor(Math.random() * 2000)).padStart(4, "0")}`;
const uniqueFg = (n) => { const s = new Set(); while (s.size < n) s.add(fg()); return [...s].join(","); };
const stages = [{ duration: "20s", target: 20 }, { duration: "30s", target: 20 }, { duration: "10s", target: 0 }];
const scenario = (exec, startTime) => ({ executor: "ramping-vus", exec, startVUs: 1, stages, startTime, gracefulRampDown: "5s", tags: { scenario: exec } });

export const options = {
  scenarios: {
    list: scenario("list", "0s"),
    walk: scenario("walk", "65s"),
    fg5: scenario("fg5", "130s"),
    fg100: scenario("fg100", "195s"),
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{scenario:list}": ["p(95)<300"],
    "http_req_duration{scenario:walk}": ["p(95)<300"],
    "http_req_duration{scenario:fg5}": ["p(95)<300"],
    "http_req_duration{scenario:fg100}": ["p(95)<300"],
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};

const ok = (res) => check(res, { "status 200": (r) => r.status === 200 });

export function list() { ok(http.get(`${BASE}/outlets/${outlet()}/stock?take=100`, { headers })); }
export function walk() {
  const code = outlet(); let cursor = null; let pages = 0;
  do {
    const res = http.get(`${BASE}/outlets/${code}/stock?take=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { headers });
    if (!ok(res)) return;
    cursor = res.json("data.next_cursor"); pages++;
  } while (cursor && pages < 10);
}
export function fg5() { ok(http.get(`${BASE}/outlets/${outlet()}/stock?fg_codes=${uniqueFg(5)}`, { headers })); }
export function fg100() {
  const res = http.get(`${BASE}/outlets/${outlet()}/stock?fg_codes=${uniqueFg(100)}`, { headers });
  ok(res); check(res, { "100 items": (r) => r.status === 200 && r.json("data.items").length === 100 });
}
```

## Rerun after the #134 fix (503 + Retry-After)

- Commit under test: `c5334f33` (BE fix). Same data (1,224,000 rows, reseeded and removed again), same scenarios and thresholds. The script adds checks: no 500; every 503 has `Retry-After: 1` and `code` `INTEGRATION_BUSY`.

| Metric (20 VUs) | Before fix (`a0e273e7`) | After fix (`c5334f33`) |
|---|---|---|
| HTTP 500 / "Unhandled Exception" | 151 | 0 |
| HTTP 503 | 0 | 55 (all with `Retry-After: 1`, `INTEGRATION_BUSY`) |
| `http_req_failed` | 0.92 % | 0.23 % |
| Throughput | ~64 req/s | ~88 req/s |
| `list` p50 / p95 | 262 ms / 531 ms | 316 ms / 1.92 s |
| `walk` p50 / p95 | 2.01 s / 6.50 s | 298 ms / 533 ms |
| `fg5` p95 | 169 ms | 146 ms |
| `fg100` p95 | 187 ms | 165 ms |

Reading: the fix changes the failure from a generic 500 to a retryable 503 with `Retry-After`. It does not add capacity. Above the pool size (10), latency still depends on the queue, so `list` and `walk` stay above the 300 ms p95 threshold at 20 VUs. Spread between the two runs comes from queueing, not from a query change. Up to 10 concurrent requests the baseline (p95 ≤ 149 ms, 0 errors) still applies.
