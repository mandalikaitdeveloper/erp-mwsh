# Security review: be track of s3-presign-long-filename

Date: 2026-12-17
Branch: bugfix/s3-presign-long-filename
Diff: `git diff main...HEAD -- apps/api` (T1 7038ec633)
Position: BE
Checkpoint: T2 of docs/plans/2026-12-17-s3-presign-long-filename.md

Scope: apps/api/src/lib/s3.ts, qc/attachment, purchase/po/term-document, inventory/fg/stock/reject (download services)
Skill: backend-security-review
Findings: none. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed
Re-review: checklist and abuse-case walk repeated on the committed diff. `bun run check:security -- --base 0fc278f2e83fdc8ee0f054ee6ab26a96426c22c6 --head HEAD` printed `security-quality: PASS (9 changed files, 1 security scope(s))`.
Status: PASS

## Scope of the walk

Routes reviewed: 0 added, 0 changed. The three download routes keep their `requirePerm`, `validate`, owner scope, and tests. Only the service line that builds the Content-Disposition header changed, plus `presignUrl` and `presignPutUrl` error mapping in `lib/s3.ts`.

- Header injection (S26): `buildContentDisposition` encodes the file name per RFC 5987 (`encodeURIComponent` plus `' ( ) *`). Quotes, CR/LF, and `;` never reach the header raw. The disposition value is the validated `inline | attachment` enum only. Test: QC AB5 case and the unit cases of `s3.presign-limit.test.ts`.
- Behavior change: PO term document and FG reject headers now also encode `' ( ) *`. This is stricter, not weaker.
- Trimming: it drops code points from the end of the base name, never splits a surrogate pair, and keeps the extension. It changes only the browser file name, never the stored `original_name` or the storage key. The loop is bounded by the name length (255 at most), so it is no DoS vector (S22).
- Error leakage (E04): a Bun signing error (message mentions credentials) is now replaced by `StorageError` `Gagal membuat tautan file. Coba lagi.` with code `S3_PRESIGN_ERROR`. No credential, bucket, or key text reaches the client or the log message.
- No new route, permission, dependency, env variable, SQL, job, or response field. No contract change.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| Bun limit: header fits 512 query characters, extension kept | `s3.presign-limit.test.ts` (real Bun presign, Mandarin and 255-character ASCII name, both dispositions) |
| QC download keeps AC20, AC21, AB5, RFC 5987 | `attachment.service.test.ts` "QC attachment download disposition" plus the new long-name case |
| Signing error maps to `S3_PRESIGN_ERROR` | `s3.test.ts` (`presignUrl`, `presignPutUrl`) |
| PO term document and FG reject downloads still work | `term-document.service.test.ts`, `reject.service.test.ts` |

## Abuse-case walk

Download endpoints (GET, read only): tamper (header value comes from the stored name and the enum only: ok), repeat (no state: n/a), low-priv (unchanged `requirePerm`: ok), other scope (unchanged owner lookup: ok), amount n/a, posted n/a, file name: encoded and trimmed (ok).

### Coverage (owasp.md)

- Idempotency: n/a, no write path changed.
- Race conditions: n/a, no state.
- N+1: none added.
- A01 / API1 / API5: no route or scope change. A02: no secret in the new error. A03: no dependency change. A04: n/a. A05: n/a. A06: n/a. A07: n/a. A08: no contract change. A09: error code `S3_PRESIGN_ERROR` makes the cause visible in logs. A10: signing error no longer leaks as a credentials message. API2, API3: n/a. API4: header length bounded. API6: n/a. API7: n/a. API8: n/a. API9, API10: n/a.
