# Plan: Table search loading

Date: 2026-11-24 · Branch: `bugfix/table-search-loading` · Tier: Bug · Job: bugfix

## Brief

- Goal: Keep the page and search field usable while a table search fetches results.
- Expected result: Show the fetching indicator inside the table, as requested and specified by [DS-M04](../DESIGN.md).

## Design

- Supplier search commits the debounced term to the URL. The URL change resets pagination.
- The original [Supplier route](<../../apps/web/src/app/(application)/suppliers/index.tsx>) waits for the search query in its loader.
- The [router](../../apps/web/src/router.tsx) displays a page skeleton when the loader waits for 300 ms.
- The scratch probe reproduced that skeleton with a slow response. Non-blocking prefetch kept the input visible and suppressed the page skeleton.
- Let affected list queries handle loading in the table. Keep route guards and URL search behavior.
- Check each affected route for loader dependencies and each table for its loading and error states.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | List routes and tables | Supplier, Fragrance Supplier, RM Stock, QC Incoming, QC Issue, and QC Handover list routes; Supplier and Fragrance list components | `bug-fix`, `frontend-dev-flow`, `frontend-route`, `frontend-testing`, `frontend-ui` | Reproduce a slow search with the UI suite. Check input focus, table loading, and results. Run affected tests and web typecheck. | – |

## Execution Context

- Plan approved: user directed continuation, 2026-11-24
- Execution mode: 1 (after the Plan stop)
- Transport: inline
- Main executor: codex:gpt-6-luna (frontend)
- Code reviewer: Claude Code (Haiku), selected by the user
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=n/a; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Verify | T1 | Codex | `c98ee282c` | Web gate, UI suite, build, and verification greps | 0 | Architecture 10 passed, logic 3677 passed, UI 2721 passed, build passed |

## Record

- Scratch reproduction: page skeleton present during slow search (exit 1).
- Scratch hypothesis check: non-blocking prefetch suppressed the page skeleton (exit 0).

- Final implementation starts list queries without returning their promises to the router.
- Supplier and Fragrance show request failures and retry in the table region.
- Six loader tests check synchronous return and exact query keys. The scratch probe checks the page skeleton.
- Other searchable routes still need their own query and error-state checks.
- Browser verification was not requested.

- Fix commit: `c98ee282c`.
- Security: security-quality: PASS (12 changed files, 1 security scope(s)).
- Review: [Claude Haiku approved the final code](../reviews/2026-11-24-table-search-loading-code-branch-r3.md).
- Lessons: none. The existing FD05 rule and evidence template cover the verification failures.
- Fold due: 68 active lessons.
