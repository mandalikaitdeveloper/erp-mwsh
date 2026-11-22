# Review: arrival SJ document — rework CODE whole branch, round 1

- Stage: CODE (whole branch against `origin/main` `88e79861f`)
- Reviewed commit: `ce5e26265`
- Reviewer: `codex:gpt-6-luna` (effort high), read-only
- Builder: `claude:sonnet` workers; merges and docs by `claude:fable`
- Verdict: APPROVED (0 high, 0 medium, 1 low)

## Dispositions

| Finding | Severity | Disposition | Fix |
|---|---|---|---|
| F1 | low | accepted | `api.md` rows of `POST /qc/incoming` and the upload list the missing statuses (docs only; no source change after the approval) |

Lessons: `no lesson` (a low table gap; the module-documentation checklist states the rule).

## Reviewer output

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Satu temuan dokumentasi berseverity low: tabel API melewatkan beberapa status yang dikembalikan kode.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/qc/arrival-sj-document/api.md:11-12
  evidence: Baris 12 mencatat upload berhasil hanya dengan 201 dan melewatkan 200 untuk replay serta 422 untuk validasi field (`attachment.controller.ts:28-36`). Baris 11 hanya mencatat 409, tetapi route juga dapat mengembalikan 401 dan 403 (`incoming.route.ts:85`).
  fix: Lengkapi kolom Success dan Errors untuk dua endpoint tersebut.

Coverage: Dokumen repo, konteks produk, seluruh dokumen modul dan plan termasuk T25–T37/N9–N13; kontrak shared, migration SQL/model, tracking dan QC service/controller/route, attachment flow, Postman, fixture/reset dan test merge #397; test multipart, error mapping, replay, race, batas file, serta migrasi. Checklist backend/frontend, auth/security, testing policy, dan DS UI diperiksa.

```text
- Idempotency: not found: replay, conflict, parallel, key per dialog; request hash includes file content.
- Race conditions: not found: row locks, conditional revisions, deferred DB invariant, cancel/arrival race tests.
- N+1: not found: batch attachment insert and audit writes; exact multipart apiFetch assertion.
- A01 Access control / API1 / API5 / API7: not found: explicit route permissions, PO category scope, no user URL fetch.
- A02 Misconfiguration / API8: not found: body limits and no config changes.
- A03 Supply chain: n/a: no dependency changes.
- A04 Cryptography: not found: magic-byte validation, SHA-256 request hash, random storage keys; no credential changes.
- A05 Injection: not found: tagged SQL and React text rendering; no unsafe HTML.
- A06 Insecure design / API6: not found: abuse paths covered by file, state, and permission checks.
- A07 Authentication / API2: not found: no auth implementation change; route tests cover 401/403.
- A08 Data integrity: not found: transaction, activity/audit events, deferred constraint; merged reset keeps one transaction.
- A09 Logging and alerting: not found: mutation activity logs and per-file audit events; alerting not applicable.
- A10 Exceptional conditions: not found: storage cleanup, multipart parse errors, typed API error mapping checked.
- API3 Object properties: not found: strict shared payload and mapped response schemas.
- API4 Resource consumption: not found: 100 MiB + 1 MiB body cap, file count/size limits, 16 KiB payload cap. Existing project-wide DB statement/pool timeout gap was not introduced here.
- API9 Inventory: not found: routes and Postman arrival request checked.
- API10 Third-party APIs: n/a: no third-party API consumption changed.
```

Limitations: Tidak menjalankan test, gate, browser, atau Git sesuai instruksi. Review bersifat statis; status runtime dan commit tidak diverifikasi ulang.
