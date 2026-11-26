# CODE review branch r1 — po-number-six-digits

- Reviewed SHA: 729a68dfb (diff 3aa2fd714..729a68dfb -- apps packages; docs read in the worktree)
- Reviewer: codex:gpt-6-luna, effort medium (Orca worker, detached review worktree, dispatch ctx_e28020840321)
- Builders: opencode:9inf/deepseek-v4.1-flash-1017 (contract, be), claude:haiku (fe); records: claude-opus-5-5
- Run worktrees `git status --short` after: clean

## Reply

Verdict: APPROVED
Summary: [Certain] I reviewed the whole branch at 729a68dfb against the requested docs, tests, migration, rules, and prior evidence. I found no code or records issue requiring revision. I did not change files or run commands that write to the repository.

Findings:
- none

Coverage: Whole branch diff from 3aa2fd714 to 729a68dfb; migration SQL and Prisma schema; shared schemas and tests; changed API/FE code and tests; all BR1–BR9, AC1–AC20, AB1–AB4 mapped in docs/modules/purchase/po-number-six-digits/README.md to test coverage; module README/data/api/flow/ui, po-number-edit README/API updates, plan and ledger; prior BE/FE CODE reviews and security evidence; parity log; backend/frontend rule indexes, code-review skills and OWASP checklist. Route review confirmed amend uses requireAnyPerm and validate(param/json), and approve/submit retain their permission gates. Migration review confirmed the CHECK drop/add is one ALTER TABLE statement; the backfill updates only po_number_sort while the registry trigger is UPDATE OF po_number; both lock order and advisory-lock equivalent-number guard agree with data.md. The new sort trigger computes a same-width key for legacy and current numbers, and list, search, line-list, and RM forecast paths use it. Module docs and po-number-edit rows agree with implementation. Integrity classes: idempotency — existing amend expected_version and approval idempotency behavior reviewed; no new idempotent mutation contract; race conditions — sequence row then advisory lock, backed by trigger and parallel tests; N+1 — new amend lookups are bounded per request and sort paths add no per-row query.

### Coverage (owasp.md)
- Idempotency: not found — no missing idempotency control introduced; existing expected_version/approval controls reviewed.
- Race conditions: not found — reviewed fixed lock order, trigger guard, route and SQL parallel tests.
- N+1: not found — reviewed bounded amend lookups and list/forecast query paths.
- A01 Access control / API1 / API5 / API7: not found — existing permission and scope gates hold; no user URL fetch; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: not found — no config, CORS, header, or exposure change.
- A03 Supply chain: n/a — no dependency changes.
- A04 Cryptography: n/a — no cryptographic code changed.
- A05 Injection: not found — tagged SQL, validated inputs, fixed sort selection; no unsafe SQL found in reviewed diff.
- A06 Insecure design / API6: not found — reviewed abuse cases and bounded manual number behavior.
- A07 Authentication / API2: n/a — no authentication code change.
- A08 Data integrity: not found — reviewed sequence CHECK, registry uniqueness, equivalent-number trigger, and transaction guards.
- A09 Logging and alerting: not found — existing amend activity history remains; no new user-controlled log string; alerting unchanged.
- A10 Exceptional conditions: not found — collision is mapped to fixed 409; unexpected errors remain on shared handler path.
- API3 Object properties: not found — sort key remains internal and DTO mapping excludes it.
- API4 Resource consumption: not found — no new unbounded requests or loops; existing request/list bounds remain.
- API9 Inventory: n/a — no route added, removed, or renamed.
- API10 Third-party APIs: n/a — no outbound API consumption changed.

Limitations: I did not rerun tests, builds, or gates per instruction; I relied on the provided gate results and inspected parity output. I did not perform browser/visual verification; the relevant UI change is limited to the input and has prior FE review evidence.