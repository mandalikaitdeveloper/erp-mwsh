# Outlet view request budget

Scope: GET Sales/BARDAT grid only; current branch, no DB/schema/permission changes.

Expanded before delivery: Sales Safety Stock detail/summary share an additional
30/minute IP budget. Final affected regression: 43 pass, 360 assertions across
7 files; real Redis/PostgreSQL backed up/restored. Safety Stock limiter regression
failed before implementation (7 pass, 1 fail).

## Findings and resolution

Authenticated readers could repeatedly read and validate up to 64 MiB snapshots
and execute master lookups without a route request budget. Both view routes now
reuse the Redis atomic sliding-window limiter, independently capped at 30/minute
per trusted connection IP. Permission checks run first; the limiter precedes query
validation and snapshot work. Excess requests return standard 429 with
`RATE_LIMIT_EXCEEDED`; no extra temporary block. Frontend already has retry:false.

Postman grid requests, UIT checklist and CHANGELOG already existed before this
follow-up. They now describe the request budget and 429 behavior. Browser remains
unverified because the user declined it; the UIT document is a checklist, not a
claim of executed browser testing.

## Remaining limits

No snapshot cache added: permitted requests still reread/validate the file. This
reduces repeated-request risk but does not establish a capacity or load-test
guarantee. Proxy/NAT users share one connection-IP budget; multiple IPs can still
generate aggregate load. Redis availability remains a dependency. No absolute
security guarantee is claimed. K6 skipped, not requested.

## Verification tasks

- [x] RED: new real route regression failed without the limiter (5 pass, 1 fail).
- [x] GREEN: 12 Outlet View tests passed, 143 assertions; real test PostgreSQL/
  Redis were exclusively backed up and restored after each runner.
- [x] Verify upload-only callers retain 403 without consuming the read budget,
  authorized repeated reads receive 429, and Sales/BARDAT budgets are independent.
- [x] API docs, Postman request descriptions, UIT checklist and CHANGELOG updated.
- [x] Final API conventions: zero errors/warnings; architecture: 21 passed;
  typecheck and production build exited 0. Postman JSON/parity passed;
  security scan: zero findings/evidence errors; git diff --check passed.
