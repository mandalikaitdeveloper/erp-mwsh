# DESIGN review r4 — Prodev New Launching

- Reviewed commit: 4aa2ce4a
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6-luna`, effort high, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)
- Target: `docs/modules/prodev/`

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Revisi r3 menutup temuan sebelumnya tentang koreksi, supply, kode error domain, dan batas jumlah baris. **[Certain]** Masih ada konflik aturan replay idempotency, batas ukuran request, dan pemetaan error UI.

Findings:
- id: F1
  severity: medium
  rule: S11, D12–D14
  path: docs/modules/prodev/README.md:120
  evidence: BR18 menolak semua mutasi saat Projection bukan `OPEN`, sedangkan S11 mensyaratkan replay mengembalikan hasil pertama. `data.md:69` dan SOP S11 di `README.md:172` hanya menyebut scope tanpa menetapkan bahwa scope mencakup operasi dan actor. Replay dengan key yang sama setelah Projection selesai dapat bertentangan dengan guard status, dan scope yang tidak jelas dapat membuat key dipakai lintas actor atau operasi.
  fix: Tetapkan scope sebagai operasi dan actor. Periksa replay sebelum guard status, lalu tambahkan acceptance untuk replay setelah finish dan pemakaian key yang sama oleh actor berbeda.
- id: F2
  severity: medium
  rule: API4, S06, S22, H05
  path: docs/modules/prodev/api.md:25-26
  evidence: Endpoint bulk menetapkan maksimum 100 baris, tetapi tidak menetapkan batas ukuran body atau string. `README.md:155` menetapkan 422 untuk 101 baris, sedangkan aturan API backend `rules/api.md:116` menetapkan 413 untuk jumlah baris yang melewati batas.
  fix: Tetapkan batas byte body dan panjang string untuk request bulk. Selaraskan status untuk batas jumlah baris dengan katalog API, lalu dokumentasikan hasilnya di API dan abuse cases.
- id: F3
  severity: low
  rule: H05
  path: docs/modules/prodev/ui.md:81
  evidence: API menetapkan 400 untuk pelanggaran aturan bisnis di `api.md:46`, tetapi form Proyeksi hanya memetakan 409 dan 422.
  fix: Tentukan pemetaan error 400 untuk form Proyeksi, termasuk pesan bagi anggota atau referensi yang tidak valid.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`; lima dokumen Prodev; catatan review r1–r3; backend/frontend rule indexes dan detail terkait; `owasp.md`; `docs/DESIGN.md`; kode yang dirujuk pada Forecast, RM planning, Open PO, Work Order, PO Candidate, FG, dan Recipe; pencarian caller Work Order, ForecastGroup, serta penulis FG. Commit yang diperiksa tidak mengubah `docs/modules/README.md`, `docs/modules/forecast/README.md`, atau `docs/product-context.md`; saya membaca isi saat ini, tetapi tidak menilai diff untuk berkas tersebut.

### Coverage (owasp.md)
- Idempotency: found: F1; scope actor/operasi dan replay setelah Projection selesai belum ditetapkan.
- Race conditions: not found: BR18, AB8, dan AB10 menetapkan lock Projection/Work Order dan skenario race.
- N+1: not found: desain menggunakan helper BOM dan memaginasi daftar; tidak menetapkan query per baris.
- A01 Access control / API1 / API5 / API7: not found: permission ditetapkan per aksi; tidak ada URL input pengguna. Tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a: desain tidak mengubah middleware, CORS, atau konfigurasi keamanan.
- A03 Supply chain: n/a: desain tidak menambah dependency.
- A04 Cryptography: n/a: desain tidak mengubah secret, token, password, atau enkripsi.
- A05 Injection: not found: sort memiliki daftar nilai tetap; SQL belum dirancang sebagai implementasi.
- A06 Insecure design / API6: found: F1; perilaku replay dan guard status belum selaras.
- A07 Authentication / API2: n/a: desain tidak mengubah autentikasi atau rate limit.
- A08 Data integrity: found: F1; semantik replay belum konsisten dengan transisi status.
- A09 Logging and alerting: not found: activity log disebut untuk mutasi; request ID dan alerting tidak ditetapkan.
- A10 Exceptional conditions: not found: error API didaftar, tetapi penanganan kegagalan internal belum ditetapkan.
- API3 Object properties: not found: AB5 menyebut schema strict dan perhitungan server; kontrak belum tersedia.
- API4 Resource consumption: found: F2; batas byte body dan perilaku batas jumlah baris belum konsisten.
- API9 Inventory: n/a: desain tidak menambah route publik atau integration API.
- API10 Third-party APIs: n/a: desain tidak menambah konsumsi API pihak ketiga.

Limitations: **[Certain]** Implementasi, kontrak aktual, dan migrasi belum tersedia untuk diverifikasi pada tahap DESIGN. Saya tidak menjalankan tes atau gate sesuai instruksi.
## Dispositions (author)

- F1 — accepted. Scope `PRODEV_WORK_ORDER_UPSERT:<actor id>`, as
  `inventory/fg/stock/reject/reject.service.ts:241`; the replay check runs before the Projection
  guard (BR18); AC16 covers replay after finish, other payload, and another actor.
- F2 — partly accepted. Added `bodyLimit` 256 KiB → 413 and `.max()` on every string (SOP S06,
  S22; AB11; `api.md`). Rejected part: an array over its cap stays 422.
  `.agents/skills/backend-dev-flow/references/rules/security.md:370` says "A body with an array
  over the cap → 422 from `validate`. A body over a route `bodyLimit` → 413". The 413 row of
  `rules/api.md:116` ("File or row count over the limit") is about import files.
- F3 — accepted. The Projection form maps 400 to a form message naming the FG (`ui.md`).
