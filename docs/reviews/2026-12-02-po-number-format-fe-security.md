# Frontend security evidence — PO number format

Skill: frontend-security-review
Scope: apps/web
Findings:
1. **Verification blocked, resolved in `01c27a6c1`**: the full PO UI suite reported eleven failures from outdated outcome expectations and an undefined exchange-rate fixture. The FE gate also found three outdated service call expectations.

Remediation: Updated the affected tests to use server-shaped errors, the identity guard, the amend key, and confirmed-close and resend behavior. Supplied a valid exchange-rate fixture. Added a regression test that checks the saved body when the version changes during an uncertain attempt. Preserved the existing recovery and unmount assertions.

Re-review: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exited 0, with 4,241 logic tests passed and two unrelated convention warnings. `bun run --cwd apps/web test:ui src/test/purchase/po` exited 0, with 707 tests passed. `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` exited 0, with no hits. `bun run check:parity` exited 0, with no errors or warnings. The backend track and post-merge replay-order audit remain pending.
Status: PASS

## Security review

No additional frontend security finding was identified in the reviewed diff. The verification failure above is resolved.

Entry points: PO detail → amend, approve, or submit dialog → `usePurchaseOrderCommand` → PO service → the corresponding planned backend route. The route permission keys match the existing amend, order, and approve route declarations. Confirm the built service order and category checks after the BE merge.

- The page retains one identity-bound attempt and removes PO data on read denial during that attempt.
- The command slot claims before send. A resend uses the saved key and body. The allowed post-replay codes match the plan's N9 lists.
- The changed service calls use `apiFetch` with the identity guard and lost-answer option. No token storage or auth transport changed.
- Number previews are display data. The request sends the sequence choice; the server owns the stored number.
- No new dependency, HTML injection, user-controlled redirect, upload, or personal data in a URL was introduced.

### Coverage

- Idempotency: not found — reviewed the slot, same-key resend tests, and command-specific post-replay lists; backend transaction proof is pending merge.
- Race conditions: not found — the slot claims synchronously; backend concurrency proof is pending merge.
- N+1: not found — reviewed command service calls and exact transport tests.
- A01 Access control / API1 / API5 / API7: not found — reviewed read guard, action permissions, and planned route keys; tenant isolation is n/a.
- A02 Misconfiguration / API8: n/a — no configuration or server headers changed.
- A03 Supply chain: n/a — no dependency changed.
- A04 Cryptography: n/a — no cryptographic code or credentials changed.
- A05 Injection: not found — React renders text and the change adds no HTML interpolation.
- A06 Insecure design / API6: not found — the server remains authoritative for status, category, number, and actor; verify backend after merge.
- A07 Authentication / API2: not found — identity is read at send; existing auth transport is unchanged.
- A08 Data integrity: not found in the frontend — the server owns the write and replay transaction; verify after merge.
- A09 Logging and alerting: n/a — no logging or alerting changes.
- A10 Exceptional conditions: not found — unconfirmed outcomes remain uncertain and refresh failure is separate from save success.
- API3 Object properties: not found — the change sends shared request DTO fields and no client-selected authority.
- API4 Resource consumption: n/a — no new endpoint or server resource limit.
- API9 Inventory: n/a — no route inventory changed in this FE track.
- API10 Third-party APIs: n/a — no third-party integration changed.

## L230 review

Checked the `ui.md` Elements rows and permission matrix against the FE components. The detail header displays stored and retired numbers and gates the pencil by category amend permission, status, block, series, and attempt. The detail page keeps the slot above read and error branches. The amend sheet supplies date, mode, sequence, preview, validation messages, and the uncertain state. The approve and submit dialogs use the command slot and map conflict codes. The list retains endpoint order and URL sorting. Read, amend, approve, creator/submitter, order-only, order-plus-publish, and other-category rows are represented by the guard and action checks; the backend remains the authority. Browser visual verification was not requested.
