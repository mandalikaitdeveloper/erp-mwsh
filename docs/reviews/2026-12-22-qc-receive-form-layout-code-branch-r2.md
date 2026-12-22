# CODE review of the receive form layout and the Q1 test fix, round 2

- Reviewed commit: `2ad57a02f` (delta `f24795b17..2ad57a02f`)
- Reviewer: codex (Codex CLI 0.179.0, `codex exec -s read-only`, detached review worktree), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run

## Reply

Verdict: REVISE
Summary: [Certain] Contoh F1 dan F2 dari ronde pertama sudah muat. F3 dan F4 sudah diperbaiki, sedangkan F5 tercatat terbuka. Namun, satuan panjang tanpa spasi masih dapat melampaui kolom total dan bertabrakan dengan kontrol lain.

Findings:
- id: F6
  severity: medium
  rule: FU03, DS-L02
  path: apps/web/src/features/qc/incoming/components/receive-item.tsx:114–126
  evidence: [Certain] `min-w-0` mengizinkan kotak teks menyusut, tetapi tidak memecah kata panjang. `KILOGRAM_PER_METER_PERSEGI` valid menurut `packages/shared/src/master/unit/unit.schema.ts:31`. Lebarnya sekitar 231,1 px dengan Poppins 600 ukuran 14 px. Pada viewport 360 px, teks total mendapat 204 px setelah tombol hapus dan gap. Satuan melampaui ruang teks sebesar 27,1 px dan memasuki area tombol hapus. Pada 768 px, ruang teks hanya 116,8 px. Bahkan `SENTIMETER_PERSEGI` membutuhkan 149,4 px.
  fix: Tambahkan `[overflow-wrap:anywhere]` pada teks total agar satuan panjang dapat terpecah. Pertahankan lebar minimum batch dan ukuran tombol hapus. Sertakan satuan tanpa spasi dalam verifikasi visual F5.

Coverage: [Certain] Saya memeriksa delta `f24795b17..2ad57a02fa1681e1e4f8ef6506cb1438a2b66201` dan mencocokkannya dengan `delta2.diff`. Saya membaca ketiga komponen, kedua berkas tes, seluruh dokumen dalam delta, serta aturan FE, desain, dan pengujian yang relevan.

**Disposisi ronde pertama**

| ID | Hasil pemeriksaan |
|---|---|
| F1 | Contoh `= 100.000 Pcs` muat. Di bawah 640 px, checkbox dan total memakai baris terpisah. |
| F2 | Contoh `= 10.000 Meter Persegi` muat. Kolom batch mempertahankan minimum 160 px untuk badge selebar 147,7 px. F6 mencakup kasus tanpa spasi. |
| F3 | [Likely] Tampilan `Ubah Terima Fisik` kembali setara dengan `1f6cf46fd`. Kedua pemanggil tetap tanpa `compact`. Input tetap selebar wadah, petunjuk di bawah, padding 12 px, dan teks tanpa minimum tinggi tambahan. |
| F4 | `incoming-receive-dialog.test.tsx:1516–1528` memeriksa urutan textbox batch atau badge, checkbox, total, dan tombol hapus melalui `compareDocumentPosition`. |
| F5 | Terbuka. `docs/plans/2026-12-22-qc-receive-form-layout.md:50` dan laporan ronde pertama baris 100 mencatat verifikasi visual tertunda pada issue #1043. |

**Perhitungan ulang lebar**

Asumsi menggunakan root 16 px, metrik Poppins 5.3.0, dan tanpa pengurangan scrollbar. Dialog memakai 50 px untuk padding dan border. Fieldset memakai 26 px.

| Viewport | Dialog | Lebar baris | Susunan | Ruang maksimum teks total |
|---|---:|---:|---|---:|
| 360 px | 328 px | 252 px | 2 × 121 px, total satu baris penuh | 204 px |
| 640 px | 640 px | 564 px | 2 × 277 px | 241 px |
| 768 px | 768 px | 692 px | 5 kolom, batch minimum 160 px | 116,8 px |
| 1024 px | 896 px | 820 px | 5 kolom, batch minimum 160 px | 244,8 px |

Pada desktop, dua kolom awal memakai 216 px, empat gap memakai 40 px, dan kelompok checkbox sekitar 123,2 px. Tombol hapus beserta gap memakai 36 px pada desktop dan 48 px di bawah 640 px.

| Teks total | Lebar alami | 360 | 640 | 768 | 1024 |
|---|---:|---|---|---|---|
| `= 100.000 Pcs` | 95,5 px | Muat | Muat | Muat | Muat |
| `= 10.000 Meter Persegi` | 158,6 px | Muat | Muat | Membungkus | Muat |
| `= 999.999.999,99 Meter Persegi` | 221,0 px | Membungkus | Muat | Membungkus | Muat |
| `= 10.000 KILOGRAM_PER_METER_PERSEGI` | 293,0 px | Meluap | Membungkus | Meluap | Membungkus |

### Coverage (owasp.md)

Dibandingkan ronde pertama, delta produksi hanya mengubah kelas tata letak dan prop presentasi `compact`.

- Idempotency: not found — kunci percobaan, pengiriman ulang, dan penguncian formulir tidak berubah.
- Race conditions: not found — pemeriksaan versi, konfirmasi, dan pemulihan fokus tidak berubah.
- N+1: not found — tidak ada panggilan API atau query tambahan per baris.
- A01 Access control / API1 / API5 / API7: not found — izin, guard, dan pengambilan URL tidak berubah. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a — konfigurasi dan header tidak berubah.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — token, cookie, dan rahasia tidak berubah.
- A05 Injection: not found — nilai batch dan total tetap berupa teks React.
- A06 Insecure design / API6: not found — total tetap untuk tampilan. Otoritas penyimpanan tidak berubah.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: not found — validasi dan pemetaan payload tidak berubah.
- A09 Logging and alerting: n/a — tidak ada perubahan logging.
- A10 Exceptional conditions: not found — pesan penolakan, pemuatan saran, dan pemulihan penyimpanan tetap tersedia.
- API3 Object properties: not found — `compact` hanya prop komponen. DTO tidak berubah.
- API4 Resource consumption: not found — batas baris box dan lot tidak berubah.
- API9 Inventory: n/a — endpoint tidak berubah.
- API10 Third-party APIs: n/a — integrasi tidak berubah.

Limitations: [Certain] Pemeriksaan dilakukan secara baca-saja. Saya tidak menjalankan tes, gate, browser, atau E2E. Perhitungan menggunakan CSS dan metrik font lokal. Kesetaraan visual aktual `Ubah Terima Fisik` belum dikonfirmasi melalui rendering. Saya memeriksa posisi tim melalui salinan lokal `origin/main` karena `team:whoami` menjalankan `git fetch` yang menulis ke repositori.

## Dispositions (FE, 2026-12-22)

- F6 (medium): accepted, fixed in `c0c5d438c`. The total breaks a unit without spaces. RED 1 fail, then GREEN. No lesson.
- The review cap of 2 is reached. One round limited to the fix diff closes the loop (`review-loop.md` step 7).
