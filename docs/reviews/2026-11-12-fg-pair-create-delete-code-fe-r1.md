# FG pair at create and delete option — CODE review fe r1

- Reviewed commit: bf27029e (fe code diff 5bf23e33..69462d31)
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort medium, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Ada satu temuan low: tipe service PATCH masih mengizinkan `paired_rm`, meski backend menolak field itu saat update.

Findings:
- id: F1
  severity: low
  rule: PC3
  path: apps/web/src/features/inventory/fg/fg.service.ts:53
  evidence: `update` menerima `Partial<Omit<RequestFGDTO, "forecast_group">>`. Karena `RequestFGDTO` kini menyertakan `paired_rm`, pemanggil dapat mengirim field itu ke PATCH; route update menolaknya dengan 422.
  fix: Keluarkan `paired_rm` dari tipe body update, misalnya dengan `Omit<RequestFGDTO, "forecast_group" | "paired_rm">`.

Coverage: Saya memeriksa aturan PC1–PC3, TD1–TD4, P1–P15, AC17–AC20, AB23–AB26; dokumentasi UI dan API yang terkait; plan T6–T8 dan catatannya; bukti security FE; kontrak shared serta route/controller backend; berkas FE yang disebutkan dan caller relevan, termasuk `RmPicker`, form, hook delete, serta perubahan `ConfirmDialog`. Saya juga memeriksa aturan frontend terkait permission, kontrak, React, aksesibilitas, idempotency, race, N+1, dan pengujian.

### Coverage (owasp.md)
- Idempotency: not found — checked create and delete flows; no request schema `idempotency_key`; duplicate create is guarded by backend uniqueness, and delete is transactional.
- Race conditions: not found — checked FE mutation flows and backend contract/evidence; races are handled by backend, with no client-side sequence of dependent writes.
- N+1: not found — checked proposal query, RM picker, and service calls; no request per row.
- A01 Access control / API1 / API5 / API7: not found — checked FE permission gates against the backend route keys; no user-supplied URL or redirect was added.
- A02 Misconfiguration / API8: n/a — no configuration or security-header changes.
- A03 Supply chain: n/a — no dependency changes.
- A04 Cryptography: n/a — no token, secret, or cryptographic changes.
- A05 Injection: not found — checked rendered RM/FG text and API transport; no HTML injection or dynamic URL use was added.
- A06 Insecure design / API6: not found — checked pair choices, delete confirmation, backend refusal behavior, and documented abuse cases.
- A07 Authentication / API2: n/a — no authentication or session changes.
- A08 Data integrity: not found — checked create payload, delete option, invalidation, and backend contract; backend owns pair mutations.
- A09 Logging and alerting: n/a — no client logging or alerting changes.
- A10 Exceptional conditions: not found — checked create error handling and delete mutation error handling.
- API3 Object properties: not found — checked request fields against shared schemas and backend validation; found only the low-severity PATCH type drift in F1.
- API4 Resource consumption: not found — checked proposal query and picker; no unbounded client request loop was added.
- API9 Inventory: n/a — no public route or API inventory change in this FE slice.
- API10 Third-party APIs: n/a — no third-party API consumption changed.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak memverifikasi tampilan lewat browser; ledger menyatakan pemeriksaan visual masih tertunda.## Dispositions

- F1 (low, PC3): confirmed. `fg.service.ts:52` types the PATCH body from `RequestFGDTO`, which now has `paired_rm`. Disposition: the user chose "fix". Fixed in 04e19878 (service type) and 7fb6193f (mutation type, edit body); closed in r3.
