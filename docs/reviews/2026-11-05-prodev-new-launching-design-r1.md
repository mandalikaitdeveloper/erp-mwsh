# DESIGN review r1 — Prodev New Launching

- Reviewed commit: aa6f0bb3
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6-luna`, effort high, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)
- Target: `docs/modules/prodev/`

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Desain melewatkan pembaca dan penulis Work Order yang perlu dipisahkan setelah unique key berubah. **[Certain]** Aturan Work Order setelah Projection selesai juga bertentangan dengan aturan General-only.

Findings:
- id: F1
  severity: medium
  rule: BR10, D12–D14
  path: docs/modules/prodev/data.md:71
  evidence: Dokumen menyebut sembilan pemanggil `rm_id_month_year` sebagai cakupan perubahan. Namun `rm-forecast.service.ts:242-244,307-310` membaca Work Order berdasarkan RM dan periode tanpa filter sumber; `rm-planning.scope.shared.ts:242-245` juga menggabungkan Work Order tanpa filter. Setelah indeks parsial mengizinkan dua sumber untuk periode yang sama, pembacaan General dapat memilih atau mengubah Work Order Prodev.
  fix: Perluas inventaris caller untuk mencakup query SQL langsung, lalu tetapkan filter `prodev_projection_id IS NULL` pada jalur General. Tambahkan kriteria penerimaan untuk save, reset, dan planning scope.
- id: F2
  severity: medium
  rule: BR10, BR16
  path: docs/modules/prodev/README.md:94
  evidence: BR10 membatasi jalur General pada Work Order tanpa Projection. BR16 menyatakan kuantitas terbuka Work Order Projection `FINISHED` dihitung sebagai General, sementara `data.md:69` mempertahankan `prodev_projection_id`.
  fix: Tetapkan apakah Work Order selesai tetap Prodev untuk sumber, tetapi kuantitasnya masuk perhitungan General; atau ubah sumbernya. Tambahkan acceptance test Recommendation dan PO Candidate setelah finish.
- id: F3
  severity: medium
  rule: D12, D14
  path: docs/modules/prodev/api.md:26
  evidence: Endpoint upsert menyebut Work Order `DRAFT`, dan baris error menyebut konflik jika row sudah `APPROVED` (`api.md:45`). Dokumen tidak menetapkan `expected_version`, row lock, atau conditional update. Approval berjalan melalui jalur kandidat dan dapat bersamaan dengan upsert.
  fix: Tentukan penguncian atau update bersyarat pada status `DRAFT` dan versi Work Order. Tambahkan skenario paralel approve dengan upsert ke acceptance/abuse cases.
- id: F4
  severity: low
  rule: H05
  path: docs/modules/prodev/api.md:46
  evidence: Status `422` ditetapkan untuk status FG dan referensi yang tidak memenuhi aturan bisnis. H05 menetapkan `422` untuk kegagalan validasi Zod; pelanggaran aturan bisnis memakai `400`, dan konflik state memakai `409`.
  fix: Gunakan `400` untuk pelanggaran aturan bisnis tersebut, atau jelaskan keputusan pengecualian pada SOP decisions.

Coverage: AGENTS.md, CLAUDE.md, product context, kelima dokumen Prodev, indeks modul, Forecast README, perubahan vocabulary, backend/frontend rule catalogs, OWASP checklist, dan `docs/DESIGN.md`/`design.rules.json`. Saya memeriksa model Prisma yang disebut, layanan Forecast Settings/run/Recipe/RM planning, Open PO, Work Order, PO Candidate, serta caller SQL langsung.

### Coverage (owasp.md)
- Idempotency: not found: endpoint Work Order mendokumentasikan upsert draft, tetapi tidak menetapkan key atau replay; penerapan S11 pada draft Work Order perlu diputuskan.
- Race conditions: found: F1 dan F3; query General belum dibatasi sumber dan guard paralel upsert/approve belum ditentukan.
- N+1: not found: desain menyebut helper BOM yang dapat dipakai ulang, tetapi belum menetapkan pola batching untuk seluruh rekomendasi.
- A01 Access control / API1 / API5 / API7: not found: tabel API menetapkan permission; belum ada kontrak implementasi. SSRF tidak terlihat; tenant scope n/a menurut S09.
- A02 Misconfiguration / API8: n/a: desain tidak mengubah middleware, CORS, atau konfigurasi keamanan.
- A03 Supply chain: n/a: desain tidak menambah dependency.
- A04 Cryptography: n/a: desain tidak mengubah secret, token, password, atau enkripsi.
- A05 Injection: not found: desain menetapkan sort key, tetapi belum menjelaskan whitelist query atau pemetaan SQL.
- A06 Insecure design / API6: found: F2 dan F3 menunjukkan konflik lifecycle dan guard.
- A07 Authentication / API2: n/a: desain tidak mengubah autentikasi atau rate limit.
- A08 Data integrity: found: F1 dan F3; activity log disebut, tetapi pembatasan sumber dan guard konkurensi belum lengkap.
- A09 Logging and alerting: not found: activity log disebut untuk transisi; desain tidak membahas request ID, redaksi log, atau alerting.
- A10 Exceptional conditions: not found: daftar error ada, tetapi cakupan kegagalan transaksi dan error internal belum ditentukan.
- API3 Object properties: not found: strict schema dan field hitungan server disebut sebagai rencana, belum ada kontrak aktual.
- API4 Resource consumption: not found: daftar dipaginasi dan horizon dibatasi, tetapi batas ukuran request dan batch belum ditentukan.
- API9 Inventory: n/a: tidak ada route publik atau integration API baru.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga.

Limitations: Ini review DESIGN; implementasi belum tersedia. Saya tidak menjalankan test atau gate sesuai instruksi. Karena itu, perilaku runtime, migrasi aktual, query lengkap, dan kontrol akses terpasang belum dapat diverifikasi.
## Dispositions (author)

- F1 — accepted. Confirmed: `rm-forecast.service.ts:242,308`, `rm-planning.scope.shared.ts:242`,
  `rm-work-order.shared.ts:84,128`, and other readers find a Work Order by RM and period. The
  author also found an own error: of the nine `rm_id_month_year` calls listed, only
  `rm-forecast.read.shared.ts:679` reads `RMWorkOrder`. Fix: README Codebase findings lists every
  reader and writer; BR10 names the paths; AC11; `data.md` and `api.md` updated.
- F2 — accepted. User decision 2026-11-05: Work Orders of a finished Projection keep the Prodev
  source ("Prodev (selesai)") and can still be ordered; the General Recommendation subtracts
  their PO open quantity and their unallocated approved quantity. Fix: BR16, AC12, `flow.md`,
  `api.md`, `ui.md`.
- F3 — accepted. Fix: BR18 (per-row `expected_work_order_id` and `expected_version`, row lock
  `FOR UPDATE`, 409 on stale or `APPROVED`); AB8 parallel approve and upsert; AB9 double create;
  SOP rows S11 and D12–D14.
- F4 — partly accepted. `apps/api/docs/ERROR_HANDLING.md:39` sets 422 for a domain state rule and
  400 for the Zod route validator, so the business-rule 422 stays. Fixed: Zod failures (strict
  schema, ranges) are 400 in `api.md` and AB5.
