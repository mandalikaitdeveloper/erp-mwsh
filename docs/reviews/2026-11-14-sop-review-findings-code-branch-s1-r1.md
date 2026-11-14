# Whole-branch CODE review, slice 1 (apps/api) r1: sop-review-findings

Reviewed commit: `ce87df47e` · Reviewer: Codex CLI 0.166.0, `gpt-6-luna`, effort high, `codex exec -s read-only` · Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high/medium. Satu mismatch dokumentasi low; route, permission, method/path, dan penanganan 503/429 cocok.

Findings:

- id: F1
  severity: low
  rule: -
  path: docs/modules/master/exchange-rate/README.md:42
  evidence: BR1 menyebut response hanya berisi `rates`, `fetched_at`, dan `stale`. `mapToDTO` juga mengembalikan `id` dan `base` (`exchange-rate.service.ts:61-65`).
  fix: Sebutkan `id` dan `base` di BR1, atau hapus kata “only”.

Coverage:

- File diperiksa: migration dan test migration; RM forecast route/service/test; FG import worker/test; QC handover service/test; exchange-rate route/worker/controller/service/tests; Postman collection; module docs; plan dan ledger.
- Cross-check frontend: refresh memakai `POST /api/app/master/exchange-rates/refresh`; route memakai `requirePerm("master:exchange_rate:refresh")`; `GET /api/app/master/exchange-rates` memakai global lookup exception. Frontend memakai key registry yang sama, menangani GET 503 tanpa retry, dan menampilkan error refresh 429.
- Aturan: backend rules dan security/auth/jobs checklists; testing policy; OWASP report; exchange-rate abuse cases dan SOP decisions. Tidak menjalankan tests atau gates.

### Coverage (owasp.md)
- Idempotency: n/a — refresh menulis snapshot kurs dan activity log; bukan posting stok, uang, atau dokumen.
- Race conditions: not found — limiter memakai skrip Redis atomik; periode RM dilindungi validasi dan CHECK database.
- N+1: not found — dua loop upsert import dan update handover diganti batch; kode dan tes diperiksa.
- A01 Access control / API1 / API5 / API7: not found — GET punya exception S01 dan tes 401/200 tanpa permission; POST refresh punya key dan tes 401/403; URL BI statis.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan body limit, CORS, security headers, atau debug route.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: not found — tidak ada perubahan token atau secret; autentikasi aplikasi tetap berlaku.
- A05 Injection: not found — SQL baru memakai tagged template; input tidak memilih URL BI atau nama tabel.
- A06 Insecure design / API6: not found — batas periode dan limiter diperiksa; tidak ada alur sensitif baru.
- A07 Authentication / API2: not found — route tetap di bawah authenticate/requireActive; tes 401 ada.
- A08 Data integrity: not found — activity log refresh ada; handover batch update tetap dalam transaksi.
- A09 Logging and alerting: not found — tidak ada secret baru di log; aturan alerting tidak tersedia.
- A10 Exceptional conditions: not found — BI timeout/ukuran dibatasi; service memakai fallback atau 503.
- API3 Object properties: not found — response memakai DTO; request tidak menambah field authority.
- API4 Resource consumption: not found — refresh dibatasi 5/60 detik; respons BI dibatasi 256 KiB dan 15 detik.
- API9 Inventory: not found — Postman collection memuat GET dan POST refresh dengan path/method yang cocok.
- API10 Third-party APIs: not found — respons BI diparse, dibatasi ukuran, dan diberi timeout.

Limitations: Tests, gates, dan Git tidak dijalankan sesuai instruksi. Commit dan hasil verifikasi author diterima dari bukti yang diberikan, tidak diverifikasi ulang.
## Dispositions

- F1 (low) accepted. BR1 now names `id`, `base`, the rates, `fetched_at`, and `stale`.
