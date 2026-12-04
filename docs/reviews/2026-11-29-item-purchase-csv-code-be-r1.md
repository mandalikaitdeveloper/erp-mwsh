# CODE review be r1 — item purchase csv (S2B)

Reviewed SHA: 069fefd02 (diff 86f84dcd6..069fefd02 -- apps/api/) · Reviewer: codex-cli 0.172.0, gpt-6-luna, effort medium, `-s read-only` · Builder: claude:haiku (Orca) · Date: 2026-11-29

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Tiga temuan low masih terbuka; L1 sudah diterima dalam bukti security.

Findings:
- id: F1
  severity: low
  rule: AB6, BR3, BR8
  path: apps/api/src/modules/application/item/import/import-purchase.shared.ts:33
  evidence: `purchaseRowError` membedakan kode supplier yang tidak dikenal, supplier di Trash, dan supplier fragrance sebelum memeriksa akses fragrance. Route preview hanya mewajibkan `item:fg:read` atau `item:rm:read`. Ini mengungkap status kode kepada aktor tanpa izin supplier; risikonya tercatat dan diterima sebagai low di bukti security.
  fix: Pertahankan keputusan risiko yang tercatat, atau gunakan satu pesan tetap untuk kode tak dikenal, Trash, dan supplier tersembunyi.

- id: F2
  severity: low
  rule: G02 (conv:R008)
  path: apps/api/src/modules/application/item/shared/item-supplier.shared.ts:261
  evidence: Fungsi ekspor `mapPreferredViolation` mengembalikan `unknown`. Katalog melarang fungsi ekspor dengan tipe hasil `unknown`.
  fix: Hindari ekspor mapper bertipe `unknown`; petakan pelanggaran di blok `catch` dan teruskan error lain tanpa mengaburkan tipe.

- id: F3
  severity: low
  rule: G11, panduan coding 3 (DRY)
  path: apps/api/src/modules/application/item/shared/item-supplier.shared.ts:250
  evidence: `isCommitPreferredViolation` mengulang pemeriksaan `cause` dan SQLSTATE yang sudah dilakukan `isPrismaCheckViolationOn` di `apps/api/src/lib/prisma-errors.ts`. Bentuk error commit memang berbeda: kode baru membaca `error.message`, sedangkan helper lama membaca `cause.originalMessage`.
  fix: Perluas helper bersama agar menangani bentuk error commit, atau dokumentasikan alasan pemisahan kedua pemeriksaan.

Coverage:  
### Coverage (owasp.md)
- Idempotency: not found — `SET NX`, status tersimpan, dan ID job deterministik mencegah execute ulang memulai job kedua; tes memeriksa akses yang tersimpan saat execute diulang.
- Race conditions: not found — batch mengunci supplier `FOR SHARE`, lalu item `FOR UPDATE`; tes menahan lock untuk supplier Trash dan side panel/import. Trigger deferred serta tes pemetaan pelanggarannya diperiksa secara statis.
- N+1: not found — preview memakai satu query supplier dan satu query item; worker memakai jumlah statement tetap per batch; ekspor mengambil relasi lewat include, dengan batch terpilih per 1.000 ID.
- A01 Access control / API1 / API5 / API7: not found — route import yang berlaku memiliki permission eksplisit; status/cache diperiksa berdasarkan pemilik. Tenant isolation: n/a (S09). Tidak ada URL dari pengguna.
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi, CORS, atau security headers.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, atau penyimpanan kredensial.
- A05 Injection: not found — SQL memakai tagged template; ekspor menangani karakter formula dan LF; teks supplier memakai marker reversibel.
- A06 Insecure design / API6: not found — harga dan akses diperiksa server-side; invariant supplier didukung index dan trigger; execute ulang ditangani.
- A07 Authentication / API2: not found — endpoint tetap memakai autentikasi aplikasi; tidak ada perubahan alur login atau refresh.
- A08 Data integrity: not found — mutasi import mencatat aktivitas; update menaikkan versi; perubahan supplier berlangsung dalam transaksi.
- A09 Logging and alerting: not found — execute tetap menulis satu aktivitas; tidak tampak penambahan data sensitif ke log. Aturan alerting: n/a, tidak ada aturan repositori.
- A10 Exceptional conditions: not found — pesan error bisnis bersifat tetap; worker melepaskan lock pada jalur selesai maupun gagal.
- API3 Object properties: not found — respons supplier dipetakan ke DTO; akses supplier tersembunyi diperiksa sebelum nilai ekspor dikirim.
- API4 Resource consumption: not found — unggahan dibatasi ukuran; ekspor tetap dibatasi jumlah baris; jumlah query tidak bertambah per baris.
- API9 Inventory: n/a — tidak ada route baru atau perubahan dokumentasi route publik.
- API10 Third-party APIs: n/a — tidak ada integrasi pihak ketiga baru atau berubah.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Race, statement count, dan hasil runtime hanya dinilai dari kode serta tes yang dibaca; diff contract dan frontend berada di luar cakupan.```

## Dispositions

- F1 (low): accepted risk, as L1 of the be security evidence and AB6 in the README. No code change.
- F2 (low, G02 / R008): accepted. Fix dispatch to be: no exported function returns `unknown`.
- F3 (low, DRY): accepted. Fix dispatch to be: the commit-time check moves into `apps/api/src/lib/prisma-errors.ts` (`isPrismaCheckViolationOn` handles both shapes), with its unit test. The plan extends the be ownership by this lib file for the fix.
- The loop closed APPROVED at r1. The low fixes are covered by the CODE branch review in O7 (review-loop step 6: low findings never start a round).
