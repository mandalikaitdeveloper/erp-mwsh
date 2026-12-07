# Review CODE fe r1 — item master data guards

Reviewed commit: `cf3b095f3` (diff `e5005de1c..cf3b095f3`), two slices: A production code, B tests and security evidence · Reviewer: Codex CLI `codex exec -s read-only`, gpt-6-luna, effort medium · Builder: worker-fe claude-sonnet-5-5

## Slice A

```text
Verdict: REVISE  
Summary: [Certain] Kode mengikuti alur side panel dan state hasil tidak pasti yang direncanakan. Namun, beberapa jalur uji wajib FQ08 dan cabang “Kirim Ulang” pada AC12 belum tercakup.

Findings:
- id: F1
  severity: medium
  rule: FQ08, FS12
  path: apps/web/src/test/master-unit/use.unit.test.tsx:181
  evidence: Tes mencakup resend yang mendapat 403, tetapi tidak mencakup resend 429 atau 422 umum, perubahan identitas sebelum resend, maupun perubahan identitas ketika kiriman menunggu offline. FQ08 secara eksplisit meminta kasus tersebut.
  fix: Tambahkan tes hook untuk penolakan resend 429 dan 422 yang tetap tidak pasti, serta perubahan identitas yang memastikan tidak ada permintaan terkirim.
- id: F2
  severity: medium
  rule: AC12, FQ08
  path: apps/web/src/test/master-unit/unit-refresh-notice.test.tsx:25
  evidence: Tes UI AC12 hanya memicu create yang berhasil lalu gagal refresh daftar. AC12 juga mencakup resend yang berhasil lalu gagal refresh. Tes hook `use.unit.test.tsx:220` juga menguji kegagalan refresh setelah create saja.
  fix: Tambahkan tes resend berhasil dengan refresh daftar gagal; pastikan panel tertutup, notifikasi sukses tampil, peringatan daftar muncul, dan “Muat Ulang” menghapusnya setelah sukses.

Coverage: [Certain] Membaca dokumen BR/AC, keputusan SOP DS-F04 dan DS-M07, tugas T9/T19/T10 serta N3–N6, aturan frontend dan checklist review, seluruh file produksi dalam slice, tes unit terkait, dan referensi hook/notifikasi. Meninjau pemetaan 409, state tidak pasti, payload resend, penutupan panel, identitas, pemanggilan layanan, serta skenario submit/resend bersamaan. Tidak menemukan kontrak wire lokal baru atau N+1 per baris.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak menjalankan Git; pemeriksaan `team:whoami` gagal karena `origin/staging` tidak terjangkau.```

## Slice B

```text
Verdict: REVISE  
Summary: [Certain] Kasus AC9–AC12, pemetaan 409, keadaan uncertain, dan penutupan panel tercakup. Namun, tes wajib FQ08 untuk perubahan identitas dan beberapa penolakan saat resend belum ada.

Findings:
- id: F1
  severity: medium
  rule: FQ08
  path: apps/web/src/test/master-unit/use.unit.test.tsx:165
  evidence: Tes mencakup resend 409 dan 403, tetapi tidak menguji resend 429 atau 422 generik, perubahan identitas sebelum resend termasuk saat permintaan menunggu offline, atau refresh yang tetap paused. FQ08 mewajibkan jalur tersebut untuk setiap hook outcome.
  fix: Tambahkan tes hook untuk penolakan resend yang tetap uncertain, perubahan identitas yang menghasilkan nol permintaan, dan refresh yang gagal atau paused; pastikan status dan pemberitahuan sukses tetap sesuai.

Coverage: Membaca diff tersimpan, seluruh lima berkas tes, bukti keamanan, implementasi form dan hook unit, hook outcome bersama, layanan konflik, referensi SKU, aturan frontend, DESIGN, checklist review, serta dokumen README, UI, API, dan tugas T9/T19/T10. Meninjau idempotensi tanpa server key, penolakan duplikat, guard resend dalam penerbangan, dan pola pemanggilan layanan untuk N+1.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Race resend bersamaan ditangani oleh guard `inFlight` dan fase slot di `use-command-outcome.ts`; tes race tersebut tidak ditemukan.```

## Dispositions

- A F1 and B F1 (medium, FQ08): accepted, one finding. Sent to the fe worker: resend 429 and 422, identity change before a resend and while offline, paused refresh.
- A F2 (medium, AC12): accepted. Sent to the fe worker: AC12 through Kirim Ulang, hook and UI.

Candidate lesson: an fe spec for a hook on the outcome layer quotes the FQ08 row; the plan Verification listed only part of it.
