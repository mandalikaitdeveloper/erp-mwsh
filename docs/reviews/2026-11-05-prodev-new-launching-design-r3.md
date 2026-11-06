# DESIGN review r3 — Prodev New Launching

- Reviewed commit: 94286e2e
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6-luna`, effort high, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)
- Target: `docs/modules/prodev/`

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Temuan r2 tentang salinan data, approval per ID, reservasi PO, dan race finish/upsert sudah ditangani dalam desain. **[Certain]** Masih ada ketidakselarasan pada koreksi Recommendation, cakupan periode supply setelah finish, status error, idempotency, dan batas ukuran bulk.

Findings:
- id: F1
  severity: medium
  rule: BR7, FD04
  path: docs/modules/prodev/README.md:109
  evidence: BR7 menghitung Recommendation untuk seluruh Projection dan menyebut koreksi per RM; `data.md:68` mengunci koreksi per RM **dan bulan/tahun**, sedangkan `api.md:39` menyatakan bulan/tahun hanya menentukan periode Work Order.
  fix: Tetapkan koreksi berlaku per Projection dan RM, atau definisikan arti periode koreksi dalam rumus, endpoint, UI, dan acceptance criteria.

- id: F2
  severity: medium
  rule: BR16, D12–D14
  path: docs/modules/prodev/README.md:118
  evidence: BR16 menambahkan seluruh kuantitas Work Order Prodev selesai yang belum dialokasikan sebagai supply tanpa batas periode. Work Order untuk RM pada 2030, misalnya, dapat mengurangi kebutuhan Forecast RM untuk horizon saat ini.
  fix: Batasi supply pada periode yang berkontribusi ke horizon Recommendation dan tetapkan aturan agregasi periode. Tambahkan acceptance test untuk Work Order di luar horizon.

- id: F3
  severity: medium
  rule: H05
  path: docs/modules/prodev/api.md:45
  evidence: API menetapkan 422 untuk pelanggaran aturan domain. Katalog backend H05 menetapkan 422 untuk kegagalan Zod, sedangkan pelanggaran aturan bisnis memakai 400 dan konflik state memakai 409. Penjelasan r1 merujuk `apps/api/docs/ERROR_HANDLING.md:39`, tetapi tidak menyelesaikan konflik dengan katalog yang mengikat.
  fix: Selaraskan kode error domain dengan H05, atau ubah dan setujui katalog aturan bila 422 memang keputusan yang dimaksud.

- id: F4
  severity: medium
  rule: S11
  path: docs/modules/prodev/README.md:169
  evidence: Endpoint upsert membuat atau mengubah `RMWorkOrder`, yang memiliki status approval dan alokasi PO. SOP menolak `idempotency_key` dan menyatakan replay mendapat 409. S11 mewajibkan key, penyimpanan scope/hash, dan replay hasil pertama untuk request yang mem-posting dokumen.
  fix: Terapkan idempotency sesuai S11 pada upsert Work Order, termasuk constraint unik dan replay hasil dalam transaksi.

- id: F5
  severity: medium
  rule: API4, S06, S18
  path: docs/modules/prodev/api.md:24
  evidence: Endpoint koreksi bulk dan Work Order upsert menerima kumpulan baris, tetapi tidak menetapkan batas jumlah baris atau ukuran body. Pagination Recommendation dibatasi, namun batas tersebut tidak membatasi payload mutasi bulk.
  fix: Tetapkan batas baris dan body untuk kedua endpoint, lalu dokumentasikan respons saat batas terlampaui.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`; lima dokumen Prodev; backend/frontend rule indexes dan detail backend `data.md` serta `api.md`; `owasp.md`; `docs/DESIGN.md` dan `docs/design.rules.json`; kode yang dirujuk untuk Forecast settings/run/RM planning/Open PO/Work Order, PO Candidate, FG route, dan Recipe; review r1 dan r2. Saya memeriksa seluruh BR, acceptance criteria, abuse cases, SOP decisions, rumus flow, API, model, serta rancangan UI.

### Coverage (owasp.md)
- Idempotency: found: F4; S11 tidak dipenuhi oleh rancangan replay 409 untuk upsert Work Order.
- Race conditions: not found: BR18 mengunci Projection untuk mutasi Prodev; desain juga mensyaratkan lock Work Order saat upsert/approval dan menguji race finish serta approve.
- N+1: not found: rancangan menggunakan helper BOM yang ada dan memaginasi daftar; query per baris tidak ditetapkan.
- A01 Access control / API1 / API5 / API7: not found: tabel API menetapkan permission per aksi dan tidak menerima URL; scope tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a: desain tidak mengubah middleware, CORS, atau konfigurasi keamanan.
- A03 Supply chain: n/a: desain tidak menambah dependency.
- A04 Cryptography: n/a: desain tidak mengubah secret, token, password, atau enkripsi.
- A05 Injection: not found: `sortBy` memiliki daftar nilai tetap; SQL dinamis belum dirancang sebagai implementasi.
- A06 Insecure design / API6: found: F1 dan F2 menunjukkan aturan koreksi dan supply belum punya cakupan yang konsisten.
- A07 Authentication / API2: n/a: desain tidak mengubah autentikasi atau rate limit.
- A08 Data integrity: found: F1, F2, F3, dan F4; koreksi, supply periode, status error, dan replay belum selaras.
- A09 Logging and alerting: not found: activity log disebut untuk mutasi; request ID, redaksi log, dan alerting tidak ditetapkan desain.
- A10 Exceptional conditions: not found: daftar error tersedia; penanganan kegagalan transaksi dan error internal belum ditetapkan.
- API3 Object properties: not found: AB5 menyebut schema strict dan hitungan server, tetapi kontrak belum tersedia pada tahap desain.
- API4 Resource consumption: found: F5; batas payload dan jumlah baris untuk mutasi bulk tidak ditetapkan.
- API9 Inventory: n/a: desain tidak menambah route publik atau integration API.
- API10 Third-party APIs: n/a: desain tidak menambah konsumsi API pihak ketiga.

Limitations: **[Certain]** Implementasi, migrasi, kontrak aktual, dan perilaku runtime belum tersedia untuk diverifikasi. Commit yang ditinjau tidak mencantumkan `docs/modules/README.md` atau `docs/product-context.md` dalam `git show --stat`; saya hanya memeriksa isi yang tersedia saat review. Saya tidak menjalankan tes atau gate sesuai instruksi.
## Dispositions (author)

- F1 — accepted. Corrections are per Projection and RM (`ProdevRecommendationCorrection` key
  `(projection_id, rm_id)`); BR7, `data.md`, `api.md`, `ui.md`.
- F2 — accepted. Finished supply counts only Work Orders with a period up to the last month of
  the General horizon (BR16, AC15). The reservation uses the same Open PO window as the General
  read (BR8, `flow.md`).
- F3 — accepted; reverses the r1 F4 disposition. The binding catalog sets Zod → 422
  (`.agents/skills/backend-dev-flow/references/rules/api.md:117`) and a business rule → 400
  (`rules/security.md:187`). `apps/api/docs/ERROR_HANDLING.md:39` contradicts the catalog; it is
  recorded in the SOP decisions (H05) and not changed on this branch.
- F4 — accepted. The Work Order upsert carries an `idempotency_key` with the existing helper
  `apps/api/src/lib/idempotency.ts`; new model `ProdevWorkOrderBatch`; AC16; SOP S11.
- F5 — accepted. Request arrays `.max(100)`; AB11; SOP S22.
