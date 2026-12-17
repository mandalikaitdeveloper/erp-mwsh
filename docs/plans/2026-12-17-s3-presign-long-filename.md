# Plan: S3 presign fails for a long or non-Latin file name

Date: 2026-12-17 · Branch: `bugfix/s3-presign-long-filename` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [qc](../modules/qc/README.md), purchase (PO term document), inventory (FG stock reject)

## Brief

- Goal: Opening or downloading a stored file with a long or non-Latin name returns 500.
- Expected result: The download returns 200 with a presigned URL. The browser file name keeps the extension (the suffix from the last dot, at most 16 characters, dot not first) and is shortened only when it is too long. A name without such an extension is trimmed from its end.
- Non-goals: No rename of stored `original_name` values. No change to upload rules, the wire contract, or the S3 bucket.

## Design

Symptom: production log 2026-12-16 18:27–18:30 UTC, `GET /api/app/qc/attachment/INCOMING/.../download` → 500, message "Failed to retrieve S3 content. Are the credentials correct?". File: `200000pcs 清单模板(货代发的, ...) (2).pdf` (59 characters).
Trigger: any download whose `original_name` encodes to a long `filename*` value. Expected result source: the user (a stored file must open), and AC20/AC21 of the QC attachment tests.
Root cause [Certain, reproduced on Bun 1.4.5 in `/tmp/s3-presign-long-filename/`]: Bun `S3File.presign()` throws when the query-encoded header is longer than 512 characters (A-Za-z0-9-_.~ count 1, every other byte 3). The key length has no effect. The Mandarin name gives a 378-character header, which is more than 1,000 characters in the query string. Bun reports every signing failure as the credentials message. Callers: `qc/attachment/attachment.service.ts:232`, `purchase/po/term-document/term-document.service.ts:135`, `inventory/fg/stock/reject/reject.service.ts:500`, all through `presignUrl` in `src/lib/s3.ts:34`. A 255-character ASCII name with spaces also fails.
Fix: add `buildContentDisposition(disposition, fileName, fallbackName)` to `src/lib/s3.ts`. It encodes per RFC 5987 (the QC rule, which also encodes `' ( ) *`). It drops characters from the end of the base name, never the extension, until the query-encoded header fits 512. The three services use it. `presignUrl` maps a Bun signing error to `StorageError` code `S3_PRESIGN_ERROR`, so the log stops blaming credentials.
Side effect: PO term document and FG reject headers now also encode `' ( ) *` (RFC 5987 attr-char), the same as QC.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | lib + service | `apps/api/src/lib/s3.ts`, the three services above, `apps/api/src/test/lib/s3.test.ts`, `apps/api/src/test/lib/s3.presign-limit.test.ts`, `apps/api/src/test/qc/attachment/attachment.service.test.ts` | `backend-testing` | `bun run --cwd apps/api test src/test/lib/s3.test.ts src/test/lib/s3.presign-limit.test.ts src/test/qc/attachment/attachment.service.test.ts src/test/purchase/po/term-document/term-document.service.test.ts` (fails first) | – |
| T2 | be | BE | gates | `docs/reviews/2026-12-17-s3-presign-long-filename-security.md`, this plan | `backend-security-review` | `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD`; hand-off to QA | T1 |

## Execution Context

- Plan approved: user, 2026-12-17 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet (Agent subagent of this session), chosen by the user at the Plan stop
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=n/a; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| T1 | T1 | claude:sonnet-5.5 | d9f6a2388 → 7038ec633 | RED: `bun run --cwd apps/api test` of s3.test, s3.presign-limit, attachment.service (SyntaxError: no `buildContentDisposition`; 2 presign-error tests and the long-name QC test failed). GREEN: s3.test, s3.presign-limit, attachment.service, term-document.service 72 pass 0 fail; reject tests 43 pass; `tsc --noEmit` clean; `check:conventions` 0 error | 0 | Deviation: the real Bun rule is "A-Za-z0-9-_.~ raw, every other byte 3 characters" (not `encodeURIComponent(...).length`; the `''` and `%` of the header count). The helper measures it with `queryEncodedLength`. Test DB needed `prisma generate` and `test:setup` first (stale client) |
| T2 | T2 | claude:sonnet-5.5 | 7038ec633 → 0838efff7 | `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` | 0 | `security-quality: PASS (9 changed files, 1 security scope(s))`; evidence `docs/reviews/2026-12-17-s3-presign-long-filename-security.md`, no findings |
| self-review BE | T2 | claude:sonnet-5.5 | 0838efff7 | `backend-security-review` checklist | 0 | `docs/reviews/2026-12-17-s3-presign-long-filename-security.md` |
| CODE r1 | T1 | codex:gpt-6-luna medium (2 slices) | 0838efff7 | `codex exec -s read-only` | 0 | REVISE: A-F1 medium, B-F1 low (extension rule over 16 characters); accepted as a documentation gap, `docs/reviews/2026-12-17-s3-presign-long-filename-code-branch-r1.md`; no lesson: plan wording aligned to the helper |
| fix r1 | T1 | claude:opus-5.5 | 0838efff7 → 606a22aa4 | `bun run --cwd apps/api test src/test/lib/s3.presign-limit.test.ts src/test/lib/s3.test.ts`; `bun run --cwd apps/api typecheck` | 0 | 30 pass 0 fail; typecheck clean (first `tsc` without `NODE_OPTIONS` ran out of memory, L067) |
| CODE r2 | T1 | codex:gpt-6-luna medium | 606a22aa4 | `codex exec -s read-only` (delta) | 0 | APPROVED, `docs/reviews/2026-12-17-s3-presign-long-filename-code-branch-r2.md` |
| deviation | T1 | claude:sonnet-5.5 | 7038ec633 | real Bun presign test | 1 → 0 | The plan's limit rule was wrong; L536 |
| verify | T1 T2 | claude:opus-5.5 | 8d518af89 | `bun .agents/skills/backend-verify/scripts/backend-verify.ts` (full gate) | 1 → 0 | First run stopped at `migrate`: the local development database lacked 11 migrations of `main` (not this branch); `prisma migrate deploy` applied them. Rerun: bun, prisma, migrate, conventions (0 error, 0 warn), arch, typecheck, shared, test (10155 pass, 0 fail), parity (0 error), web, security `security-quality: PASS (13 changed files, 1 security scope(s))`; no lesson: a known environment lag |

## Record

Bug: Opening or downloading a stored file with a long or non-Latin name returned 500 "Failed to retrieve S3 content. Are the credentials correct?" (production, QC attachment, 2026-12-16 18:27–18:30 UTC).
Root cause: Bun 1.4.5 `S3File.presign()` throws when the query-encoded Content-Disposition is longer than 512 characters (A-Za-z0-9-_.~ count 1, every other byte 3). Three services passed an unbounded RFC 5987 header built from `original_name` — evidence: probes in `/tmp/s3-presign-long-filename/`, `apps/api/src/test/lib/s3.presign-limit.test.ts`.
Fix: `buildContentDisposition` in `apps/api/src/lib/s3.ts` encodes per RFC 5987 and trims the base name by code point, keeping an extension of at most 16 characters, until the header fits; QC attachment, PO term document, and FG reject downloads use it. `presignUrl` and `presignPutUrl` map a signing error to `StorageError` `S3_PRESIGN_ERROR` (7038ec633, 606a22aa4).
Test: QC long Mandarin name case, `S3_PRESIGN_ERROR` cases, real Bun presign cases — failed before (42 pass, 5 fail), pass after (72 pass across the four T1 files; 38 pass in the FG reject tests).
Verification: affected tests and typecheck per ledger; full `backend-verify` on 8d518af89 green (10155 pass, 0 fail; `security-quality: PASS (13 changed files, 1 security scope(s))`).
Security: none — checked header injection, error leakage, trim loop bound, unchanged routes and scope (`docs/reviews/2026-12-17-s3-presign-long-filename-security.md`).
Review: `docs/reviews/2026-12-17-s3-presign-long-filename-code-branch-r1.md` (REVISE, accepted as a documentation gap), `docs/reviews/2026-12-17-s3-presign-long-filename-code-branch-r2.md` (APPROVED at 606a22aa4).
Related risks: The fix needs a deploy and a restart of the API to work in production. Other `presignUrl` callers (avatar, signature) pass no Content-Disposition and are not affected.

QA report: n/a — Bug tier, not required (`docs/qa/README.md` → When a report is required)

Lessons: L536
