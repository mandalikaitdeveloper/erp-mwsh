# Plan: S3 presign fails for a long or non-Latin file name

Date: 2026-12-17 · Branch: `bugfix/s3-presign-long-filename` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [qc](../modules/qc/README.md), purchase (PO term document), inventory (FG stock reject)

## Brief

- Goal: Opening or downloading a stored file with a long or non-Latin name returns 500.
- Expected result: The download returns 200 with a presigned URL. The browser file name keeps the extension and is shortened only when it is too long.
- Non-goals: No rename of stored `original_name` values. No change to upload rules, the wire contract, or the S3 bucket.

## Design

Symptom: production log 2026-12-16 18:27–18:30 UTC, `GET /api/app/qc/attachment/INCOMING/.../download` → 500, message "Failed to retrieve S3 content. Are the credentials correct?". File: `200000pcs 清单模板(货代发的, ...) (2).pdf` (59 characters).
Trigger: any download whose `original_name` encodes to a long `filename*` value. Expected result source: the user (a stored file must open), and AC20/AC21 of the QC attachment tests.
Root cause [Certain, reproduced on Bun 1.4.5 in `/tmp/s3-presign-long-filename/`]: Bun `S3File.presign()` throws when `encodeURIComponent(contentDisposition).length > 512`. The key length has no effect. The Mandarin name gives a 378-character header, which is more than 1,000 characters in the query string. Bun reports every signing failure as the credentials message. Callers: `qc/attachment/attachment.service.ts:232`, `purchase/po/term-document/term-document.service.ts:135`, `inventory/fg/stock/reject/reject.service.ts:500`, all through `presignUrl` in `src/lib/s3.ts:34`. A 255-character ASCII name with spaces also fails.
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

## Record

QA report: PENDING

Lessons: PENDING
