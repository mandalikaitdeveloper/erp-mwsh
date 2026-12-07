# CODE review — qc sampling standard — plan change 2026-12-06 — round 1

- Stage: CODE (`git diff 338b87e96..b78f64021 -- apps/ packages/`, four slices of at most two files, L444)
- Reviewed commit: b78f64021 (branch feature/qc-aql-engine)
- Reviewer: codex:gpt-6-luna (effort medium), `codex exec -s read-only`, one new session per slice
- Builder: claude:opus (session of Mikael)
- Result: slices 1 and 3 APPROVED; slice 2 APPROVED with 1 low; slice 4 REVISE with 1 medium. Both fixed in 6e562463f

The replies follow verbatim (the reviewer wrote in Indonesian).

## Slice 1

Verdict: APPROVED
Summary: [Certain] Hook dan tes memenuhi T42: hanya publish terkonfirmasi yang menginvalidasi cache detail Incoming. Prefix query mencakup detail berscope, dan tes hook memakai mock service sesuai FQ03.

Findings:
- None.

Coverage: `use.sampling-standard.ts` dan tesnya dibaca penuh; dicocokkan dengan `incoming.queries.ts`, siklus `onCommit`, plan T42, serta aturan FQ03.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Katalog `frontend-dev-flow/references/rules.md` tidak memuat FD11; perilaku T42 tetap dapat diverifikasi dari plan dan kode.

## Slice 2

Verdict: APPROVED  
Summary: [Certain] Pemindahan proyeksi versi, pembacaan standar, dan penulisan event mempertahankan implementasi dan perilaku sebelumnya. Impor internal tetap berada dalam batas layer QC.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts:2
  evidence: `QCSamplingStandardEventType` dan `toQcResultJson` masih diimpor, tetapi tidak lagi digunakan setelah pemindahan.
  fix: Hapus kedua impor yang tidak terpakai.

Coverage: Membaca AGENTS.md, katalog aturan backend, prompt review, diff slice S2, service sampling-standard, modul shared, dan pemanggil seed. Membandingkan fungsi yang dipindahkan dengan diff dan memeriksa impor serta batas layernya.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau; review dibatasi pada berkas dan diff yang tersedia.

## Slice 3

Verdict: APPROVED  
Summary: [Certain] Kedua event seed ditulis dalam transaksi yang sama dengan pembuatan dan penerbitan versi 1. Guard, unique index, dan ukuran kolom menerima nilai yang digunakan.

Findings:
- None.

Coverage: Membaca `AGENTS.md`, aturan backend S11, S14, S17, dan D03; diff T45; seed dan helper event; serta definisi tabel, unique index, CHECK, dan trigger pada migrasi.
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi.

## Slice 4

Verdict: REVISE  
Summary: [Certain] Kasus opt-in dan skip membandingkan seluruh state, termasuk event, sehingga perubahan tak sengaja dapat terdeteksi. Namun, T43.2 belum membuktikan bahwa event memakai ID aktor seed yang didokumentasikan.

Findings:
- id: F1
  severity: medium
  rule: S14
  path: apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:260
  evidence: Query dan ekspektasi hanya memeriksa `actor_email` pada baris 260–267. Dokumentasi menetapkan actor ID `seed` dan email seed pada [data.md:257–259](docs/modules/qc/sampling-standard/data.md:257). Implementasi yang menulis ID aktor lain masih dapat lolos dari T43.2.
  fix: Sertakan `actor_id` dalam query dan tegaskan nilainya `seed` untuk kedua event.

Coverage: Membaca diff slice 4, konteks penuh tes seed, implementasi seed, fixture `samplingState`, bagian Seed di dokumentasi, baris T41–T45 pada plan, serta aturan `backend-testing` dan katalog backend.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau; temuan dibatasi pada bukti lokal yang tersedia.

## Dispositions

- Slice 2 F1 (low): accepted. The unused imports are removed (6e562463f).
- Slice 4 F1 (medium): accepted. T43.2 asserts actor_id `seed`, the email, and the scope of both events (6e562463f).
