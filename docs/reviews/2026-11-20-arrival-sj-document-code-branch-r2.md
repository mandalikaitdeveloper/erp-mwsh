# CODE review r2 (whole branch) — arrival-sj-document

Reviewed commit: a6dee621c (`feature/purchase-arrival-sj-upload`; base ee56c6dbd)
Reviewer: Codex CLI 0.170.0, model gpt-6-luna, effort high, `codex exec -s read-only`, new session
Builder: claude:sonnet (code), claude:fable (docs and records)
Target: delta `git diff a63c912b7..a6dee621c -- apps/ packages/ docs/modules/ docs/prd/`; previous round `2026-11-20-arrival-sj-document-code-branch-r1.md`

## Reply

Verdict: APPROVED  
Summary: [Certain] F1 replay fix and F2 permission docs fix terverifikasi. Delta adds no high or medium finding.

Findings: None.

Coverage: Delta putaran 2; service dan tes attachment; README, UI, dan API docs; plan; aturan backend, auth, upload, dan testing; seluruh baris OWASP. F1 dan F2 dari r1 diperiksa. OWASP:

- Idempotency: found — same-key replay after cancellation, payload conflict, and new-upload refusal tested.
- Race conditions: not found — status guard runs under owner lock; existing parallel-delete test checks invariant.
- N+1: not found — delta adds no query loop or list query.
- A01 Access control / API1 / API5 / API7: not found — no auth or scope code changed; permission docs now require category `receive` for create. No user-supplied URL added.
- A02 Misconfiguration / API8: not found — no config, CORS, header, or route changes.
- A03 Supply chain: n/a — no dependency changes.
- A04 Cryptography: not found — existing content hash used for replay; no credential or cryptographic changes.
- A05 Injection: not found — no SQL, logging, header, or rendering changes.
- A06 Insecure design / API6: not found — replay after cancellation now returns first result; new upload remains refused.
- A07 Authentication / API2: n/a — no authentication or session changes.
- A08 Data integrity: not found — replay adds no attachment or object.
- A09 Logging and alerting: not found — replay adds no activity event; no logging changes.
- A10 Exceptional conditions: not found — cancelled upload replay returns stored response; new upload returns `QC_ATTACHMENT_LOCKED`.
- API3 Object properties: not found — no schema or DTO change.
- API4 Resource consumption: not found — request limits unchanged; replay now buffers and hashes file before status refusal, within existing upload limit.
- API9 Inventory: not found — no route changes.
- API10 Third-party APIs: n/a — no third-party API changes.

Limitations: Tidak menjalankan tes, gate, atau browser sesuai instruksi. Tidak meninjau ulang bagian di luar delta.

## Dispositions

No findings. The whole-branch CODE loop is closed at round 2 of 5. Approved code commit:
`a6dee621c`. Only metadata commits follow (review records, QA report, ledger rows).
