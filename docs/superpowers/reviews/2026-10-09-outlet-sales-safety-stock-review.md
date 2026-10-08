# Outlet Sales Safety Stock — Security and Code Review

Date: 2026-10-09. Scope: commits `9a1cf3c7`..`a6eeb789` (shared contract, API, web page, docs) and the review fixes in this file's commit.

## Security

| # | Area | Result |
| --- | --- | --- |
| S1 | Authentication | OK. Outlet routes mount under `appRoutes` with `authenticate` and `requireActive`. Anonymous requests return 401 (tested). |
| S2 | Authorization | OK. Both endpoints use `requirePerm("outlet:sales:read")` before validation. Upload-only and BARDAT-read users get 403 (tested). |
| S3 | Path construction | OK. Path segments come from validated integers (`year` 2000–2100, `month` 1–12) and fixed constants. No user string reaches a filesystem path. |
| S4 | Error disclosure | OK. Storage integrity failures return 502 with no path or stack (tested). Responses send `Cache-Control: no-store`. |
| S5 | Injection | OK. Database access is Prisma with parameterized `in` lists. Search runs in memory on already-loaded strings. |
| S6 | Client storage | OK. `localStorage` is parsed through the shared schema; invalid values fall back to defaults. The server never reads it, and the URL overrides it. |
| S7 | XSS | OK. All values render through React text nodes. No raw HTML is used. |
| S8 | Resource use | **Mitigated.** Detail/summary share a Redis atomic sliding window of 30 requests/minute per trusted connection IP, after permission checks and before file reads. Excess returns 429. No cache; authorized requests still read up to three 64 MiB files. Proxy/NAT shares budget; aggregate multi-IP load remains. No capacity guarantee or load test. |

## Code

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| C1 | Text filter inputs kept a stale draft after a URL change (for example after Reset), so the field showed a value that was no longer applied. | Medium | **Fixed**: the draft follows the URL value. |
| C2 | Detail endpoint accepted a summary-only sort key, sorted by product, but echoed the key. The web client then rejected the response as invalid (502), so a manual URL caused a false error. | Medium | **Fixed**: per-endpoint sort key lists live in the shared contract; the server echo and the client comparison both drop keys that belong to the other endpoint. Regression tests added on both sides. |
| C3 | Periods without a file reported `incomplete: false` for future weeks, which contradicts the spec's rule. | Low | **Fixed**: the same rule applies to empty periods. |
| C4 | `detail` and `summary` duplicate the response assembly and the `echoQuery` logic. | Low | Open. Acceptable for stage 1; consolidate if stage 2 adds a third view. |
| C5 | UI components have no unit tests. Policy allows this for presentation; visual behavior is unverified because the browser check was skipped. | Info | Open (browser check). |
| C6 | `MIN_ACTIVE_WEEKS = 3` is a provisional threshold. | Info | Open (business decision). |

## Verification after fixes

- API: `src/test/outlet` 108 pass (before C3), then `safety-stock` and `view` 41 pass after C3. Typecheck exit 0.
- Shared: safety-stock contract 9 pass; `bun run check` exit 0.
- Web: `bun run check` exit 0; `src/test/outlet` 79 pass.
- Test database restored from backup after every DB runner. Lease recorded in the scratchpad.
- Request-budget follow-up: RED reproduced missing limit; GREEN Safety Stock/grid
  43 pass, 360 assertions. Real Redis tests verify shared detail/summary budget,
  permission ordering and grid kind isolation; PostgreSQL/Redis restored.
