# CODE review be r1 — activity log bounded list count (#441)

- Reviewed commit: `b95541eb5` (diff `9082afb6d..b95541eb5`, track be)
- Reviewer: Codex CLI under Orca (dispatch `ctx_d583d87640b4`), model `gpt-6-luna`, effort `medium`
- Builder: OpenCode CLI (`9inf/deepseek-v4.1-flash-1017`). Review worktree `git status` clean before and after.

## Reply (as received)

Verdict: REVISE
Summary: [Certain] Implementasi membatasi count hingga 10.001 dan menjaga filter, order, serta kontrak respons. Satu gap API4/S22 tetap terbuka: string query search/email pada kontrak bersama tidak memiliki batas panjang; seluruh file target dan bukti dibaca, tanpa menjalankan tes atau gate.

Findings:
- id: F1
  severity: medium
  rule: S22 / API4
  path: packages/shared/src/activity-log/activity-log.schema.ts:6
  evidence: Field `search` dan `email` menggunakan `z.string().trim().optional()` tanpa `.max()`; layanan meneruskan keduanya ke filter `contains` (activity-log.service.ts:28-29). Ini melanggar batas panjang string yang diwajibkan S22 dan tetap memungkinkan permintaan dengan teks pencarian sangat besar.
  fix: Tambahkan batas panjang yang sesuai pada `search` dan `email` di skema bersama, lalu pertahankan batas itu dalam tes kontrak.

Coverage: File diperiksa: AGENTS.md, CLAUDE.md, docs/product-context.md, docs/modules/activity-log/{README.md,api.md,data.md}, plan docs/plans/2026-11-25-activity-log-bounded-count.md, rules.md dan rules/owasp.md beserta references yang ditunjuk, docs/conventions/testing-policy.md, checklist backend-code-review/backend-security-review, seluruh diff target, empat file kode/test yang diwajibkan, packages/shared/src/activity-log/activity-log.schema.ts, worker report, dan security evidence. AC12–AC19, AC23, AC26, kasus S11/D12–D14/D09-T09, filter bersama, 401/403, dan seluruh baris OWASP ditinjau.

### Coverage (owasp.md)
- Idempotency: n/a — endpoint yang berubah hanya membaca daftar.
- Race conditions: not found: perubahan hanya dua query baca; tidak ada transisi keadaan.
- N+1: not found: layanan menjalankan dua query dalam Promise.all tanpa loop.
- A01 Access control / API1 / API5 / API7: not found: daftar GET tetap memakai permission read; tes 401/403 ada; tidak ada objek berscope atau URL baru.
- A02 Misconfiguration / API8: not found: tidak ada perubahan route, CORS, header, atau body limit.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan secret, token, atau password.
- A05 Injection: not found: filter Prisma terikat parameter; orderBy memakai konstanta; tidak ada SQL mentah.
- A06 Insecure design / API6: not found: tidak ada alur bisnis mutasi baru.
- A07 Authentication / API2: n/a — login, refresh, dan token tidak berubah.
- A08 Data integrity: not found: tidak ada mutasi atau jalur penghapusan baru.
- A09 Logging and alerting: not found: tidak ada perubahan logging; tidak ada nilai sensitif baru.
- A10 Exceptional conditions: not found: tidak ada error path baru.
- API3 Object properties: not found: respons hanya menambah boolean hasil kalkulasi server; DTO baris tidak berubah.
- API4 Resource consumption: found: F1 — string search/email tidak dibatasi; count baru dibatasi 10.001 dan paginasi tetap dibatasi.
- API9 Inventory: not found: tidak ada route baru.
- API10 Third-party APIs: n/a — tidak ada panggilan pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Query plan hanya ditinjau melalui test harness dan laporan worker; hasilnya tidak dijalankan ulang pada review ini.

## Dispositions

- F1 (medium, S22): **accepted** by the user on 2026-11-25 ("Perbaiki di branch ini"). Checked: rules.md S22
  requires `.max()` on every string of a shared request schema; `packages/shared/src/activity-log/activity-log.schema.ts:6-7`
  has `search` and `email` without it, while 18 shared schemas use `.max(100, "Pencarian maksimal 100 karakter")`.
  The gap existed before this branch. Fix: be fix dispatch adds `.max(100, ...)` to `search` and `email` with
  contract tests; the fe fix dispatch gives both filter inputs `maxLength={100}` so a typed value cannot make the
  route `validateSearch` parse fail. Business rules are unchanged.
