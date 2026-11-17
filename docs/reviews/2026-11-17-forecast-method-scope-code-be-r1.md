# Forecast method scope — CODE review be r1

Reviewed commit: 5b0c98e7b (feature/forecast-fg-model-label-be)
Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, `codex exec -s read-only`, two slices

## Slice a

```text
Verdict: APPROVED
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada slice A. Keputusan Safety Stock Toko/Gudang konsisten pada list, detail, sort `need_produce`, dan BOM; perubahan juga mempertahankan bentuk respons.

Findings:
- No findings.

Coverage: File: `forecast.service.ts`, `forecast.mapper.utils.ts`, `forecast.read.shared.ts`, `recipe-bom.shared.ts`, `rm-forecast.service.ts`. Persyaratan: BR3–BR6, N2–N3, D1–D4; default kolom laporan D3. Rules: A, D, H, S, T; SQL bertag; drift kontrak H06; kasus negatif dan kebocoran state test. Integrity: Idempotency — n/a, perubahan hanya membaca data dan membentuk laporan. Race conditions — n/a, tidak ada alur tulis atau perubahan status. N+1 — tidak ditemukan; pembacaan dibatch dan tidak ada query per baris. 
### Coverage (owasp.md)
- Idempotency: n/a: slice ini tidak menambah endpoint POST stok, uang, atau dokumen.
- Race conditions: n/a: slice ini tidak menambah operasi tulis atau perubahan status.
- N+1: not found: pembacaan daftar dilakukan dalam batch; tidak ada query per baris.
- A01 Access control / API1 / API5 / API7: n/a: slice tidak mengubah route, scope akses, identitas, atau pemanggilan URL.
- A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi deployment, CORS, body limit, atau route debug.
- A03 Supply chain: n/a: slice tidak mengubah dependency.
- A04 Cryptography: n/a: slice tidak mengolah secret, kredensial, atau token.
- A05 Injection: not found: SQL baru memakai tagged template; nilai sort tetap dipilih melalui kode yang ada.
- A06 Insecure design / API6: not found: keputusan Safety Stock mengikuti model M1; laporan Others mengembalikan nol untuk sel keselamatan.
- A07 Authentication / API2: n/a: slice tidak mengubah autentikasi atau kredensial.
- A08 Data integrity: not found: perubahan hanya pada proyeksi baca; data tersimpan tidak diubah.
- A09 Logging and alerting: n/a: slice tidak menambah logging atau alur mutasi.
- A10 Exceptional conditions: not found: tidak ada penanganan error baru yang membocorkan detail internal.
- API3 Object properties: not found: mapper mempertahankan bentuk DTO; nilai keselamatan Others dibatasi sesuai aturan.
- API4 Resource consumption: not found: sort kebutuhan memakai batch 1.000 dan batas kandidat yang ada.
- API9 Inventory: n/a: slice tidak menambah atau mengubah route.
- API10 Third-party APIs: n/a: slice tidak menambah pemanggilan layanan pihak ketiga.

Limitations: Saya membaca diff tersimpan tanpa menjalankan Git, test, atau gate sesuai instruksi. Saya tidak memeriksa file di luar daftar slice dan file aturan yang diwajibkan.```

## Slice b

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan CODE tingkat tinggi atau sedang pada slice tes. Tes mencakup keputusan Safety Stock untuk list, detail, sort, dan BOM, termasuk pengecualian anggota anchor hanya di BOM.

Findings:
- none

Coverage: Tujuh berkas slice diperiksa: `forecast.mapper.test.ts`, `forecast.routes.test.ts`, `forecast.safety-addition.test.ts`, `recipe-bom.shared.test.ts`, `anchor-group.read.test.ts`, `rm-planning.read.test.ts`, dan `forecast-reports.service.test.ts`. Cakupan perilaku: BR3–BR6, N2–N3, D1–D2, D4, kolom default report D3, AB2, H06, kasus negatif, serta konsistensi sort dan list. AGENTS.md, katalog rules, blok OWASP, diff tersimpan, dan bukti security dibaca.

### Coverage (owasp.md)
- Idempotency: n/a: tidak ada endpoint posting stok, uang, atau dokumen yang berubah.
- Race conditions: n/a: perubahan yang ditinjau adalah tes untuk perilaku baca dan aturan metode.
- N+1: found: tes BOM membandingkan jumlah panggilan DB untuk 1 dan 20 FG; implementasi tidak ditinjau pada slice ini.
- A01 Access control / API1 / API5 / API7: found: matriks route menguji 401/403; tidak ada perubahan route atau URL pengguna.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi keamanan.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: tidak ada perubahan autentikasi atau pengelolaan rahasia.
- A05 Injection: n/a: perubahan tes tidak menambah SQL; keamanan SQL produksi dibatasi oleh bukti security yang dibaca.
- A06 Insecure design / API6: found: tes memeriksa model M1, Others, tanpa M1, rumus safety FG reguler saat mode nonaktif, serta kolom report.
- A07 Authentication / API2: found: matriks route menguji token hilang dan izin yang tidak cukup.
- A08 Data integrity: found: tes memeriksa baris forecast tersimpan tidak berubah dan AB2 menyimpan nilai konfigurasi tanpa memengaruhi hasil baca Others.
- A09 Logging and alerting: found: tes route memeriksa activity log untuk perubahan % Safety; cakupan alerting tidak ada.
- A10 Exceptional conditions: found: tes route mencakup respons 400, 404, 409, dan 422 pada endpoint terkait.
- API3 Object properties: found: tes memvalidasi DTO, nilai safety Others nol, dan `safety_stock_summary` null.
- API4 Resource consumption: found: tes sort menolak lebih dari 50.000 kandidat.
- API9 Inventory: n/a: tidak ada route atau inventaris endpoint yang berubah.
- API10 Third-party APIs: n/a: tes perubahan ini tidak mengonsumsi API pihak ketiga.

Limitations: Saya tidak membaca implementasi produksi atau dokumen modul/plan di luar cakupan slice tes, sehingga validasi langsung atas SQL produksi, bentuk respons aktual, dan jalur query terbatas pada tes serta bukti security yang tersedia. Tes dan gate tidak dijalankan sesuai instruksi.```

CODE review be closed: APPROVED at 5b0c98e7b. Track be settled (T11 hand-off).
