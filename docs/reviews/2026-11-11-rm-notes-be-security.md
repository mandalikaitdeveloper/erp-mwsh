# Backend security evidence — RM notes per month

Skill: backend-security-review
Scope: apps/api/src/modules/application/forecast/rm (note/, internal/rm-note.read.shared.ts, internal/rm-forecast.read.shared.ts, internal/rm-planning.report.shared.ts, rm-forecast.route.ts, rm-forecast.service.ts), apps/api/src/modules/application/forecast/discontinue/material/material.service.ts, packages/shared/src/forecast (note, rm-forecast, rm-planning, discontinue schemas), apps/api/prisma (rm_planning_notes migration)
Findings: 0 high, 0 medium, 3 low (L1 S15/S22 no save rate limit, L2 H04 note text in the request log, L3 H04 actor emails in note responses); all accepted with reasons below
Remediation: none needed for high or medium. During T4 a regression was fixed before this review: the note reader used a Prisma `in` list and the 50,000-row Discontinue CSV timed out; it now binds one array (`= ANY`), L131
Re-review: diff af548da0..c4858cb6 under apps/api and packages/shared; 26 route registrations in rm-forecast.route.ts and note.route.ts; tests rerun: note service and routes 34 pass, RM and Discontinue folders 676 pass, report tests 110 pass, migration 5 pass
Status: PASS

Plan: `docs/plans/2026-11-11-rm-notes.md` (T1–T5). Module docs: `docs/modules/forecast/rm-notes/`.

## Routes reviewed

New: `PUT /api/app/forecast/rm/notes/:rm_slug` (`requirePerm("forecast:rm:adjust")` first, then `bodyLimit` 16 KiB, then `validate` param and json) and `GET /api/app/forecast/rm/notes/:rm_slug/history` (`requirePerm("forecast:rm:read")`, `validate` param and query). Changed readers behind existing gates: `GET /forecast/rm`, `GET /forecast/rm/export`, `POST /forecast/rm/report/csv`, `POST /forecast/rm/report/print` (`forecast:rm:read`), `GET /forecast/discontinue/materials` and `POST /forecast/discontinue/materials/report/csv` (`forecast:rm:read`). The other 20 RM routes are unchanged.

## Business rule → test map (L007)

| Rule | Test |
|---|---|
| BR1 one note per RM and month | `rm-planning-notes.test.ts` (unique); `note.service.test.ts` AB3 |
| BR2 0–2000 request, stored non-blank | `note.schema.test.ts`; `rm-planning-notes.test.ts` (`note_check` with `" \n\t "`); `note.routes.test.ts` AB5 |
| BR3 empty clears, revision keeps text | `note.service.test.ts` AC3 |
| BR4 one revision per accepted change, in one transaction | `note.service.test.ts` (create, change, clear, AB2); `rm-planning-notes.test.ts` (`text_check`) |
| BR5 stale version → 409 | `note.service.test.ts` BR5 (two tests), AC4/AB2; route 409 test |
| BR6 same text → no write, before BR5 | `note.service.test.ts` BR6 (two tests); route "no activity log" test |
| BR7 finalized period not locked | `note.service.test.ts` AC6 |
| BR8 run and reset keep notes | `note.service.test.ts` AC7 |
| BR9 range and unknown RM → 404 | `note.schema.test.ts`; `note.service.test.ts` and `note.routes.test.ts` 404 |

## Findings

- L1 (low, S15, S22): the save route has no rate limit, and each accepted change appends a revision row. Accepted: the route needs `forecast:rm:adjust`, a same-text save writes nothing (BR6), the body is capped at 16 KiB and the text at 2000 characters, and the activity log records each change with the actor. No other planning write route in `rm-forecast.route.ts` is rate limited.
- L2 (low, H04): `requestLogger` logs validated JSON bodies, so the note text reaches the request log. Accepted: a note is planning text, not a secret or credential; the logger still masks `SENSITIVE_KEY` fields.
- L3 (low, H04): note and history responses carry the actor email (`updated_by`, `changed_by`) to every `forecast:rm:read` holder. Accepted: the same users already see actor emails in the Work Order history and the recommendation correction (`work-order.schema.ts:53-72`, `rm-forecast.schema.ts` `recommendation_correction.updated_by`).

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /notes/:rm_slug | ok: strict body, actor from token (AB1, S10) | ok: version guard and unique key, one effect (AB2, AB3) | ok: 403 without `forecast:rm:adjust` (AC5) | n/a: no row scope (S05, AB4) | ok: text ≤ 2000, body ≤ 16 KiB, month and year ranges (AB5) | ok: revisions have no write route (AB7, S17) | ok: CSV `'` prefix (AB6, S18) |
| GET /notes/:rm_slug/history | n/a | n/a | ok: 403 without a read key | n/a | ok: take ≤ 100 (D10) | n/a | n/a |

## Coverage (owasp.md)

- Idempotency: not found — the note is not stock, money, or a posted document (S11 n/a); the version guard and BR6 make a replay a no-op or a 409.
- Race conditions: not found — `updateMany`/`deleteMany` with `version` in the `where`, unique `(rm_id, month, year)`, parallel tests AB2 and AB3, guard-removal mutation run (3 tests fail without it).
- N+1: not found — one `$queryRaw` per read for the page or the report (`= ANY` array); counted in `note.service.test.ts` and the AC8 test in `rm-forecast.read.shared.test.ts` (batched raw query count 8 → 9).
- A01 Broken access control / API1 / API5: not found — both routes gated; 401 and 403 tests; readers keep their existing gates.
- A02 Security misconfiguration / API8: not found — no config, CORS, or header change.
- A03 Software supply chain: not found — no dependency change.
- A04 Cryptographic failures: n/a — no secrets, tokens, or hashing.
- A05 Injection: not found — `Prisma.sql` tagged template with bound values; CSV formula guard; print escaping in `forecast-print.ts:28`.
- A06 Insecure design / API6: not found — business rules BR1–BR9 tested; finalize lock exemption is a user decision (BR7).
- A07 Authentication failures / API2: not found — `/api/app/*` with PASETO only; unchanged.
- A08 Software and data integrity: not found — append-only revisions, CHECKs, one transaction per save.
- A09 Logging and alerting: low L2 — activity log per accepted change with the RM slug and period, not the note text.
- A10 Exceptional conditions: not found — `ConflictError`, `NotFoundError`, P2002 mapped to 409; no raw Prisma text in responses.
- API3 Object property level: low L3 — response DTOs are mapped; actor emails as in existing history responses.
- API4 Resource consumption: low L1 — text and body caps, take ≤ 100.
- API7 SSRF: n/a — no outbound request.
- API9 Inventory: not found — routes under the existing `/api/app/forecast/rm` tree; Postman update is T9.
- API10 Unsafe third-party APIs: n/a — no third-party call.
