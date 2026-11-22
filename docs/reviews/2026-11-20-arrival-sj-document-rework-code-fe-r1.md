# Review: arrival SJ document — rework CODE fe, round 1

- Stage: CODE (track fe, rework diff `226114141..b7811cd61`)
- Reviewed commit: `b7811cd61`
- Reviewer: `codex:gpt-6-luna` (effort high), read-only
- Builder: `claude:sonnet`
- Verdict: REVISE (1 medium, on the evidence file; no code finding)

## Dispositions

| Finding | Severity | Disposition | Evidence |
|---|---|---|---|
| F1 | medium | rejected | `git diff --stat 175c4d75c b7811cd61` lists one file: `docs/reviews/2026-11-20-arrival-sj-document-fe-security.md`. `b7811cd61` is the commit of the evidence file itself, so the security review covers all code of the reviewed commit. The `Re-review:` line gets the scan of the integrated branch in O7, as flow §7 states |

Result: no open code finding. The fe track is settled at `b7811cd61`.

## Reviewer output

Verdict: REVISE  
Summary: Tidak ditemukan bug pada kode FE yang ditinjau. Bukti security review mencatat checkpoint `175c4d75c`, bukan commit tinjauan `b7811cd61`; gate belum terikat ke commit target.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/reviews/2026-11-20-arrival-sj-document-fe-security.md:4
  evidence: Scope dan hasil re-review menyebut diff berakhir di `175c4d75c` (baris 4, 7), sedangkan commit tinjauan adalah `b7811cd61`. Bukti tidak memastikan security review mencakup kode target.
  fix: Perbarui bukti security review agar mencakup diff sampai `b7811cd61` dan catat hasilnya.

Coverage: AGENTS.md, CLAUDE.md, product context; module README/ui/api/flow; plan lengkap, termasuk T30, T31, N13, ownership; rule catalog FE, frontend-code-review, frontend-security-review, frontend-auth, testing policy, DESIGN; seluruh 10 file berubah dan multipart diff. Cek FS10 key lifecycle, file limits, exact service call, error mapping, dialog states, SOP decisions.

### Coverage (owasp.md)

- Idempotency: not found: key memasukkan selection IDs; retry mempertahankan key; pilihan file baru mengganti key; service test memeriksa satu multipart call.
- Race conditions: n/a: tidak ada jalur mutasi paralel baru pada FE; transaksi dan lock backend di luar scope.
- N+1: not found: satu `apiFetch` untuk semua file; service test memeriksa call dan part secara tepat.
- A01 Access control / API1 / API5 / API7: not found: tidak ada route, permission, redirect, atau fetch URL baru; otorisasi backend di luar scope.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan config, header, atau body limit FE.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptographic Failures: n/a: tidak ada secret atau token; `randomUUID` hanya untuk selection ID dan key idempotency.
- A05 Injection: not found: nama file dirender sebagai teks React; payload memakai `JSON.stringify`; tidak ada HTML injection atau print builder.
- A06 Insecure design / API6: not found: FE tidak mengirim owner, status, total, atau actor sebagai authority.
- A07 Authentication / API2: n/a: auth flow tidak berubah.
- A08 Data integrity: not found: validasi FE hanya UX; request membawa shared DTO dan mengirim file terpisah.
- A09 Logging and alerting: n/a: tidak ada logging atau alerting baru.
- A10 Exceptional conditions: not found: API errors dipetakan ke field/dialog; tidak ada stack trace atau body dump.
- API3 Object properties: not found: body memakai shared request DTO; selection ID tidak dikirim.
- API4 Resource consumption: not found: UI membatasi 5 file, 50 MB per file, 100 MB total; enforcement server tidak diperiksa pada review FE.
- API9 Inventory: n/a: tidak ada route atau public endpoint inventory change.
- API10 Third-party APIs: n/a: tidak ada panggilan API pihak ketiga.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak menjalankan git. Backend route dan enforcement server tidak diperiksa karena scope BE; review hanya nilai FE-side contract dan bukti security yang tersedia.
