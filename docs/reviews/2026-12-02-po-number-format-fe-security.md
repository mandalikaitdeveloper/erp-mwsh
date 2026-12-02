# Frontend security evidence — PO number format

Skill: frontend-security-review
Scope: apps/web
Findings:
1. **Resolved — FQ07, FQ08, FS12:** `apps/web/src/test/purchase/po/components/po-actions.test.tsx:167`, `:231`, and `:412`; `apps/web/src/test/purchase/po/components/amend-drawer.flags.test.tsx:74`; and `apps/web/src/test/purchase/po/components/submit-dialog.integration.test.tsx:107` used outdated outcome expectations or an undefined exchange-rate fixture. The FE gate also found outdated service call expectations. Commit `01c27a6c1` corrected those fixtures and expectations.
2. **Resolved — FQ07, FQ08, FS12:** `apps/web/src/features/purchase/po/components/po-detail-page.tsx:57` unmounted an active editor during a detail refresh. `apps/web/src/features/purchase/po/po-amend-payload.ts:34` depended on an optional request key. The round-one code review also identified stale editor, restore, policy, and coverage gaps. The FE round-one commits correct those paths and add real page tests at `apps/web/src/test/purchase/po/components/po-detail-page.test.tsx:211` and `:255`.

Remediation: Updated tests to use server-shaped errors and a valid exchange-rate fixture. Kept the key and payload across uncertain resends. Preserved the editor during a healthy refresh and scoped recovery to the PO and attempt. The amend body validates independently of the eventual key requirement. Restored forms retain their snapshot and reset after a stale-version reload. Policy and approval queries stop during uncertainty. The dialogs display readable resend errors and pre-send failures. Tests cover real page hand-offs, failed and paused refreshes, permission denial, the number guards, and endpoint order.

Re-review: After `ffb66a87b` restored the pre-existing tracking access and query-key imports, `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exited 0, with 4,255 logic tests passed and two unrelated convention warnings. `bun run --cwd apps/web test:ui src/test/purchase/po` exited 0, with 743 tests passed. `bun run --cwd apps/web test:ui src/test/purchase/tracking` exited 0, with 273 tests passed. `rg -n -e "tracking-scope" apps/web/src/features/purchase/po` exited 1, with no matches as expected. Before this correction, `bun run --cwd apps/web test:logic src/test/purchase/tracking` exited 0, with 323 tests passed; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` exited 0, with no hits; and `bun run check:parity` exited 0, with no errors or warnings. The backend track and post-merge replay-order audit remain pending.
Status: PASS

## Security review

No additional frontend security finding was identified in the reviewed diff. The verification failure above is resolved.

Entry points: `GET /api/app/purchase/po/:slug` reads the PO and `number_series` with the category `read` key. `PATCH /api/app/purchase/po/:slug/amend` uses the category `amend` key. `POST /api/app/purchase/po/:slug/approve` uses the category `approve` key. `POST /api/app/purchase/po/:slug/submit` uses the category `order` key and requires `publish` when approval is off. The dialogs call `useActionPurchaseOrderCommand` and the PO service. Confirm built route guards, service order, and category checks after the BE merge.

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
