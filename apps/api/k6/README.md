# Backend K6 probes

Install K6 once on macOS with Homebrew:

```sh
brew install k6
k6 version
```

These scripts exercise the purchase approval API against a running local API
configured for the test database. `bun run test:k6:seed-fixtures` forces
`NODE_ENV=test` and refuses any database whose name does not end in `_test`, so
load-test fixtures never appear in the development Purchase Order list.
They are deliberately fixture-driven: the API database must already contain an
approval inbox, a pending-approval PO for the race probe, and an approved PO
line for the receipt probe. Mutation probes refuse non-local hosts and require
`K6_ALLOW_MUTATION=1`.

The inbox probe is the N+1 regression probe. By default it sends 100 requests
(10 requests/second for 10 seconds), fetches a bounded approval page, and
applies a latency budget while checking the response shape. The mutation probes
send 100 concurrent requests by default; override with `K6_RACE_REQUESTS` or
`K6_IDEMPOTENCY_REQUESTS` for a longer run.
SQL query-count assertions remain in the backend integration suite; K6 cannot
observe database query counts through the HTTP boundary.

Examples:

```sh
cd apps/api
K6_BASE_URL=http://localhost:3000 \
K6_APPROVER_EMAIL=... K6_APPROVER_PASSWORD=... \
bun run test:k6:approval-inbox

# Optional short local smoke run
K6_BASE_URL=http://localhost:3000 K6_PROBE_DURATION=5s K6_PROBE_RATE=1 \
K6_APPROVER_EMAIL=... K6_APPROVER_PASSWORD=... \
bun run test:k6:approval-inbox

K6_BASE_URL=http://localhost:3000 K6_ALLOW_MUTATION=1 \
K6_APPROVER_EMAIL=... K6_APPROVER_PASSWORD=... \
K6_PO_SLUG=... K6_PO_VERSION=... \
bun run test:k6:approval-race

K6_BASE_URL=http://localhost:3000 K6_ALLOW_MUTATION=1 \
K6_RECEIVER_EMAIL=... K6_RECEIVER_PASSWORD=... \
K6_PO_SLUG=... K6_PO_VERSION=... K6_WAREHOUSE_SLUG=... K6_PO_ITEM_SLUG=... \
bun run test:k6:receipt-idempotency
```

Credentials and fixture identifiers are environment variables only; do not
commit them or put them in logs. For a local run that is already authenticated,
`K6_ACCESS_TOKEN` may be supplied instead of the email/password pair; this is
useful when the API login rate limiter has been exercised during a load test.
