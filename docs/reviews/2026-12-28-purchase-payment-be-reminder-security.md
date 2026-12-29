# Security review: be-reminder track of purchase-payment (T18–T21, self-review T22)

Date: 2026-12-28
Branch: feature/purchase-payment-be-reminder
Plan: docs/plans/2026-12-28-purchase-payment.md (T22)
Position: BE (Orca worker, task `task_8356c4bc1364`; this run is the `self-review BE (be-reminder)`)
Reviewer: claude:claude-sonnet-5-5, the model that also built the track. A self-review never closes the CODE gate; the
orchestrator hands the track to the cross-family CODE review.
Range: `207bbd2262..142669e228` (the T9 records commit to the T21 commit).
Commits: T18 `b8f16a34f3`, T19 `288f8ac574`, T20 `a7bb4e90c3`, T21 `142669e228`.

Scope: be-reminder track: queue, worker, job service, notifyAccountsBatch (T18-T21): apps/api/src/modules/application/purchase/payment/reminder/, apps/api/src/lib/notification.ts, apps/api/src/config/queue.ts, apps/api/src/worker.ts, apps/api/src/test/setup.ts
Skill: backend-security-review
Findings: 1 (Low, 🟡 should fix): `apps/api/src/modules/application/purchase/payment/reminder/payment-reminder.service.ts:55-84` (`readCandidatePage`). The CTE `numbered` computes `ROW_NUMBER()` over all terms of every listed PO. Each page of 500 runs the query again, so one daily run reads all listed terms once per page (S22, D09). Severity count: High 0, Medium 0, Low 1.
Disposition: accepted and fixed (orchestrator accepted the finding; fix in `94a4a00843`). The `numbered` CTE now holds `t."po_id" >= <after.po_id>` (the keyset prunes the POs of earlier pages; the outer `(po_id, id) >` filter stays) and `t."po_id" IN (<POs with a candidate term>)`. `term_number` still counts all terms of each kept PO by `sort_order`.
Remediation: applied in `94a4a00843`. A new test case proves `term_number` for a PO whose first term is paid, split over pages (`pageSize: 1`); a mutation that filtered unpaid terms inside the CTE made it fail, and the restored code passed. Original proposal: limit the `numbered` CTE to POs that hold at least one candidate term: `WHERE t."po_id" IN (SELECT t2."po_id" FROM "purchase_order_payment_terms" t2 WHERE t2."amount" > t2."paid_amount" AND t2."due_date" <= <today> + 7)`, or read the candidate PO ids once per run and pass each page's PO ids. The keyset order stays `(po_id, id)`. The service test (16 cases, paging with `pageSize: 1`) covers the change. Volume is not measured; the plan asks for `EXPLAIN ANALYZE` on a production-size clone (data.md → Reads), so the orchestrator may also reject the finding with that evidence.
Re-review: after the fix, code at `94a4a00843`. Service test 17 pass (16 old cases unchanged, 1 new), job test 10 pass, `check:conventions` 0 error, `typecheck` exit 0. The change adds two bound parameters (`after.po_id`, the day) to the tagged `Prisma.sql`; no new route, key, or dependency. The scan of this line is the last `Re-review:` line below.
Re-review: the source is the source of `142669e228` (T21); no production change after it. `bun run check:security -- --base 207bbd2262 --head HEAD` (the track range `207bbd2262..3e8441ec85`): exit 0, `security-quality: PASS (13 changed files, 1 security scope(s))`. The range from the PR base `6649d73614` also holds the FE upload change of T8, which needs its own frontend evidence file; that scan says `Evidence is missing frontend-security-review` and belongs to the FE track.

PU5 QA Q2 fix: `readCandidatePage` adds `AND NOT EXISTS (SELECT 1 FROM "purchase_order_items" i WHERE i."po_id" = po."id" AND i."item_id" IS NULL)` to the `numbered` CTE, so the job writes no reminder for a PO with an old `rm_id` line (po BR3). The clause is a fixed tagged-template text with no new bound value; no route, key, or dependency change.

Re-review: Q2 fix at `618c30eb39`. `bun run check:security -- --base "$(git merge-base origin/staging HEAD)" --head HEAD` printed `security-quality: PASS (129 changed files, 2 security scope(s))`. Service test 18 pass (17 old cases unchanged, 1 new); `./src/test/purchase/payment/` 105 pass; `typecheck` exit 0; `check:conventions` 0 error.
Status: PASS

Status rule: PASS means no high or medium finding is open. The one finding was Low and is fixed in `94a4a00843`: no finding
is open.

## Entry points reviewed

No HTTP route changed. The track adds one repeatable BullMQ job, a service function, a library function, and a migration
test. No permission key, no route, no controller, and no schema file in `apps/api/src/` changed.

| Entry point | File | Reached by |
|---|---|---|
| Daily job `purchase-payment-reminder` | `payment-reminder.queue.ts`, `payment-reminder.worker.ts` | the worker process only (`src/worker.ts`); the API process never imports the worker (J01) |
| `runPaymentReminders` | `payment-reminder.service.ts` | the worker processor; tests |
| `notifyAccountsBatch` | `src/lib/notification.ts` | `payment-reminder.service.ts` |

## Checklist

1. Authorization (S01, S05): n/a for routes, none added. The reminder recipients are the access decision (BR15): an active
   account whose role holds `purchase:payment:read` and the read key of the PO category (`REQUIRED_KEYS_BY_CATEGORY`, keys
   from `PERMISSIONS`, no raw string). `findRecipients` uses `hasEvery` on the role permissions, so a system position alone gets
   no row (L625). A suspended account and a soft-deleted user get none. Tests: `notification.batch.test.ts` (system, suspended,
   deleted, payment-only, PO-only), `payment-reminder.service.test.ts` AC23 (P4, P5). A category with no key list throws, so an
   empty list never turns into "every account" (`notification.batch.test.ts`, last case).
   Dependency: the bell read filter that hides reminder rows from an account that lost the keys later is the be-notify track
   (T24+, notification BR31). This track writes the rows only.
2. SQL (D04, D05, D09): two raw statements, both `Prisma.sql` tagged templates. The status list goes through `Prisma.join`.
   The `unnest` arrays, the keyset values, the day, and the limit are bound parameters; the day comes from `jakartaDay(now)`,
   not from user text. No `$queryRawUnsafe`. No `await` per row: the awaits are per page (500 rows) and per 500-row insert
   chunk. `notifyAccountsBatch` runs one recipient query per category with `Promise.all` (at most 3), then one `createMany`
   per 500 rows.
3. Input (J04, J06): the job payload is `z.strictObject({})`, parsed before the lock and before any work. A payload with a key,
   or `null`, throws (`payment-reminder.job.test.ts`). The job has no user input: it reads the database and the clock.
4. Job lock and retries (J03, J05, J09): fixed `jobId` `purchase-payment-reminder-cron`, repeat `0 8 * * *` with
   `tz: "Asia/Jakarta"`, `attempts: 3`, exponential backoff 60 s, retention of finished and failed jobs, concurrency 1,
   `lockDuration` 600 s. The Redis lock `SET purchase-payment-reminder <token> EX 1800 NX` is released by
   compare-and-delete in `finally`; a run whose lock expired never deletes the next run's lock (tested). A run that does not
   get the lock returns `skipped` and leaves the other lock alone (tested). A failed run frees the lock so the retry starts
   (tested). A failed run after the last retry loses nothing: BR14 sends the latest reached stage at the next run.
5. Fraud and integrity (S10–S14, D12–D14): the job takes no client value. The amount, the remaining, the term number, the
   category, and `missing_invoice` come from the database at run time. Idempotency (S11 analog for a job): the unique key
   `(po_id, term_slug, due_date, offset_days)` with `ON CONFLICT DO NOTHING RETURNING` writes an event once; the unique key
   `(account_id, reminder_id)` with `skipDuplicates` writes a bell row once; the composite FK `(reminder_id, po_id)` ties the
   row to its PO (D13). Tests: AC14 (same day twice), AB3 (two runs in parallel), `notification.batch.test.ts` (repeat and
   parallel). Reminder rows are never updated or deleted by the app (S17); only the test reset deletes them (T18).
   One transaction per page (D03): the events and their bell rows commit or roll back together, so a retry writes them once.
6. Data exposure (H04, E04, S03): the reminder row and the bell row hold ids, a snapshot amount, a currency, a flag, and a
   category. No password, token, or personal data. The job logs one `logger.info` line with the day and three counts: no
   user text, no account id, no amount.
7. Configuration (S04, S07): no new environment variable, no secret, no dependency. `QUEUES.PURCHASE_PAYMENT_REMINDER` is one
   new constant. The worker file imports `zod` and `bullmq`, both already used.
8. Resource use (S22, D10): the candidate read has a hard `LIMIT` of 500 per page and a fixed order. The page transaction has
   `maxWait` 10 s and `timeout` 60 s, outside any request path. See the Low finding for the repeated window read.
9. Organization scope (S09): the change adds no tenant boundary and claims no isolation.
10. Test reset (T18, L144): `setup.ts` deletes the reminders after the notifications and before the PO. `setup.reset.test.ts`
    has a case. The migration test runs the three real migration SQL files on a scratch schema and passed a mutation check.

## Abuse-case walk

No mutating endpoint is in scope. The job takes no request.

| Question | Answer |
|---|---|
| 1 tamper (client sends a price, amount, owner, status) | n/a: no client input; the payload is `{}` and strict |
| 2 repeat or 10 in parallel | one effect: unique keys plus `ON CONFLICT DO NOTHING` and `skipDuplicates` (AC14, AB3) |
| 3 low-privilege actor | n/a: no route. A low-privilege account is no recipient (AC23) |
| 4 other scope | n/a: no id or slug input |
| 5 negative, zero, huge amount | the term filter `amount > paid_amount` and the `remaining_amount > 0` CHECK keep a zero or negative remaining out |
| 6 posted record | n/a: the job writes only its own reminder rows and bell rows; it changes no term, payment, or PO |
| 7 CSV or file input | n/a |

## Coverage (owasp.md)

- Idempotency: found, covered: job-level analog. Unique keys of the reminder and the bell row, `ON CONFLICT DO NOTHING`,
  `skipDuplicates`, Redis lock; tests AC14, AB3, `notification.batch.test.ts`. No `idempotency_key` (no request).
- Race conditions: found, covered: two parallel runs (AB3), parallel `notifyAccountsBatch` calls; the DB unique keys are the
  backstop when the lock expires. No check-then-act in the service.
- N+1: checked, none: awaits are per page and per chunk; one recipient query per category; the batch test counts 2
  `findMany` and 1 `createMany` for 7 events in 2 categories.
- A01 Broken Access Control: checked, none: no route; recipients need two explicit keys; a system position alone is none.
- A02 Security Misconfiguration: n/a: no CORS, header, or route change.
- A03 Supply Chain: n/a: no dependency change.
- A04 Cryptographic Failures: n/a.
- A05 Injection: checked, none: tagged `Prisma.sql`, bound arrays, no user text.
- A06 Insecure Design: checked, none: fixed schedule, server-computed values, DB constraints (data.md CHECKs, unique keys,
  composite FK).
- A07 Authentication Failures: n/a: no auth path.
- A08 Software or Data Integrity: checked: one transaction per page; no outbox (J02): a bell row is written in the same
  transaction as its event, and a missed day is repaired by the next run (BR14). The job writes no activity log (BR16).
- A09 Logging and Alerting: checked: one info line with counts, no user data. The worker failure goes through
  `attachWorkerLogging`. Alerting on a failed run: no rule exists (gap, as for the other jobs).
- A10 Mishandling of Exceptional Conditions: checked: a missing key list throws before any write; a failed page rolls back;
  the lock is freed in `finally`; the retry is bounded (3).
- API1–API3, API5: n/a: no route.
- API4 Unrestricted Resource Consumption: found, Low, fixed in `94a4a00843`: the window read is pruned by the keyset and by
  candidate POs (see Findings).
- API6 Sensitive Business Flows: n/a.
- API7 SSRF, API10 Unsafe Consumption: n/a: no outbound call.
- API8 Misconfiguration: n/a.
- API9 Inventory: n/a: no route, no integration route.

## Checked, no issue

- Authorization and recipients: BR15 keys, `hasEvery`, system position, suspended, deleted user, empty key list.
- SQL and N+1: tagged templates, bound arrays, per-page awaits, batch call counts.
- Job: strict payload, fixed jobId, `tz`, attempts and backoff, lock compare-and-delete, concurrency 1.
- Integrity: unique keys, composite FK, CHECKs proved by the migration test, parallel run test.
- Business rules: BR11 (migration CHECKs, T18), BR12, BR13, BR14, BR15, BR21 each have a test in the track
  (`purchase-payment.migration.test.ts`, `payment-reminder.service.test.ts`, `payment-reminder.job.test.ts`,
  `notification.batch.test.ts`).
