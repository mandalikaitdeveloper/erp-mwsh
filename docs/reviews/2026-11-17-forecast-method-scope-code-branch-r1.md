# Forecast method scope — CODE review branch r1

Reviewed commit: a4a3aa52e (feature/forecast-fg-model-label)
Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, `codex exec -s read-only`, slices A (backend + docs), B (web + ui.md), C (tests)

## Slice a

```text
Verdict: REVISE  
Summary: **[Certain]** Ada satu temuan medium: proyeksi Forecast Others masih dapat memakai rasio Safety Stock tersimpan saat baris M1 tidak ada. Ini bertentangan dengan klaim API bahwa nilai tersimpan tidak memengaruhi pembacaan Others.

Findings:
- id: F1
  severity: medium
  rule: BR4
  path: apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:114
  evidence: `previewRatio` tetap menjumlahkan `ssRatio` dan `addSsRatio` tanpa memeriksa `isOthers` (baris 114–117). Nilai itu masuk ke `gross` dan respons `monthly_data` (baris 118–122, 144–146), meski respons lain menolkan `safety_percentage` dan `safety_stock`. Baris 15 di `docs/modules/forecast/method-scope/api.md` menyatakan nilai tersimpan tidak memengaruhi pembacaan Others.
  fix: Untuk Others, jangan gunakan rasio Safety Stock tersimpan dalam proyeksi. Kembalikan nilai rasio Safety Stock turunan sebagai 0 juga.

Coverage: Berkas kode dan dokumentasi yang dibatasi pada slice A; helper `model-label` dan empat pemanggilnya ditelusuri lewat berkas yang diizinkan dan diff tersimpan. Saya membandingkan default laporan backend D3/D4 dengan perubahan pemilih kolom frontend di diff, serta membandingkan gerbang label web dengan gerbang cetak backend. H06: tidak ada perubahan skema respons di diff. Integritas: idempotency n/a—perubahan ini tidak menambah POST stok, uang, atau dokumen; race conditions n/a—tidak ada penulisan atau transisi status baru; N+1 tidak ditemukan—sort Need Produce membatch data per 1.000 FG dan tidak melakukan query per baris.

### Coverage (owasp.md)
- Idempotency: n/a; perubahan ini tidak menambah POST stok, uang, atau dokumen.
- Race conditions: n/a; perubahan ini hanya mengubah proyeksi baca.
- N+1: not found; pemeriksaan manual menemukan batching per 1.000 FG, bukan query per baris.
- A01 Access control / API1 / API5 / API7: not found dalam diff; tidak ada perubahan rute atau pemeriksaan izin. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found; tidak ada perubahan konfigurasi keamanan, CORS, atau batas body.
- A03 Supply chain: n/a; diff tidak mengubah dependensi.
- A04 Cryptography: n/a; diff tidak mengubah rahasia, token, atau operasi kriptografi.
- A05 Injection: not found; SQL yang ditinjau menggunakan tagged template dan parameter terikat.
- A06 Insecure design / API6: found; F1 menunjukkan proyeksi Others masih dapat memakai rasio Safety Stock tersimpan.
- A07 Authentication / API2: n/a; autentikasi dan rotasi kredensial tidak berubah.
- A08 Data integrity: not found; perubahan yang ditinjau tidak menulis atau mengubah catatan tersimpan.
- A09 Logging and alerting: n/a; tidak ada handler mutasi atau perubahan logging.
- A10 Exceptional conditions: not found; tidak ada perubahan penanganan error atau pekerjaan asinkron.
- API3 Object properties: found; F1 menunjukkan nilai proyeksi Others yang tidak sesuai aturan bisnis, tanpa perubahan skema atau properti izin.
- API4 Resource consumption: not found; batas laporan 50.000 baris dan batas sort yang ada tidak diubah.
- API9 Inventory: n/a; tidak ada rute atau inventaris API yang berubah.
- API10 Third-party APIs: n/a; tidak ada panggilan API pihak ketiga baru.

Limitations: Saya tidak membuka berkas di luar daftar slice A, selain `AGENTS.md`, katalog aturan, OWASP, dan diff tersimpan. Saya tidak membaca seluruh dokumen method-scope atau kode frontend langsung, dan tidak menjalankan tes atau gate sesuai instruksi.```

## Slice b

```text
Verdict: REVISE  
Summary: [Certain] Label Model tampil di daftar Forecast FG, tetapi laporan Print standar tidak memuat label itu. Kolom laporan juga bisa sementara memasukkan SS Toko dan Gudang sebelum Pengaturan Forecast selesai dimuat.

Findings:
- id: F1
  severity: medium
  rule: BR2
  path: apps/api/src/modules/application/forecast/forecast.service.ts:235
  evidence: Daftar kolom Print bawaan tidak menyertakan `model_used`. Forecast FG mengirim `columnIds` eksplisit dari kolom tabel, yang juga tidak memuat `model_used`. Karena itu, cabang Print untuk `model_used` di baris 239–240 tidak dijalankan, meski `showModel` bernilai true. Klaim UI bahwa label muncul “as in the print” tidak sesuai implementasi.
  fix: Sertakan `model_used` pada pilihan Print Forecast FG ketika metode Model aktif, lalu pastikan laporan Print menampilkan label tersebut.

- id: F2
  severity: low
  rule: D3
  path: apps/web/src/features/forecast/components/index.tsx:147
  evidence: Saat `setting` belum tersedia, kondisi jatuh ke `withSafetyAdditionColumns`. Tombol Print dan CSV tetap dapat digunakan, sehingga laporan dapat menyertakan SS Toko dan SS Gudang sebelum metode Model termuat.
  fix: Tunggu Pengaturan Forecast tersedia sebelum membentuk atau mengirim pilihan kolom laporan.

Findings lain:
- Penghapusan `safety-percentage-popover.tsx` tidak meninggalkan import UI. Pencarian menemukan endpoint dan service backend yang tetap dipertahankan.
- Empat pemanggil `canShowForecastModel` sesuai dengan helper baru: label aktif untuk metode Model, termasuk saat FG Forecast nonaktif.

Coverage: Slice B diperiksa pada `columns.tsx`, `index.tsx`, `forecast-model-summary.tsx`, Forecast Others `columns.tsx` dan `index.tsx`, Forecast RM `index.tsx`, `operational-settings-section.tsx`, serta `method-scope/ui.md`. Diperiksa pula `packages/shared/src/forecast/forecast-report.ts`, helper model label, dan diff tersimpan untuk integrasi backend, default kolom, serta penghapusan komponen. Kolom Others menyaring kolom keselamatan lama dari laporan web; kolom default backend Model dan Others menyaring kolom yang ditentukan. Integritas: Idempotency: n/a, slice ini tidak mengubah mutasi stok, uang, atau dokumen. Race conditions: n/a, slice ini tidak mengubah operasi tulis. N+1: not found; laporan web mengirim satu permintaan, dan perubahan pembacaan forecast memakai lookup batch. OWASP:

### Coverage (owasp.md)
- Idempotency: n/a; tidak ada mutasi stok, uang, atau dokumen pada slice ini.
- Race conditions: n/a; tidak ada operasi tulis yang diubah pada slice B.
- N+1: not found; laporan memakai satu permintaan dan pembacaan forecast memakai lookup batch.
- A01 Access control / API1 / API5 / API7: not found pada perubahan yang diperiksa; tidak ada route, izin, atau URL pengguna baru. Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found; konfigurasi transport tidak berubah.
- A03 Supply chain: n/a; tidak ada dependensi yang berubah.
- A04 Cryptography: n/a; tidak ada operasi kriptografi yang berubah.
- A05 Injection: not found pada perubahan yang diperiksa; label berasal dari enum model, tanpa interpolasi HTML atau SQL baru.
- A06 Insecure design / API6: found; Print bawaan tidak mengirim `model_used` (F1), dan pilihan kolom sementara dapat menyimpang dari metode aktif (F2).
- A07 Authentication / API2: n/a; alur autentikasi tidak berubah.
- A08 Data integrity: not found; mutasi dan activity log tidak berubah.
- A09 Logging and alerting: n/a; logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found; tidak ada jalur error atau penanganan exception baru.
- API3 Object properties: not found; perubahan tidak menambah field otoritas dari klien.
- API4 Resource consumption: not found; batas report dan request tidak berubah.
- API9 Inventory: n/a; tidak ada route yang ditambah atau dihapus.
- API10 Third-party APIs: n/a; tidak ada API pihak ketiga yang digunakan.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Saya tidak memverifikasi perilaku runtime saat Pengaturan Forecast masih dimuat.```

## Slice c

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium yang terbuka. Ada satu ketidaksesuaian dokumentasi berseverity low: BR2 lama belum diselaraskan dengan aturan method-scope.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/forecast/model-label/README.md:29
  evidence: BR2 membatasi penyembunyian label Model ke saat FG Forecast aktif. Method-scope BR2 dan `canShowForecastModel` menyembunyikannya untuk Percentage, baik FG Forecast aktif maupun nonaktif.
  fix: Tandai BR2 lama sebagai digantikan method-scope BR2, atau perbarui teksnya agar mencakup kedua keadaan.

Coverage: AGENTS.md; katalog backend dan frontend; diff tersimpan untuk kode backend, frontend, shared, dan tes; enam berkas tes Slice C; BR1–BR9, AC1–AC17, AB1–AB2; default kolom laporan D3–D4; helper dan empat pemanggil; gate label Model; perubahan baseline outlet O7; delta README Forecast safety stock dan Model label; `api.md`, `flow.md`, `ui.md`; review per-track dan bukti security yang disebutkan.

### Coverage (owasp.md)
- Idempotency: n/a: tidak ada perubahan endpoint yang mem-post stok, uang, atau dokumen.
- Race conditions: n/a: perubahan yang ditinjau mengatur proyeksi baca dan tampilan; tidak menambah mutasi atau transisi status.
- N+1: not found: pemeriksaan manual menunjukkan query tetap dibatch; tidak ada query per baris baru.
- A01 Access control / API1 / API5 / API7: n/a: tidak ada perubahan route, scope akses, identitas, atau fetch URL dari input pengguna.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi, CORS, body limit, atau route debug.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: tidak ada perubahan autentikasi, secret, atau kriptografi.
- A05 Injection: not found: SQL baru di jalur sort memakai tagged template; tidak ada HTML mentah atau input baru ke header/log.
- A06 Insecure design / API6: not found: keputusan safety mengikuti model M1; Others dibatasi ke nilai safety nol.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi atau kredensial.
- A08 Data integrity: not found: proyeksi baca tidak mengubah baris forecast; nilai tersimpan tetap ada sesuai desain.
- A09 Logging and alerting: n/a: tidak ada perubahan logging, activity log, atau alur mutasi.
- A10 Exceptional conditions: not found: tidak ada penanganan error baru yang membocorkan detail internal.
- API3 Object properties: not found: bentuk DTO tidak berubah; nilai safety Others dibatasi sesuai aturan.
- API4 Resource consumption: not found: batas sort 50.000 kandidat tetap berlaku; tidak ada operasi mahal baru.
- API9 Inventory: n/a: tidak ada route atau inventaris endpoint yang berubah.
- API10 Third-party APIs: n/a: tidak ada perubahan konsumsi API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Review memakai diff tersimpan dan dokumen yang ditentukan; saya tidak menjalankan Git atau memverifikasi runtime.```

## Dispositions

- A/F1 (medium): Accepted at severity low. Gross is not affected: without a forecast row `baseFc` is 0, and with a row the stored final is used (`forecast.mapper.utils.ts:111-118`). The `monthly_data` ratio fields of an Others row can still show stored ratios, which contradicts api.md. Fix dispatch to be (ctx_598381135b75).
- B/F1 (medium): Rejected. The web print request appends `model_used` whenever `fg_name` is a column and the query is not Others (`apps/web/src/features/forecast/forecast.service.ts:130-133`); the FG-inactive column set includes `fg_name`. That file was outside slice B.
- B/F2 (low): Accepted as a risk. Before Forecast Settings loads, the FG report options can include SS TOKO and SS GUDANG. The backend still returns their correct values (0 for a non-PERCENTAGE M1 row), so the report is not wrong, only wider.
- C/F1 (low): Accepted and fixed by the orchestrator: model-label BR2 now points to method-scope BR2.

Candidate lessons: whole-branch slices must include the service file that builds a report request when a slice reviews report columns (B/F1 came from a missing file).
