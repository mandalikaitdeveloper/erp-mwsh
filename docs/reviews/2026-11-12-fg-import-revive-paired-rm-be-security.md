# Security review: fg-import-revive-paired-rm (be)

Reviewed commit: `55453d7f` (diff `4e59151b..55453d7f`)
Reviewer: Claude Code (claude-opus-5.5), the building session
Scope: apps/api (`inventory/fg/import/bulk/bulk.upsert.ts`, `inventory/fg/import/queue/import.worker.ts`, `src/test/inventory/fg/import/import.worker.test.ts`)
Skill: backend-security-review

Routes reviewed: 4, all in `inventory/fg/import/import.route.ts`, none changed: `POST /preview` (`inventory:fg:write`), `GET /preview/:id` (`inventory:fg:read`), `POST /execute` (`inventory:fg:write` + `inventory:fg-forecast:write`), `GET /status/:id` (`inventory:fg:read`). The change adds no route and no request field. It changes only the worker that `POST /execute` enqueues.

Business rules: T7 (new) maps to the six tests in `describe("FG import revive with the paired RM (T7)")`. T3 (live FG keeps a trashed RM) and P12 (unit guard) have one test each in the same block.

## Findings

### 🔴 Must fix

None.

### 🟡 Should fix

1. **`import.worker.ts:137` — the RM restore by import is not in the activity log (S14, A09), low.**
   The execute controller logs the request before the job runs (`import.controller.ts:28`). The FG restore endpoint names the RM in its log (`fg.service.ts`, README api.md "activity log"). The import names the RM only in the job result `warnings`. The FG revive by import has the same gap today. Disposition: **accepted risk, no change.** The restore needs the same two write keys as the import itself, the job result and `raw_materials.updated_by = SYSTEM_IMPORT` record it, and a worker-side activity log is a change to every import worker, outside this plan.

## Coverage (owasp.md)

- Idempotency: n/a. The change restores master data rows; it posts no stock, money, or document. A replay of the job finds the FG live, so `revived` is empty and no RM changes (test "keeps the trashed paired RM of an FG that was live before the import").
- Race conditions: not found. The revive set is `deleted_at` of FG rows held `FOR UPDATE` (`bulk.upsert.ts:51`). The RM rows are held `FOR UPDATE` by `lockPairsForImport` (`pair-invariant.shared.ts:104-105`) before the restore. Lock order FG → RM is unchanged (README P13, D14). A pairing needs the FG lock, so no RM can join the pair between the read and the write.
- N+1: not found. One `findMany` and one `updateMany` per chunk (`restorePairedRmsOfRevivedFGs`); test with two pairs in one chunk.
- A01 Broken access control / API1 / API5: not found. No route or permission change; execute keeps `inventory:fg:write` + `inventory:fg-forecast:write`. Restoring the paired RM with an FG write key matches decision D1/T4.
- A02 Security misconfiguration / API8: n/a. No config, CORS, header, or env change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptographic failures: n/a. No secret or token handling.
- A05 Injection: not found. The new query uses Prisma `findMany`/`updateMany`; the lock query is a `Prisma.sql` tagged template (BSEC003 clean).
- A06 Insecure design / API6: not found. The rule follows the approved T4 decision; a live FG never revives its trashed RM (T3).
- A07 Authentication failures / API2: n/a. No auth change.
- A08 Software and data integrity: not found. The RM sheet job is enqueued after the chunk commits (J02). No outbox exists; a lost enqueue leaves the sheet stale until the next resync, as for every other RM write.
- A09 Logging and alerting: found, low, finding 1.
- A10 Exceptional conditions: not found. A deadlock fails the chunk as before; nothing partial commits.
- API3 Object property authorization: n/a. No DTO or schema change.
- API4 Resource consumption: not found. Chunk size stays 500; two extra queries per chunk.
- API7 SSRF: n/a. No outbound URL.
- API9 Inventory management: n/a. No route change.
- API10 Unsafe consumption of APIs: n/a. No third-party call.

## Checked, no issue

- Authorization: 4 routes gated, unchanged; existing 401/403 tests in `import.route.test.ts`.
- SQL and N+1: tagged templates only; batched restore.
- Jobs: the worker parses `job.data` with `FGImportJobPayloadSchema` (`import.worker.ts:19`, BSEC005); the payload is unchanged.
- Fraud and integrity: the server decides which RM to restore from locked rows; the client sends no RM id.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /inventory/fg/import/execute (worker) | ok: no RM id in the file; the RM comes from `paired_fg_id` | ok: second run finds the FG live, no RM change | ok: 403 without both keys (existing tests) | n/a: no owner scope on FG master data | n/a | n/a: RM master data, not a posted record | ok: the file only matches FG by slug or code; preview validation unchanged |

Findings: 1 low (S14/A09, accepted risk). No high or medium.
Remediation: none needed.
Re-review: the T1 diff and the four import routes after commit `55453d7f`.
Status: PASS
